"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { flushSync, useFormStatus } from "react-dom";

import { focusReply, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ConfirmStepProps = {
  /** Conteúdo do botão que abre a confirmação (ícone + texto). */
  children: ReactNode;
  /** Nome acessível do botão inicial quando o texto visível sozinho é ambíguo (ex.: em listas). */
  triggerAriaLabel?: string;
  confirmLabel: string;
  pendingLabel: string;
  /** Frase curta sobre a consequência, lida junto com o botão de confirmar. */
  description?: string;
  /** Ação do useActionState do componente pai: o estado e a mensagem ficam com ele. */
  action: (formData: FormData) => void;
  /** Campos ocultos enviados junto com a confirmação. */
  fields?: Record<string, string>;
  onSubmit?: () => void;
  triggerClassName?: string;
  /** O botão nasce com a resposta de uma ação que trocou o controle da tela, e recebe o foco dela (focusReply). */
  focusTrigger?: boolean;
  /**
   * A ação continua valendo na academia suspensa ou encerrada. Só para os pedidos de titular (LGPD)
   * que o banco ainda aceita nela (09a, BD-B7); sem isto, o aviso de somente leitura fica no lugar.
   */
  allowWhenReadOnly?: boolean;
};

export function CancelButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={onClick}>
      Cancelar
    </Button>
  );
}

/**
 * Ação disruptiva em dois passos, no próprio lugar: botão → "Confirmar …" (destrutivo) + "Cancelar".
 * O foco acompanha a troca de botões, para quem usa teclado ou leitor de tela não se perder.
 */
export function ConfirmStep({
  children,
  triggerAriaLabel,
  confirmLabel,
  pendingLabel,
  description,
  action,
  fields,
  onSubmit,
  triggerClassName,
  focusTrigger,
  allowWhenReadOnly = false,
}: ConfirmStepProps) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  useEffect(() => {
    if (focusTrigger) focusReply(triggerRef.current);
  }, [focusTrigger]);

  function open() {
    flushSync(() => setConfirming(true));
    confirmRef.current?.focus();
  }

  function cancel() {
    flushSync(() => setConfirming(false));
    triggerRef.current?.focus();
  }

  if (!confirming) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className={cn("h-11", triggerClassName)}
        aria-label={triggerAriaLabel}
        onClick={open}
      >
        {children}
      </Button>
    );
  }

  return (
    <form action={action} onSubmit={onSubmit} className="grid gap-2">
      {Object.entries(fields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {description ? (
        <p id={descriptionId} className="text-sm">
          {description}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          ref={confirmRef}
          variant="destructive"
          className="h-11"
          pendingLabel={pendingLabel}
          aria-describedby={description ? descriptionId : undefined}
          allowWhenReadOnly={allowWhenReadOnly}
        >
          {confirmLabel}
        </SubmitButton>
        <CancelButton onClick={cancel} />
      </div>
    </form>
  );
}
