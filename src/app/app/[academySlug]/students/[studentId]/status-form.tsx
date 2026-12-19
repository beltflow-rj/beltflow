"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { changeStatusAction } from "@/features/students/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";

type Props = {
  slug: string;
  studentId: string;
  current: StudentStatus;
  /** Destinos permitidos ao papel (allowedStatusTargets). */
  targets: StudentStatus[];
  /** Menor sem responsável legal: "Ativo" aparece, mas desabilitado e explicado. */
  activeBlocked: boolean;
};

export function StatusForm({ slug, studentId, current, targets, activeBlocked }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(changeStatusAction.bind(null, slug, studentId), ["status", "reason"]),
    initialActionState,
  );
  const isBlocked = (status: StudentStatus) => status === "active" && activeBlocked;
  const enabled = targets.filter((t) => !isBlocked(t));
  const tried = state.status === "error" ? state.values?.status : undefined;
  // Sem pré-seleção: um clique distraído em "Mudar status" não pode gravar um evento
  // permanente no histórico. Depois de um erro, a escolha feita volta.
  const selected = enabled.find((t) => t === tried) ?? "";

  return (
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      {/*
        <select> nativo não aplica uma nova defaultValue depois de montado, e o React reseta o
        formulário após cada envio. A key remonta o campo quando o status muda ou quando um erro
        precisa devolver a escolha feita.
      */}
      <SelectField
        key={`${current}:${selected}`}
        id="status-to"
        name="status"
        label="Novo status"
        defaultValue={selected}
        errors={state.fieldErrors?.status}
      >
        <option value="" disabled>
          Escolha o novo status
        </option>
        {targets.map((t) => (
          <option key={t} value={t} disabled={isBlocked(t)}>
            {isBlocked(t) ? "Ativo (vincule um responsável legal antes)" : STUDENT_STATUS_LABELS[t]}
          </option>
        ))}
      </SelectField>
      <TextareaField
        id="status-reason"
        name="reason"
        label="Motivo (opcional)"
        hint="Fica no histórico e não pode ser apagado. Não registre dados de saúde; use as observações."
        maxLength={280}
        rows={2}
        defaultValue={state.status === "error" ? (state.values?.reason ?? "") : ""}
        errors={state.fieldErrors?.reason}
      />
      <SubmitButton pendingLabel="Salvando…" className="justify-self-start">
        Mudar status
      </SubmitButton>
    </form>
  );
}
