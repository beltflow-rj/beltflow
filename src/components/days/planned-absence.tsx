"use client";

import { CalendarCheck2, CalendarX2 } from "lucide-react";
import { useActionState } from "react";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { CancelButton, Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import type { AlertReply } from "@/lib/actions/domain";
import {
  backOnOf,
  backOnRange,
  PLANNED_ABSENCE_EFFECT,
  plannedAbsenceText,
} from "@/lib/days/domain";
import { type ActionState, formKey, initialActionState, settledAction } from "@/lib/forms";
import { formatDateBR } from "@/lib/students/domain";

/** Registrar ou trocar (setPlannedAbsenceAction, com o slug e o aluno no bind). O tipo é o das respostas de aviso. */
export type PlannedAbsenceAction = (
  prev: ActionState<AlertReply>,
  formData: FormData,
) => Promise<ActionState<AlertReply>>;

/**
 * "Volta em tal dia": o formulário da ausência combinada, na ficha e no aviso de sumiço. Sem campo de texto, de
 * propósito: aqui não se escreve motivo de saúde.
 */
export function PlannedAbsenceForm({
  id,
  who,
  action,
  today,
  backOn = "",
  submitLabel = "Combinar ausência",
  onCancel,
}: {
  /** Um por tela: há um formulário por aviso na lista. */
  id: string;
  who: string;
  action: PlannedAbsenceAction;
  today: string;
  /** O dia da volta já combinado, para trocar. */
  backOn?: string;
  submitLabel?: string;
  /** No aviso, o formulário abre e fecha; na ficha, está sempre lá. */
  onCancel?: () => void;
}) {
  const [state, formAction] = useActionState<ActionState<AlertReply>, FormData>(
    settledAction(action, ["backOn"]),
    initialActionState,
  );
  const range = backOnRange(today);
  return (
    <form
      key={`${backOn}:${formKey(state)}`}
      action={formAction}
      noValidate
      aria-label={`Ausência combinada: ${who}`}
      className="grid min-w-0 gap-4"
    >
      <FormMessage state={state} />
      <Field
        id={id}
        name="backOn"
        type="date"
        label="Volta em"
        required
        min={range.min}
        max={range.max}
        defaultValue={(state.status === "error" ? state.values?.backOn : undefined) ?? backOn}
        errors={state.fieldErrors?.backOn}
        className="max-w-60"
      />
      <p className="text-muted-foreground text-sm text-pretty">
        {PLANNED_ABSENCE_EFFECT} Aqui vai só a data: não é lugar para motivo de saúde.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Salvando…">{submitLabel}</SubmitButton>
        {onCancel ? (
          <CancelButton className="h-11 rounded-full" onClick={onCancel}>
            Cancelar
          </CancelButton>
        ) : null}
      </div>
    </form>
  );
}

/** A ausência combinada na ficha do aluno: até quando vai, trocar a data ou tirar. */
export function PlannedAbsencePanel({
  who,
  awayUntil,
  returnedOn = null,
  today,
  save,
  clear,
}: {
  who: string;
  /** O último dia fora, se ainda vale. */
  awayUntil: string | null;
  /** O treino que acabou com a ausência, antes da data combinada. */
  returnedOn?: string | null;
  today: string;
  save: PlannedAbsenceAction;
  clear: (prev: ActionState) => Promise<ActionState>;
}) {
  const readOnly = useAcademyReadOnly();
  // Aqui, e não junto do botão: tirada a ausência, ele sai da tela, e a resposta tem de ficar.
  const [cleared, clearAction] = useActionState<ActionState, FormData>(
    settledAction((prev: ActionState) => clear(prev)),
    initialActionState,
  );
  return (
    <div className="grid min-w-0 gap-4">
      {cleared.status === "error" || (cleared.status === "success" && !awayUntil) ? (
        <FormMessage state={cleared} />
      ) : null}
      {awayUntil ? (
        <p className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm">
          <CalendarCheck2 className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            <span className="font-bold">{plannedAbsenceText(awayUntil)}.</span> Volta em{" "}
            {formatDateBR(backOnOf(awayUntil))}.
          </span>
        </p>
      ) : returnedOn ? (
        <p className="text-sm text-pretty">
          <span className="font-bold">Voltou em {formatDateBR(returnedOn)}</span>, antes da data
          combinada: a ausência acabou. Vai ficar fora de novo? Marque a volta.
        </p>
      ) : (
        <p className="text-sm text-pretty">
          Avisou que vai viajar ou ficar uns dias fora? Marque quando volta, e o aviso de sumiço
          espera até lá.
        </p>
      )}
      {readOnly && !awayUntil ? null : (
        <PlannedAbsenceForm
          id="planned-absence-back"
          who={who}
          action={save}
          today={today}
          backOn={awayUntil ? backOnOf(awayUntil) : ""}
          submitLabel={awayUntil ? "Trocar a data" : undefined}
        />
      )}
      {/* Um toque só: se combina de novo do mesmo jeito. */}
      {awayUntil && !readOnly ? (
        <form action={clearAction}>
          <SubmitButton variant="outline" pendingLabel="Tirando…" className="bg-card w-fit">
            <CalendarX2 aria-hidden />
            Tirar a ausência
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
