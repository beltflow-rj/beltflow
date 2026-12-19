"use client";

import { Award } from "lucide-react";
import { useId, useRef } from "react";

import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { useAttemptAction } from "@/components/finance/student/use-attempt-action";
import { Button } from "@/components/ui/button";
import { issueCertificatesForDateAction } from "@/features/certificates/actions";

import { InlineResult, useInlineForm } from "./inline-form";
import { certificatesCount } from "./view";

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
  const [state, formAction] = useAttemptAction(
    issueCertificatesForDateAction.bind(null, slug, date),
    [],
  );
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, () => confirmRef.current, triggerRef, resultRef);
  const { message, dismiss } = useFormError(state);
  const descriptionId = useId();

  if (pendingCount === 0 && !form.result) return null;

  return (
    <div className="grid gap-3">
      <InlineResult result={form.result} resultRef={resultRef} />
      {pendingCount === 0 ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          className="grid gap-3 rounded-lg border p-3"
          aria-label={`Emitir todos os certificados de ${dateLabel}`}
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
          aria-label={`Emitir todos os certificados de ${dateLabel}`}
          onClick={form.open}
        >
          <Award aria-hidden />
          Emitir todos desta data
        </Button>
      )}
    </div>
  );
}
