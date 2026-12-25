"use client";

import { Ban } from "lucide-react";
import { useId, useRef } from "react";

import { FormFields, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { useAttemptAction } from "@/components/finance/student/use-attempt-action";
import { Button } from "@/components/ui/button";
import { revokeCertificateAction } from "@/features/certificates/actions";

import { InlineResult, useInlineForm } from "./inline-form";
import { CERTIFICATE_LIMITS as L } from "./view";

/**
 * "Cancelar certificado" (dono, qualquer um; professor com a marca, só os que ele emitiu), com
 * motivo de 3 a 300 caracteres. Nada se apaga: o certificado fica riscado, com o motivo, e a
 * graduação volta a aceitar uma emissão nova. Fica montado depois do cancelamento (`revoked`),
 * para a confirmação continuar na tela.
 */
export function RevokeCertificate({
  slug,
  certificateId,
  label,
  revoked,
}: {
  slug: string;
  certificateId: string;
  /** "nº 2026-0007 de Ana Souza": nome acessível do botão. */
  label: string;
  revoked: boolean;
}) {
  const [state, formAction, pending] = useAttemptAction(
    revokeCertificateAction.bind(null, slug, certificateId),
    ["reason"],
  );
  const reasonId = `field-revoke-reason-${certificateId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, () => document.getElementById(reasonId), triggerRef, resultRef);
  const { message, dismiss } = useFormError(state);
  const descriptionId = useId();

  if (revoked && !form.result) return null;

  return (
    // Ao lado do "Baixar certificado"; aberto (formulário) ou com a confirmação, ocupa a linha.
    <div className="grid gap-3 has-[[role=status]]:basis-full has-[form]:basis-full">
      <InlineResult result={form.result} resultRef={resultRef} />
      {revoked ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          noValidate
          className="grid gap-3 rounded-2xl border p-4"
          aria-label={`Cancelar certificado ${label}`}
        >
          {message}
          <FormFields locked={pending} legend="Cancelamento">
            <TextareaField
              id={reasonId}
              name="reason"
              label="Motivo do cancelamento"
              hint={`De ${L.revokeReasonMin} a ${L.revokeReasonMax} caracteres. Não registre dados de saúde.`}
              minLength={L.revokeReasonMin}
              maxLength={L.revokeReasonMax}
              required
              rows={3}
              defaultValue={state.status === "error" ? (state.values?.reason ?? "") : ""}
              errors={state.status === "error" ? state.fieldErrors?.reason : undefined}
            />
          </FormFields>
          <p id={descriptionId} className="text-sm">
            O certificado fica riscado, com o motivo, e não vale mais. Depois você pode emitir outro
            para a mesma graduação.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              variant="destructive"
              pendingLabel="Cancelando…"
              aria-describedby={descriptionId}
            >
              Confirmar cancelamento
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
          variant="outline"
          className="h-11 w-fit px-4"
          aria-label={`Cancelar certificado ${label}`}
          onClick={form.open}
        >
          <Ban aria-hidden />
          Cancelar certificado
        </Button>
      )}
    </div>
  );
}
