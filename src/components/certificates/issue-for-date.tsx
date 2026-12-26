"use client";

import { Award } from "lucide-react";
import { useId, useRef } from "react";

import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { useAttemptAction } from "@/components/finance/student/use-attempt-action";
import { Button } from "@/components/ui/button";
import { issueCertificatesForDateAction } from "@/features/certificates/actions";
import { BATCH_LIMIT_MS } from "@/lib/answer-limit";

import { useCertificatesFlash } from "./certificates-flash";
import { InlineResult, useInlineForm } from "./inline-form";
import { batchIssuedFlash, certificatesCount } from "./view";

/**
 * "Emitir todos desta data": emite, de uma vez, os certificados das graduações da data que ainda
 * não têm um ativo. Idempotente no banco (pula quem já tem), então não precisa de requestId.
 */
export function IssueCertificatesForDate({
  slug,
  date,
  dateLabel,
  pendingCount,
}: {
  slug: string;
  date: string;
  /** "10/12/2026". */
  dateLabel: string;
  /** Quantas graduações da data estão sem certificado (só para o texto da confirmação). */
  pendingCount: number;
}) {
  // Na lista, a data sai de "Sem certificado" e este componente desmonta: a confirmação vai para
  // a região da página (CertificatesFlash), mostrada antes de a lista recarregar.
  const flash = useCertificatesFlash();
  const [state, formAction, pending] = useAttemptAction<{ issued: number }>(
    async (prev, formData) => {
      const result = await issueCertificatesForDateAction(slug, date, prev, formData);
      if (result.status === "success" && flash)
        flash(batchIssuedFlash(result.data?.issued ?? 0, dateLabel));
      return result;
    },
    [],
    { limitMs: BATCH_LIMIT_MS },
  );
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, () => confirmRef.current, triggerRef, resultRef);
  const { message, dismiss } = useFormError(state);
  const descriptionId = useId();

  if (pendingCount === 0 && (flash || !form.result)) return null;

  return (
    <div className="grid gap-3">
      {flash ? null : <InlineResult result={form.result} resultRef={resultRef} />}
      {pendingCount === 0 ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          className="grid gap-3 rounded-2xl border p-4"
          aria-label={`Emitir todos desta data (${dateLabel})`}
        >
          {message}
          <p id={descriptionId} className="text-sm">
            Emitir {certificatesCount(pendingCount)} de {dateLabel}, com o modelo de hoje. Quem já
            tem certificado fica como está.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              ref={confirmRef}
              pendingLabel="Emitindo…"
              aria-describedby={descriptionId}
            >
              <Award aria-hidden />
              Confirmar emissão
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={pending}
              onClick={() => {
                dismiss();
                form.close();
              }}
            >
              Voltar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          className="h-11 w-fit px-4"
          aria-label={`Emitir todos desta data (${dateLabel})`}
          onClick={form.open}
        >
          <Award aria-hidden />
          Emitir todos desta data
        </Button>
      )}
    </div>
  );
}
