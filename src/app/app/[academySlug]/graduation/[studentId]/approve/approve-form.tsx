"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { BadgeCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Field, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import {
  type ActionState,
  failedReadMessage,
  initialActionState,
  readAction,
  settledAction,
} from "@/lib/forms";
import {
  type CurrentRank,
  type DateSteps,
  declaredNoticeText,
  degreeChoices,
  destinationAtDate,
  type DestinationOption,
  type Destinations,
  promotionSentence,
  sealPreview,
  skipNoticeText,
  type StepInfo,
  yearAge,
} from "@/lib/graduation/approval";
import {
  applicableExceptions,
  approverWarnings,
  exceptionLabel,
  hasPartialData,
} from "@/lib/graduation/domain";
import type { BeltColor } from "@/lib/graduation/official-rules";
import {
  JUSTIFICATION_NEEDED_MESSAGE,
  JUSTIFICATION_NOT_KEPT,
  sealKeys,
  sealsSentence,
} from "@/lib/graduation/student-view";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

import { PartialDataFootnote, Seal, SituationBadge, StepDetails } from "../../criteria";
import { ApproverWarnings, Notice } from "../parts";
import type { DateCheck } from "./check-date";

const L = GRADUATION_LIMITS;
const DATE_INVALID = translateDbError({ message: "graduation_date_invalid" });
const DATE_CHECK_FAILED =
  "Não foi possível conferir a situação nessa data. Você pode seguir: o registro confere tudo de novo ao enviar.";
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

/** A resposta de uma data; quando falhou, com a frase que a tela mostra. */
type DateAnswer = Extract<DateCheck, { ok: true }> | { ok: false; message: string };

type Props = {
  /** approveGraduationAction com (slug, studentId) no bind. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** checkGraduationDateAction com (slug, studentId) no bind. */
  checkDate: (date: string) => Promise<DateCheck>;
  studentName: string;
  birthDate: string;
  current: CurrentRank;
  /** Passos e destinos de hoje (os de outra data vêm de checkDate). */
  initial: DateSteps;
  /** Hoje no fuso da academia. */
  today: string;
  /** Última graduação (ou nascimento): a data não pode ser antes dela. */
  minDate: string;
  /** Quem aprova. O histórico guarda este nome; o certificado sai com o atual da ficha. */
  approver: { name: string; belt: BeltColor; degree: number | null };
  /** O que fazer se o nome estiver errado (signerHelp). */
  signerHelp: string;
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
 * elegibilidade nessa data (checkDate) e troca a lista de destinos pela dela; se o banco ainda
 * pedir justificativa, a ação devolve o erro no campo e o formulário abre a justificativa sem perder
 * o que foi digitado. Antes de enviar, um passo de confirmação com a frase do que vai ser registrado.
 */
export function ApproveForm({
  action,
  checkDate,
  studentName,
  birthDate,
  current,
  initial,
  today,
  minDate,
  approver,
  signerHelp,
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
  const declaredId = useId();
  const justificationTextId = useId();
  const signerId = useId();
  const immutableId = useId();
  const first = destinationAtDate(null, 0, initial);
  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    mode: "onTouched",
    defaultValues: {
      destination: first?.option.key ?? "",
      degree: first ? String(first.degree) : "",
      graduatedOn: today,
      exceptions: [],
      notes: "",
      justification: "",
    },
  });
  const { register, control, formState, getValues, setValue, setError } = form;

  // Os destinos na tela: os de hoje, que vieram com a página, ou os da data escolhida. A resposta
  // de uma data chega depois; quem casa o destino lê a lista que está na tela nessa hora (o ref).
  const [shown, setShown] = useState<Destinations>(initial);
  const onScreen = useRef<Destinations>(initial);
  const { options } = shown;
  // O destino escolhido não existe na lista da data nova, e a tela pôs outro no lugar.
  const [replaced, setReplaced] = useState(false);

  // Uma resposta por data: trocar a data de novo antes da resposta não mistura os resultados.
  const [dateChecks, setDateChecks] = useState<Record<string, DateAnswer | undefined>>({});
  const asked = useRef(new Set<string>());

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
  const declared = exceptions.filter((e) => selectedExceptions.includes(e));
  const warnings = option ? approverWarnings(approver, option.belt) : [];

  /** Data de antes de hoje que o registro aceita: a que se pergunta ao banco. */
  const askable = (date: string) => isCalendarDate(date) && date >= minDate && date < today;
  const checkAtDate = dateChecks[graduatedOn];
  const stepsAtDate: StepInfo[] | null =
    graduatedOn === today ? initial.steps : checkAtDate?.ok ? checkAtDate.steps : null;
  const dateCheckError =
    graduatedOn !== today && checkAtDate && !checkAtDate.ok ? checkAtDate.message : null;
  // Sem a resposta da data, a lista na tela ainda é a da outra: a aprovação espera.
  const checking = askable(graduatedOn) && checkAtDate === undefined;
  const yearOf = askable(graduatedOn) ? graduatedOn : today;
  const age = yearAge(birthDate, yearOf);

  // O banco já conferiu este mesmo pedido e quis a justificativa: a exceção não cobre o que falta.
  // Trocar o destino, o grau, a data ou a exceção faz outro pedido, e a recusa não vale para ele.
  const request = JSON.stringify([option?.levelId, degree, graduatedOn, declared]);
  const [sentRequest, setSentRequest] = useState<string | null>(null);
  const askedJustification = Boolean(state.fieldErrors?.justification);
  const refused = askedJustification && sentRequest === request;
  // Faixa pulada sai com o selo da regra 8 em qualquer data; o resto depende da linha nessa data.
  const preview =
    option && (stepsAtDate || option.skip)
      ? sealPreview(option, degree, stepsAtDate ?? [], {
          age,
          declared: declared.length > 0 && !refused,
        })
      : null;
  const justificationRequired = refused || preview?.kind === "outside";
  const chosenStep =
    option && stepsAtDate
      ? stepsAtDate.find((s) => s.levelId === option.levelId && s.degree === degree)
      : undefined;

  const showJustification =
    justificationRequired ||
    justification.trim() !== "" ||
    (preview !== null && preview.kind !== "within") ||
    (stepsAtDate === null && graduatedOn !== today);
  const seals = preview?.kind === "outside" ? preview : null;

  const { message: errorMessage } = useFormError(state, () => {
    const key = Object.keys(state.fieldErrors ?? {})[0];
    return key ? document.getElementById(`field-${key}`) : null;
  });

  const err = (name: keyof Values | "exceptions") => {
    const client = formState.errors[name as keyof Values];
    // Deixou de ser obrigatória: o aviso de que faltava escrever, da tela ou do banco, sai junto.
    const settled = name === "justification" && !justificationRequired;
    if (client?.message && !(settled && client.type === "needed")) return [String(client.message)];
    return settled ? undefined : state.fieldErrors?.[name];
  };

  /** Tira as exceções que não valem para o destino novo. */
  function keepExceptionsOf(next: DestinationOption) {
    const allowed: string[] = applicableExceptions(current.track, current.belt, next.stepKind);
    setValue(
      "exceptions",
      getValues("exceptions").filter((e) => allowed.includes(e)),
    );
  }

  /** Troca a lista de destinos pela da data, sem perder o destino e o grau que existem nela. */
  function showDestinations(next: Destinations) {
    const key = getValues("destination");
    const chosen = onScreen.current.options.find((o) => o.key === key) ?? null;
    const found = destinationAtDate(chosen, Number(getValues("degree")), next);
    onScreen.current = next;
    setShown(next);
    setValue("destination", found?.option.key ?? "");
    setValue("degree", found ? String(found.degree) : "");
    if (found) keepExceptionsOf(found.option);
    setReplaced(chosen !== null && found !== null && !found.same);
  }

  function askDate(date: string) {
    if (date === today) return showDestinations(initial);
    if (!askable(date)) return;
    const known = dateChecks[date];
    if (known?.ok) return showDestinations(known);
    if (asked.current.has(date)) return;
    asked.current.add(date);
    // Data que falhou antes: pergunta de novo, e a tela volta a esperar.
    setDateChecks((prev) => ({ ...prev, [date]: undefined }));
    startTransition(async () => {
      let check: DateAnswer;
      try {
        const answer = await readAction(() => checkDate(date));
        check = answer.ok ? answer : { ok: false, message: DATE_CHECK_FAILED };
      } catch (error) {
        check = { ok: false, message: failedReadMessage(error, DATE_CHECK_FAILED) };
      }
      asked.current.delete(date);
      setDateChecks((prev) => ({ ...prev, [date]: check }));
      if (check.ok && getValues("graduatedOn") === date) showDestinations(check);
    });
  }

  function onDestinationChange(key: string) {
    const next = options.find((o) => o.key === key);
    if (!next) return;
    setReplaced(false);
    setValue("degree", String(next.degree));
    keepExceptionsOf(next);
  }

  function openConfirmation() {
    if (checking) return;
    void form.handleSubmit(() => {
      const date = getValues("graduatedOn");
      if (date > today || date < minDate) {
        setError("graduatedOn", { message: DATE_INVALID }, { shouldFocus: true });
        return;
      }
      // Fora da regra ou do critério: a confirmação só abre com a justificativa escrita.
      if (justificationRequired && getValues("justification").trim().length < L.justificationMin) {
        setError(
          "justification",
          { type: "needed", message: JUSTIFICATION_NEEDED_MESSAGE },
          { shouldFocus: true },
        );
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
    for (const e of declared) fd.append("exceptions", e);
    fd.set("notes", v.notes);
    fd.set("justification", v.justification);
    setSentRequest(request);
    startTransition(() => formAction(fd));
  }

  // A pergunta da data fica no onChange do campo: ela lê refs, e o register roda na renderização.
  const dateField = register("graduatedOn");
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
      {askedJustification && !justificationRequired ? null : errorMessage}

      <fieldset disabled={confirming || isPending} className="grid min-w-0 gap-5">
        <legend className="sr-only">Dados da graduação</legend>
        {/* value nos dois seletores: a lista muda com a data, e sem ele o navegador mostraria a
            primeira opção em vez da escolhida. */}
        <SelectField
          label="Destino"
          errors={err("destination")}
          {...register("destination", { onChange: (e) => onDestinationChange(e.target.value) })}
          value={destination}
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
            value={degreeValue}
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
            hint={
              yearOf.slice(0, 4) !== today.slice(0, 4)
                ? `Idade no ano de ${yearOf.slice(0, 4)}: ${age} anos.`
                : undefined
            }
            errors={err("graduatedOn")}
            {...dateField}
            onChange={(event) => {
              void dateField.onChange(event);
              askDate(event.target.value);
            }}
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
        {dateCheckError ? (
          <Notice tone="warning">
            <p>{dateCheckError}</p>
          </Notice>
        ) : null}

        {options.length === 0 ? (
          <Notice tone="warning">
            <p>Nessa data não há passo à frente para registrar. Escolha outra data.</p>
          </Notice>
        ) : replaced && !checking ? (
          <Notice>
            <p>
              O destino mudou: o que estava escolhido não existe nessa data. Confira o destino e o
              grau.
            </p>
          </Notice>
        ) : null}

        {option && seals ? (
          <Notice tone="warning">
            {seals.skip ? (
              <p>{skipNoticeText(option.track, seals)}</p>
            ) : (
              <p>
                {sealKeys(seals).length > 1
                  ? "Este passo sai com os selos:"
                  : "Este passo sai com o selo:"}
              </p>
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
            {seals.declared ? <p>{declaredNoticeText(true)}</p> : null}
          </Notice>
        ) : null}
        {preview?.kind === "declared" ? (
          <Notice>
            <p>{declaredNoticeText(false)}</p>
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
                label={exceptionLabel(e, current.belt)}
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
            label={justificationRequired ? "Justificativa (obrigatória)" : "Justificativa"}
            hint={`${justificationRequired ? "" : `${JUSTIFICATION_NOT_KEPT} `}De ${L.justificationMin} a ${L.justificationMax} caracteres. Não registre dados de saúde.`}
            maxLength={L.justificationMax}
            rows={3}
            errors={err("justification")}
            {...register("justification")}
          />
        ) : null}
      </fieldset>

      <ApproverWarnings warnings={warnings} />
      <p id={signerId} className="text-sm">
        Quem assina: <span className="font-semibold">{approver.name}</span>. O nome vai para o
        histórico e para o certificado. {signerHelp}
      </p>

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
          {declared.length > 0 ? (
            <p id={declaredId} className="text-sm">
              Exceção declarada: {declared.map((e) => exceptionLabel(e, current.belt)).join("; ")}.
              O registro confere se ela cobre o que falta.
            </p>
          ) : null}
          {justification.trim() ? (
            <div id={justificationTextId} className="grid gap-1 text-sm">
              <p className="wrap-anywhere whitespace-pre-line">
                Justificativa: {justification.trim()}
              </p>
              {justificationRequired ? null : <p>{JUSTIFICATION_NOT_KEPT}</p>}
            </div>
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
                declared.length > 0 ? declaredId : null,
                justification.trim() ? justificationTextId : null,
                signerId,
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
            disabled={!option || checking}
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
