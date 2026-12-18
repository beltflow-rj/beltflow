"use client";

import { ClipboardList } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { openSessionAction } from "@/features/attendance/actions";
import { type ActionState, initialActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * "Abrir chamada" de um horário da grade: campos ocultos (turma, horário e data) para
 * openSessionAction, que abre a aula (ou devolve a que já existe) e leva para a chamada dela. No
 * erro, o motivo aparece logo abaixo do botão.
 */
export function DaySlotOpenForm({
  slug,
  classId,
  scheduleId,
  sessionDate,
  context,
  className,
}: {
  slug: string;
  classId: string;
  scheduleId: string;
  sessionDate: string;
  /** Complemento para leitor de tela: "Treino livre, 07:00–08:00". */
  context: string;
  className?: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    openSessionAction.bind(null, slug),
    initialActionState,
  );
  return (
    <form action={formAction} className={cn("grid gap-2", className)}>
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <input type="hidden" name="sessionDate" value={sessionDate} />
      <SubmitButton pendingLabel="Abrindo…" className="w-full sm:w-fit">
        <ClipboardList aria-hidden />
        Abrir chamada
        <span className="sr-only">: {context}</span>
      </SubmitButton>
      {state.status === "error" ? <FormMessage state={state} /> : null}
    </form>
  );
}
