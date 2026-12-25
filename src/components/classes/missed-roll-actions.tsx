"use client";

import { CalendarOff } from "lucide-react";
import { useActionState, useCallback, useId, useRef, useState } from "react";
import { flushSync, useFormStatus } from "react-dom";

import { useOpenedBy } from "@/components/app/opened-by";
import { useReportRow } from "@/components/app/row-results";
import { DaySlotOpenForm } from "@/components/classes/day-slot-open-form";
import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { skipMissedRollAction } from "@/features/attendance/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { CLASS_LIMITS as L } from "@/lib/validations/classes";

function BackButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 px-4"
      disabled={pending}
      onClick={onClick}
    >
      Voltar
    </Button>
  );
}

/**
 * O que fazer com uma aula sem chamada: "Abrir chamada" (o formulário de sempre) ou "Não houve aula", em dois passos
 * no próprio lugar (o motivo, com a regra do cancelamento, e a confirmação). Deu certo, a linha sai da lista, e a
 * resposta fica no RowResults dela, com o foco.
 */
export function MissedRollActions({
  slug,
  rowId,
  classId,
  scheduleId,
  extra,
  reason,
  sessionDate,
  context,
}: {
  slug: string;
  /** O id da linha na lista (RowResults). */
  rowId: string;
  classId: string;
  scheduleId: string;
  /** Para "Abrir chamada", quando o horário já saiu da grade (DaySlotOpenForm). */
  extra?: { startTime: string; durationMinutes: number };
  /** O motivo mais provável, já escrito: quem não concorda digita por cima. */
  reason?: string;
  sessionDate: string;
  /** Para leitor de tela: "Treino livre, Ontem, terça-feira, 22 de dezembro, 07:00–08:00". */
  context: string;
}) {
  const report = useReportRow();
  const userId = useOpenedBy();
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev, formData) => {
    const skip = settledAction(skipMissedRollAction.bind(null, slug, userId), ["reason"]);
    const next = await skip(prev, formData);
    report(rowId, next);
    return next;
  }, initialActionState);
  const [skipping, setSkipping] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const reasonId = useId();
  const effectId = useId();
  // Motivo recusado: o foco vai para o campo; outro erro, para a mensagem.
  const focusReason = useCallback(
    () => (state.fieldErrors?.reason?.length ? reasonRef.current : null),
    [state],
  );
  const { error, message, dismiss } = useFormError(state, focusReason);

  function show() {
    flushSync(() => setSkipping(true));
    // Com foco e selecionado: o que vier escrito se troca digitando.
    reasonRef.current?.focus();
    reasonRef.current?.select();
  }

  function hide() {
    flushSync(() => {
      setSkipping(false);
      dismiss();
    });
    triggerRef.current?.focus();
  }

  if (!skipping) {
    return (
      // Lado a lado a partir de 360 px; mais estreito, um embaixo do outro.
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <DaySlotOpenForm
          slug={slug}
          classId={classId}
          scheduleId={scheduleId}
          extra={extra}
          sessionDate={sessionDate}
          context={context}
          className="min-w-0 flex-1 basis-35 has-[[role=alert]]:basis-full sm:flex-none sm:basis-auto"
        />
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 min-w-0 flex-1 basis-35 px-4 sm:flex-none sm:basis-auto"
          onClick={show}
        >
          <CalendarOff className="max-sm:hidden" aria-hidden />
          Não houve aula
          <span className="sr-only">: {context}</span>
        </Button>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      noValidate
      aria-label={`Não houve aula: ${context}`}
      className="grid w-full gap-3 sm:max-w-xl"
    >
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <input type="hidden" name="sessionDate" value={sessionDate} />
      {message}
      <p id={effectId} className="text-sm text-pretty">
        A aula fica como cancelada, com o motivo, e não conta na frequência nem na graduação.
      </p>
      <TextareaField
        ref={reasonRef}
        id={reasonId}
        name="reason"
        label="Motivo"
        hint={`De ${L.cancelReasonMin} a ${L.cancelReasonMax} caracteres. Exemplo: feriado, chuva forte.`}
        rows={2}
        maxLength={L.cancelReasonMax}
        required
        defaultValue={error?.values?.reason ?? reason ?? ""}
        errors={error?.fieldErrors?.reason}
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="destructive" pendingLabel="Registrando…" aria-describedby={effectId}>
          Confirmar que não houve
        </SubmitButton>
        <BackButton onClick={hide} />
      </div>
    </form>
  );
}
