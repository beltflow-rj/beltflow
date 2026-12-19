"use client";

import { ClipboardList } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { openSessionAction } from "@/features/attendance/actions";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * "Abrir chamada" de um horário da grade: campos ocultos (turma, horário e data) para
 * openSessionAction, que abre a aula (ou devolve a que já existe) e leva para a chamada dela. No
 * erro, o motivo aparece logo abaixo do botão, inclusive sem conexão (settleFormAction): a tela
 * "Chamada" continua, e não vira a tela de erro.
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
    (prev, formData) => settleFormAction(() => openSessionAction(slug, prev, formData)),
    initialActionState,
  );
  // O erro recebe o foco: o botão fica parado durante o envio, e o foco iria para o começo da
  // página.
  const messageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error") messageRef.current?.focus();
  }, [state]);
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
      {state.status === "error" ? (
        <div ref={messageRef} tabIndex={-1} className="rounded-lg">
          <FormMessage state={state} />
        </div>
      ) : null}
    </form>
  );
}
