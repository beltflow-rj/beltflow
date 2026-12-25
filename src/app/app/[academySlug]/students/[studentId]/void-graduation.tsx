"use client";

import { Undo2 } from "lucide-react";
import { useActionState, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormFields, FormMessage, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { voidGraduationAction } from "@/features/graduation/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

const L = GRADUATION_LIMITS;

type Props = {
  slug: string;
  studentId: string;
  graduationId: string;
  label: string;
  /** O registro é a confirmação da faixa atual: não há faixa anterior para voltar. */
  startingPoint?: boolean;
  /** A graduação tem um certificado valendo: anular cancela os dois. */
  hasCertificate?: boolean;
};

/**
 * "Anular graduação" (ou "Anular confirmação", no ponto de partida): anula o registro mais recente
 * (D-S4-12), em dois passos no próprio lugar: o botão abre o motivo (10 a 300 caracteres) e a
 * confirmação. O histórico não apaga: a linha fica riscada, com o motivo e quem anulou.
 */
export function VoidGraduation({
  slug,
  studentId,
  graduationId,
  label,
  startingPoint = false,
  hasCertificate = false,
}: Props) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(voidGraduationAction.bind(null, slug, studentId, graduationId), ["reason"]),
    initialActionState,
  );
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  const reasonId = `field-void-reason-${graduationId}`;
  const { message, dismiss } = useFormError(state);
  const actionLabel = startingPoint ? "Anular confirmação" : "Anular graduação";

  function show() {
    flushSync(() => setOpen(true));
    document.getElementById(reasonId)?.focus();
  }

  function cancel() {
    dismiss();
    flushSync(() => setOpen(false));
    triggerRef.current?.focus();
  }

  if (state.status === "success") return <FormMessage state={state} />;

  if (!open) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-11 w-fit px-4"
        aria-label={`${actionLabel}: ${label}`}
        onClick={show}
      >
        <Undo2 aria-hidden />
        {actionLabel}
      </Button>
    );
  }

  return (
    <form action={formAction} className="grid gap-3 rounded-lg border p-3">
      {message}
      <FormFields locked={pending} legend="Anulação">
        <TextareaField
          id={reasonId}
          name="reason"
          label="Motivo da anulação"
          hint={`De ${L.voidReasonMin} a ${L.voidReasonMax} caracteres. Não registre dados de saúde.`}
          minLength={L.voidReasonMin}
          maxLength={L.voidReasonMax}
          required
          rows={3}
          defaultValue={state.values?.reason ?? ""}
          errors={state.fieldErrors?.reason}
        />
      </FormFields>
      <p id={descriptionId} className="text-sm">
        {startingPoint
          ? "O aluno volta para Faixa a confirmar. A nova confirmação vai pedir justificativa."
          : "A faixa volta à anterior."}{" "}
        A linha fica no histórico, riscada, com o motivo.
        {hasCertificate ? " O certificado desta graduação é cancelado junto." : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          variant="destructive"
          pendingLabel="Anulando…"
          aria-describedby={descriptionId}
        >
          Confirmar anulação
        </SubmitButton>
        <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={cancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
