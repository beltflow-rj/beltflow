"use client";

import { ClipboardList } from "lucide-react";
import { useActionState } from "react";

import { HighlightArrow, highlightButtonClass } from "@/components/app/highlight-card";
import { useOpenedBy } from "@/components/app/opened-by";
import { useReportRow } from "@/components/app/row-results";
import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { openSessionAction } from "@/features/attendance/actions";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * "Abrir chamada" de um horário da grade: campos ocultos (turma, horário e data) para
 * openSessionAction, que abre a aula (ou devolve a que já existe) e leva para a chamada dela. No
 * erro, o motivo aparece logo abaixo do botão, com o foco (useFormError), inclusive sem conexão
 * (settleFormAction): a tela "Chamada" continua, e não vira a tela de erro. A aula que saiu da tela
 * com a resposta (a turma mudou de hora) deixa o motivo no RowResults da lista, ou do destaque, pelo
 * `rowId`.
 */
export function DaySlotOpenForm({
  slug,
  rowId,
  classId,
  scheduleId,
  extra,
  sessionDate,
  context,
  className,
  tone = "default",
}: {
  slug: string;
  /** O id da aula na lista dela, ou no destaque (RowResults), quando ali se guardam as respostas. */
  rowId?: string;
  classId: string;
  scheduleId: string;
  /** O horário já saiu da grade: a aula abre como extra, na hora e com a duração que ele tinha. */
  extra?: { startTime: string; durationMinutes: number };
  sessionDate: string;
  /** Complemento para leitor de tela: "Treino livre, 07:00–08:00". */
  context: string;
  className?: string;
  /** "highlight": pílula branca com seta, para o cartão de destaque (fundo azul-marinho). */
  tone?: "default" | "highlight";
}) {
  const report = useReportRow();
  const userId = useOpenedBy();
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev, formData) => {
    const next = await settleFormAction(() => openSessionAction(slug, userId, prev, formData));
    if (rowId) report(rowId, next);
    return next;
  }, initialActionState);
  const { message } = useFormError(state);
  // A turma está sem aula neste dia: o aviso vem antes, e o mesmo botão passa a confirmar.
  const evenSo = state.code === "no_class_day" ? state.values?.evenSo : undefined;
  const label = evenSo ? "Abrir mesmo assim" : "Abrir chamada";
  return (
    // grid-cols-1: na coluna estreita (320 px), o botão encolhe em vez de passar da borda.
    <form action={formAction} className={cn("grid grid-cols-1 gap-2", className)}>
      <input type="hidden" name="classId" value={classId} />
      {extra ? (
        <>
          <input type="hidden" name="startTime" value={extra.startTime} />
          <input type="hidden" name="durationMinutes" value={extra.durationMinutes} />
        </>
      ) : (
        <input type="hidden" name="scheduleId" value={scheduleId} />
      )}
      <input type="hidden" name="sessionDate" value={sessionDate} />
      {evenSo ? <input type="hidden" name="evenSo" value={evenSo} /> : null}
      {tone === "highlight" ? (
        <SubmitButton pendingLabel="Abrindo…" className={cn(highlightButtonClass, "w-fit")}>
          {label}
          <span className="sr-only">: {context}</span>
          <HighlightArrow />
        </SubmitButton>
      ) : (
        <SubmitButton pendingLabel="Abrindo…" className="w-full sm:w-fit">
          <ClipboardList aria-hidden />
          {label}
          <span className="sr-only">: {context}</span>
        </SubmitButton>
      )}
      {message && tone === "highlight" ? (
        // No cartão de destaque, a mensagem ganha fundo claro (o vermelho não lê no azul-marinho).
        <div className="bg-card max-w-md rounded-lg">{message}</div>
      ) : (
        message
      )}
    </form>
  );
}
