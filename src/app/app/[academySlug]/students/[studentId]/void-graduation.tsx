"use client";

import { Undo2 } from "lucide-react";
import { useActionState, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { voidGraduationAction } from "@/features/graduation/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

const L = GRADUATION_LIMITS;

type Props = { slug: string; studentId: string; graduationId: string; label: string };

/**
 * "Anular graduação": anula a graduação mais recente (D-S4-12), em dois passos no próprio lugar: o botão abre o
 * motivo (10 a 300 caracteres) e a confirmação. O histórico não apaga: a linha fica riscada, com o
 * motivo e quem anulou.
 */
export function VoidGraduation({ slug, studentId, graduationId, label }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(voidGraduationAction.bind(null, slug, studentId, graduationId), ["reason"]),
    initialActionState,
  );
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  const reasonId = `field-void-reason-${graduationId}`;
  const { message, dismiss } = useFormError(state, () => document.getElementById(reasonId));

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
        aria-label={`Anular graduação: ${label}`}
        onClick={show}
      >
        <Undo2 aria-hidden />
        Anular graduação
      </Button>
    );
  }

  return (
    <form action={formAction} className="grid gap-3 rounded-lg border p-3">
      {message}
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
      <p id={descriptionId} className="text-sm">
        A faixa volta à anterior. A linha fica no histórico, riscada, com o motivo.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          variant="destructive"
          pendingLabel="Anulando…"
          aria-describedby={descriptionId}
        >
          Confirmar anulação
        </SubmitButton>
        <Button type="button" variant="ghost" className="h-11" onClick={cancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
