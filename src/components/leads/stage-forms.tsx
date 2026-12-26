"use client";

import { CalendarPlus, CircleMinus } from "lucide-react";
import { type ReactNode, useActionState, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { CancelButton, Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { formatScheduleSummary } from "@/lib/classes/format";
import type { NoClassPeriod } from "@/lib/days/domain";
import { type ActionState, formKey, initialActionState, settledAction } from "@/lib/forms";

import { ChoicePills } from "./choice-pills";
import type { FormAction, TrialClassOption } from "./types";
import {
  LEAD_NOTE_MAX,
  LOST_REASON_LABELS,
  LOST_REASONS,
  type LeadStage,
  NO_HEALTH_DATA_HINT,
  noClassTrialText,
  offScheduleText,
} from "./view";

/**
 * Um botão que muda a etapa direto ("Marcar como contatado", "Reabrir"): a etapa de destino vai
 * num campo oculto e a RPC confere se a transição vale.
 */
export function StageButton({
  action,
  to,
  children,
}: {
  action: FormAction;
  to: LeadStage;
  children: ReactNode;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  return (
    <form action={formAction} className="grid gap-2">
      <input type="hidden" name="stage" value={to} />
      <SubmitButton variant="outline" className="bg-card w-fit" pendingLabel="Salvando…">
        {children}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

/**
 * Agendar (ou remarcar) a aula experimental: a data (a partir de hoje, no fuso da academia) e a
 * turma, com os dias e horários dela. Dia fora da grade, ou sem aula, só avisa: pode ser uma aula extra. Vai para
 * a etapa "Aula agendada".
 */
export function ScheduleTrialForm({
  action,
  classes,
  today,
  defaultDate,
  defaultClassId,
  rescheduling,
  noClassPeriods = [],
}: {
  action: FormAction;
  classes: TrialClassOption[];
  today: string;
  defaultDate?: string | null;
  defaultClassId?: string | null;
  rescheduling: boolean;
  /** Os dias sem aula daqui para a frente: escolher um deles só avisa. */
  noClassPeriods?: NoClassPeriod[];
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["trialOn", "trialClassId"]),
    initialActionState,
  );
  const values = state.status === "error" ? state.values : undefined;
  // Turma arquivada não está na lista: sem isto, o campo mostraria a primeira delas como se fosse a escolhida.
  const firstClassId = classes.find((c) => c.id === defaultClassId)?.id ?? "";
  const [picked, setPicked] = useState({ date: defaultDate ?? "", classId: firstClassId });
  const offSchedule =
    noClassTrialText(picked.classId, picked.date, noClassPeriods) ??
    offScheduleText(
      classes.find((c) => c.id === picked.classId),
      picked.date,
    );
  return (
    // A turma escolhida volta depois de um erro (remonta com os valores devolvidos).
    <form
      key={formKey(state)}
      action={formAction}
      onChange={(event) => {
        const data = new FormData(event.currentTarget);
        setPicked({
          date: String(data.get("trialOn") ?? ""),
          classId: String(data.get("trialClassId") ?? ""),
        });
      }}
      noValidate
      className="grid gap-4"
    >
      <FormMessage state={state} />
      <input type="hidden" name="stage" value="trial_scheduled" />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          name="trialOn"
          label="Data da aula"
          type="date"
          min={today}
          required
          defaultValue={values?.trialOn ?? defaultDate ?? ""}
          errors={state.fieldErrors?.trialOn}
        />
        <SelectField
          name="trialClassId"
          label="Turma"
          required
          defaultValue={values?.trialClassId ?? firstClassId}
          hint="O professor vê o nome e a idade de quem vem na chamada desta turma, nesse dia."
          errors={state.fieldErrors?.trialClassId}
        >
          <option value="" disabled>
            Escolha a turma
          </option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {`${c.name} (${formatScheduleSummary(c.schedules)})`}
            </option>
          ))}
        </SelectField>
      </div>
      <p role="status" className="text-warning text-sm font-semibold empty:hidden">
        {offSchedule}
      </p>
      {classes.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nenhuma turma ativa para escolher. Crie ou desarquive uma turma antes de agendar.
        </p>
      ) : null}
      <SubmitButton
        pendingLabel="Agendando…"
        className="justify-self-start"
        disabled={classes.length === 0}
      >
        <CalendarPlus aria-hidden />
        {rescheduling ? "Remarcar aula" : "Agendar aula"}
      </SubmitButton>
    </form>
  );
}

/**
 * "Perdido": abre a lista fechada de motivos (preço, horário, distância, sem resposta, outro) e
 * confirma. O motivo é obrigatório; o banco recusa sem ele.
 */
export function LostForm({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["lostReason"]),
    initialActionState,
  );
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<HTMLDivElement>(null);
  const values = state.status === "error" ? state.values : undefined;

  if (!open) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="bg-card h-11 w-fit rounded-full px-4"
        onClick={() => {
          flushSync(() => setOpen(true));
          firstRef.current?.querySelector("input")?.focus();
        }}
      >
        <CircleMinus aria-hidden />
        Marcar como perdido
      </Button>
    );
  }

  return (
    <form action={formAction} noValidate className="bg-muted/50 grid gap-4 rounded-2xl p-4">
      <FormMessage state={state} />
      <input type="hidden" name="stage" value="lost" />
      <div ref={firstRef}>
        <ChoicePills
          name="lostReason"
          legend="Por que não seguiu?"
          options={LOST_REASONS.map((r) => ({ value: r, label: LOST_REASON_LABELS[r] }))}
          defaultValue={values?.lostReason as (typeof LOST_REASONS)[number] | undefined}
          errors={state.fieldErrors?.lostReason}
        />
      </div>
      <p className="text-muted-foreground text-xs">Dá para reabrir depois, se a pessoa voltar.</p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Salvando…">Marcar como perdido</SubmitButton>
        <CancelButton
          className="h-11 rounded-full"
          onClick={() => {
            flushSync(() => setOpen(false));
            triggerRef.current?.focus();
          }}
        >
          Cancelar
        </CancelButton>
      </div>
    </form>
  );
}

/** Observação no histórico do interessado (nota curta, sem dado de saúde). */
export function LeadNoteForm({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["note"]),
    initialActionState,
  );
  return (
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="kind" value="note" />
      <TextareaField
        id="lead-note"
        name="note"
        label="Nova observação"
        hint={`Até ${LEAD_NOTE_MAX} caracteres. Fica no histórico até a pessoa virar aluno. ${NO_HEALTH_DATA_HINT}`}
        required
        maxLength={LEAD_NOTE_MAX}
        rows={3}
        defaultValue={state.status === "error" ? (state.values?.note ?? "") : ""}
        errors={state.fieldErrors?.note}
      />
      <SubmitButton pendingLabel="Registrando…" className="justify-self-start">
        Registrar observação
      </SubmitButton>
    </form>
  );
}
