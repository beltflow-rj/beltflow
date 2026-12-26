"use client";

import { Copy, LoaderCircle, ReceiptText } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { CopyButton } from "@/components/copy-button";
import { focusReply, FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { paymentReceiptAction, type ReceiptView } from "@/features/finance/receipt";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";

import { WhatsappLink } from "./whatsapp-link";

/**
 * "Recibo" de um pagamento: um toque busca o texto, que aparece para conferir, com Copiar e Abrir WhatsApp. O texto não
 * vem com a página: a lista do Caixa pode ter centenas de pagamentos, e cada recibo leva o contato de uma pessoa.
 */
export function ReceiptButton({
  slug,
  paymentId,
  label,
  action = paymentReceiptAction,
}: {
  slug: string;
  paymentId: string;
  /** "R$ 180,00 de Bruno Lima", para o nome acessível do botão. */
  label: string;
  /** De onde vem o recibo. O professor que registra pagamentos usa a dele (myPaymentReceiptAction). */
  action?: (slug: string, paymentId: string) => Promise<ActionState<ReceiptView>>;
}) {
  const [state, load, pending] = useActionState<ActionState<ReceiptView>>(
    () => settleFormAction(() => action(slug, paymentId), undefined, { saves: false }),
    initialActionState,
  );
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const shown = open && !pending ? state : null;

  // A resposta que chega leva o foco: o botão que a pediu saiu da tela.
  const answered = shown !== null && shown.status !== "idle";
  useEffect(() => {
    if (answered) focusReply(panel.current);
  }, [answered]);

  const close = () => {
    flushSync(() => setOpen(false));
    trigger.current?.focus();
  };

  if (!answered)
    return (
      <form
        action={() => {
          setOpen(true);
          load();
        }}
        className="print:hidden"
      >
        <Button
          ref={trigger}
          type="submit"
          variant="outline"
          disabled={pending}
          aria-label={`Recibo de ${label}`}
          className="h-11 w-fit px-4"
        >
          {pending ? (
            <LoaderCircle className="animate-spin" aria-hidden />
          ) : (
            <ReceiptText aria-hidden />
          )}
          {pending ? "Preparando…" : "Recibo"}
        </Button>
      </form>
    );

  const receipt = shown.data;
  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="group"
      aria-label={`Recibo de ${label}`}
      className="grid w-full min-w-0 gap-3 rounded-lg border p-3 outline-none print:hidden"
    >
      {receipt ? (
        <>
          <p className="bg-muted rounded-lg p-3 text-sm wrap-anywhere whitespace-pre-line">
            {receipt.text}
          </p>
          <div className="flex flex-wrap items-start gap-2">
            <CopyButton
              value={receipt.text}
              label="Copiar"
              done="Recibo copiado."
              icon={<Copy aria-hidden />}
            />
            <WhatsappLink offer={receipt.whatsapp} about={`recibo de ${label}`} />
          </div>
        </>
      ) : (
        <FormMessage state={shown} />
      )}
      <Button type="button" variant="ghost" className="h-11 w-fit px-4" onClick={close}>
        Fechar
      </Button>
    </div>
  );
}
