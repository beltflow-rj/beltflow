"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { BadgeCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useId, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Field, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import {
  type CurrentRank,
  degreeChoices,
  type DestinationOption,
  promotionSentence,
  sealPreview,
  type StepInfo,
  skippedBeltSeals,
} from "@/lib/graduation/approval";
import {
  applicableExceptions,
  approverWarnings,
  hasPartialData,
  OFFICIAL_EXCEPTION_LABELS,
} from "@/lib/graduation/domain";
import type { BeltColor } from "@/lib/graduation/official-rules";
import {
  JUSTIFICATION_NEEDED_MESSAGE,
  SEAL_TEXT,
  sealKeys,
  sealsSentence,
} from "@/lib/graduation/student-view";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

import { PartialDataFootnote, Seal, SituationBadge, StepDetails } from "../../criteria";
import { ApproverWarnings, Notice } from "../parts";
import type { DateCheck } from "./check-date";

const L = GRADUATION_LIMITS;
const DATE_INVALID = translateDbError({ message: "graduation_date_invalid" });
const JUSTIFICATION_MESSAGE = translateDbError({ message: "justification_required" });

const formSchema = z.object({
  destination: z.string().min(1, { error: "Escolha o destino." }),
  degree: z.string().min(1, { error: "Escolha o grau." }),
  graduatedOn: z
    .string()
    .refine((v) => isCalendarDate(v), { error: "Informe a data da graduação." }),
  exceptions: z.array(z.string()),
  notes: z.string().refine((v) => v.trim().length <= L.notesMax, {
    error: `A observação pode ter até ${L.notesMax} caracteres.`,
  }),
  justification: z.string().refine(
    (v) => {
      const n = v.trim().length;
      return n === 0 || (n >= L.justificationMin && n <= L.justificationMax);
    },
    { error: JUSTIFICATION_MESSAGE },
  ),
});
type Values = z.infer<typeof formSchema>;

type Props = {
  /** approveGraduationAction com (slug, studentId) no bind. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** checkGraduationDateAction com (slug, studentId) no bind. */
  checkDate: (date: string) => Promise<DateCheck>;
  studentName: string;
  current: CurrentRank;
  options: DestinationOption[];
  /** Passos calculados para hoje. */
  initialSteps: StepInfo[];
  defaultDestination: string;
  /** Hoje no fuso da academia. */
  today: string;
  /** Última graduação (ou nascimento): a data não pode ser antes dela. */
  minDate: string;
  approver: { belt: BeltColor; degree: number | null };
  cancelHref: string;
  /** Critérios da trilha, só para o dono ("Definir critérios" no passo sem critério). */
  rulesHref: string | null;
};

function degreeLabel(d: number) {
  return d === 0 ? "Sem grau" : `${d}º grau`;
}

/**
 * Aprovar graduação (Sprint 04). Destino, grau, data, exceções oficiais, observação e, quando o
 * passo sai da regra ou do critério, a justificativa. Ao mudar a data, a tela consulta a
 * elegibilidade nessa data (checkDate); se o banco ainda pedir justificativa, a ação devolve o
 * erro no campo e o formulário abre a justificativa sem perder o que foi digitado. Antes de
 * enviar, um passo de confirmação com a frase do que vai ser registrado.
 */
export function ApproveForm({
  action,
  checkDate,
  studentName,
  current,
  options,
  initialSteps,
  defaultDestination,
  today,
  minDate,
  approver,
  cancelHref,
  rulesHref,
}: Props) {
  const [state, formAction, isPending] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const sentenceId = useId();
  const sealsId = useId();
  const justificationTextId = useId();
  const immutableId = useId();
  const firstOption = options.find((o) => o.key === defaultDestination) ?? options[0];
  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    mode: "onTouched",
    defaultValues: {
      destination: firstOption?.key ?? "",
      degree: firstOption ? String(firstOption.degree) : "",
      graduatedOn: today,
      exceptions: [],
      notes: "",
      justification: "",
    },
  });
  const { register, control, formState, getValues, setValue, setError } = form;

  // Situação dos passos na data escolhida. Hoje: os passos que vieram com a página.
  // Uma resposta por data: trocar a data de novo antes da resposta não mistura os resultados.
  const [dateChecks, setDateChecks] = useState<Record<string, DateCheck>>({});
  const [checking, startChecking] = useTransition();

  // O passo de confirmação vale para o estado em que foi aberto: chegou resposta nova (erro), ele
  // fecha sozinho e o formulário volta a ficar editável.
  const [confirmingFor, setConfirmingFor] = useState<ActionState | null>(null);
  const confirming = confirmingFor === state;

  const destination = useWatch({ control, name: "destination" });
  const degreeValue = useWatch({ control, name: "degree" });
  const graduatedOn = useWatch({ control, name: "graduatedOn" });
  const justification = useWatch({ control, name: "justification" });
  // As exceções ficam fora do register: com uma caixa só, o React Hook Form devolveria texto, não lista.
  const selectedExceptions = useWatch({ control, name: "exceptions" });

  const option = options.find((o) => o.key === destination) ?? null;
  const degree = Number(degreeValue);
  // Só as exceções que valem para o destino escolhido (recalcula ao trocar o destino).
  const exceptions = option
    ? applicableExceptions(current.track, current.belt, option.stepKind)
    : [];
  const warnings = option ? approverWarnings(approver, option.belt) : [];

  const checkAtDate = dateChecks[graduatedOn];
  const stepsAtDate: StepInfo[] | null =
    graduatedOn === today ? initialSteps : checkAtDate?.ok ? checkAtDate.steps : null;
  const dateCheckFailed = graduatedOn !== today && checkAtDate !== undefined && !checkAtDate.ok;
  // Faixa pulada sai com o selo da regra 8 em qualquer data; o resto depende da linha nessa data.
  const skipSeals = option ? skippedBeltSeals(option) : null;
  const preview =
    option && (stepsAtDate || skipSeals) ? sealPreview(option, degree, stepsAtDate ?? []) : null;
  const justificationRequired = preview?.kind === "outside";
  const chosenStep =
    option && stepsAtDate
      ? stepsAtDate.find((s) => s.levelId === option.levelId && s.degree === degree)
      : undefined;

  const serverAskedJustification = Boolean(state.fieldErrors?.justification);
  const showJustification =
    serverAskedJustification ||
    justification.trim() !== "" ||
    (preview !== null && preview.kind !== "within") ||
    (stepsAtDate === null && graduatedOn !== today);
  const seals = preview?.kind === "outside" ? preview : null;

  const { message: errorMessage } = useFormError(state, () => {
    const key = Object.keys(state.fieldErrors ?? {})[0];
    return key ? document.getElementById(`field-${key}`) : null;
  });

  const err = (name: keyof Values | "exceptions") => {
    const client = formState.errors[name as keyof Values]?.message;
    if (client) return [String(client)];
    return state.fieldErrors?.[name];
  };

  function askDate(date: string) {
    if (date === today || !isCalendarDate(date) || date > today || date < minDate) return;
    if (dateChecks[date]?.ok) return;
    startChecking(async () => {
      let check: DateCheck;
      try {
        check = await checkDate(date);
      } catch {
        check = { ok: false };
      }
      setDateChecks((prev) => ({ ...prev, [date]: check }));
    });
  }

  function onDestinationChange(key: string) {
    const next = options.find((o) => o.key === key);
    if (!next) return;
    setValue("degree", String(next.degree));
    const allowed = applicableExceptions(current.track, current.belt, next.stepKind);
    setValue(
      "exceptions",
      getValues("exceptions").filter((e) => (allowed as string[]).includes(e)),
    );
  }

  function openConfirmation() {
    void form.handleSubmit(() => {
      const date = getValues("graduatedOn");
      if (date > today || date < minDate) {
        setError("graduatedOn", { message: DATE_INVALID }, { shouldFocus: true });
        return;
      }
      // Fora da regra ou do critério: a confirmação só abre com a justificativa escrita.
      if (justificationRequired && getValues("justification").trim().length < L.justificationMin) {
        setError("justification", { message: JUSTIFICATION_NEEDED_MESSAGE }, { shouldFocus: true });
        return;
      }
      flushSync(() => setConfirmingFor(state));
      confirmRef.current?.focus();
    })();
  }

  function submitFinal() {
    if (isPending || !option) return;
    const v = getValues();
    const fd = new FormData();
    fd.set("levelId", option.levelId);
    fd.set("degree", v.degree);
    fd.set("graduatedOn", v.graduatedOn);
    // Só as exceções que valem para o destino (o banco confere de novo).
    for (const e of v.exceptions) {
      if ((exceptions as string[]).includes(e)) fd.append("exceptions", e);
    }
    fd.set("notes", v.notes);
    fd.set("justification", v.justification);
    startTransition(() => formAction(fd));
  }

  const computed = options.filter((o) => o.computed);
  const others = options.filter((o) => !o.computed);
  const sentence = option
    ? promotionSentence(
        studentName,
        current,
        { track: option.track, belt: option.belt, degree: Number.isFinite(degree) ? degree : 0 },
        graduatedOn,
      )
    : "";

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirming) submitFinal();
        else openConfirmation();
      }}
    >
      {errorMessage}

      <fieldset disabled={confirming || isPending} className="grid min-w-0 gap-5">
        <legend className="sr-only">Dados da graduação</legend>
        <SelectField
          label="Destino"
          errors={err("destination")}
          {...register("destination", { onChange: (e) => onDestinationChange(e.target.value) })}
        >
          {computed.length > 0 ? (
            <optgroup label="Passos calculados">
              {computed.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          {others.length > 0 ? (
            <optgroup label="Outro passo à frente">
              {others.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </SelectField>

        <div className="grid items-start gap-5 sm:grid-cols-2">
          <SelectField
            label="Grau"
            hint={
              option?.stepKind === "adult_transition"
                ? "Na passagem para o adulto, o aluno chega sem grau por padrão."
                : undefined
            }
            errors={err("degree")}
            {...register("degree")}
          >
            {option
              ? degreeChoices(option).map((d) => (
                  <option key={d} value={d}>
                    {degreeLabel(d)}
                  </option>
                ))
              : null}
          </SelectField>
          <Field
            label="Data da graduação"
            type="date"
            min={minDate}
            max={today}
            required
            errors={err("graduatedOn")}
            {...register("graduatedOn", { onChange: (e) => askDate(e.target.value) })}
          />
        </div>

        {chosenStep ? (
          <div className="grid gap-2 rounded-2xl border p-4 text-sm">
            <p>
              <SituationBadge
                situation={chosenStep.situation}
                suffix={graduatedOn !== today ? " nessa data" : undefined}
              />
            </p>
            <StepDetails
              situation={chosenStep.situation}
              criteria={chosenStep.criteria}
              reductions={chosenStep.reductions}
              warnings={chosenStep.warnings}
              rulesHref={rulesHref}
            />
            {hasPartialData(chosenStep) ? <PartialDataFootnote /> : null}
          </div>
        ) : null}

        {checking ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Conferindo a situação nessa data…
          </p>
        ) : null}
        {dateCheckFailed ? (
          <Notice tone="warning">
            <p>
              Não foi possível conferir a situação nessa data. Você pode seguir: o registro confere
              tudo de novo ao enviar.
            </p>
          </Notice>
        ) : null}

        {seals ? (
          <Notice tone="warning">
            {seals.skip ? (
              <p>
                {option?.track === "adults"
                  ? `Pular faixa no adulto sai com o selo ${SEAL_TEXT.official}. Escreva a justificativa.`
                  : `Pular faixa no infantil sai com o selo ${SEAL_TEXT.academy}. Escreva a justificativa.`}
              </p>
            ) : (
              <p>Este passo sai com o selo:</p>
            )}
            <ul className="grid gap-2">
              {sealKeys(seals).map((key) => (
                <li key={key}>
                  <Seal seal={key} />
                </li>
              ))}
            </ul>
            {seals.skip ? null : (
              <p>Escreva a justificativa. Ela fica no histórico, junto com o selo.</p>
            )}
          </Notice>
        ) : null}
        {preview?.kind === "unplanned" ? (
          <Notice tone="warning">
            <p>
              Este não é o passo calculado para essa data. Se ficar fora da regra da IBJJF ou do
              critério da academia, o registro sai com o selo e precisa de justificativa.
            </p>
          </Notice>
        ) : null}

        {exceptions.length > 0 ? (
          <fieldset className="grid gap-1">
            <legend className="text-sm font-medium">Exceção oficial declarada (opcional)</legend>
            <p className="text-muted-foreground text-xs">
              Só o que o histórico do BeltFlow não prova. Tira só o selo da IBJJF.
            </p>
            {exceptions.map((e) => (
              <CheckboxField
                key={e}
                id={`field-exception-${e}`}
                name="exceptions"
                label={OFFICIAL_EXCEPTION_LABELS[e]}
                value={e}
                checked={selectedExceptions.includes(e)}
                onChange={(event) =>
                  setValue(
                    "exceptions",
                    event.target.checked
                      ? [...selectedExceptions, e]
                      : selectedExceptions.filter((x) => x !== e),
                  )
                }
              />
            ))}
            {err("exceptions") ? (
              <p id="field-exceptions" tabIndex={-1} className="text-destructive text-xs">
                {err("exceptions")?.join(" ")}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        <TextareaField
          label="Observação (opcional)"
          hint="Não registre dados de saúde."
          maxLength={L.notesMax}
          rows={3}
          errors={err("notes")}
          {...register("notes")}
        />

        {showJustification ? (
          <TextareaField
            label={
              justificationRequired || serverAskedJustification
                ? "Justificativa (obrigatória)"
                : "Justificativa"
            }
            hint={`De ${L.justificationMin} a ${L.justificationMax} caracteres. Não registre dados de saúde.`}
            maxLength={L.justificationMax}
            rows={3}
            errors={err("justification")}
            {...register("justification")}
          />
        ) : null}
      </fieldset>

      <ApproverWarnings warnings={warnings} />

      {confirming ? (
        <div className="grid gap-3 rounded-2xl border p-4 sm:p-5">
          <p id={sentenceId} className="font-semibold">
            {sentence}
          </p>
          {seals ? (
            <p id={sealsId} className="text-sm">
              {sealsSentence(seals)}
            </p>
          ) : null}
          {justification.trim() ? (
            <p id={justificationTextId} className="text-sm wrap-anywhere whitespace-pre-line">
              Justificativa: {justification.trim()}
            </p>
          ) : null}
          <p id={immutableId} className="text-muted-foreground text-sm">
            O registro não pode ser editado. Para corrigir, anule a graduação na ficha do aluno.
          </p>
          <div className="flex flex-wrap gap-3">
            <SubmitButton
              ref={confirmRef}
              variant="action"
              pendingLabel="Aprovando…"
              disabled={isPending}
              aria-describedby={[
                sentenceId,
                seals ? sealsId : null,
                justification.trim() ? justificationTextId : null,
                immutableId,
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {isPending ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden />
                  Aprovando…
                </>
              ) : (
                <>
                  <BadgeCheck aria-hidden />
                  Aprovar graduação
                </>
              )}
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={isPending}
              onClick={() => {
                flushSync(() => setConfirmingFor(null));
                submitRef.current?.focus();
              }}
            >
              Voltar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <SubmitButton
            ref={submitRef}
            variant="action"
            pendingLabel="Aprovando…"
            disabled={!option}
          >
            <BadgeCheck aria-hidden />
            Aprovar graduação
          </SubmitButton>
          <Link
            href={cancelHref}
            className="text-primary inline-flex h-11 items-center px-2 text-sm font-semibold underline-offset-4 hover:underline"
          >
            Cancelar
          </Link>
        </div>
      )}
    </form>
  );
}
