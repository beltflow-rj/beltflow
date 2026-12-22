"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { BadgeCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Field, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import {
  CONFIRM_REASON_TEXT,
  confirmJustificationReasons,
  confirmSeals,
  confirmSentence,
  suggestedTrack,
  yearAge,
} from "@/lib/graduation/approval";
import { approverWarnings, representedDegrees } from "@/lib/graduation/domain";
import type { BeltColor, BeltTrack } from "@/lib/graduation/official-rules";
import { type SheetDates, sheetDatesFor } from "@/lib/graduation/starting-belts";
import {
  JUSTIFICATION_NEEDED_MESSAGE,
  JUSTIFICATION_NOT_KEPT,
  sealsSentence,
  TRACK_LABELS,
} from "@/lib/graduation/student-view";
import { BELT_LABELS, BELTS } from "@/lib/students/domain";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

import { ApproverWarnings, Notice } from "../parts";

const L = GRADUATION_LIMITS;
const JUSTIFICATION_MESSAGE = translateDbError({ message: "justification_required" });
const DATE_INVALID = translateDbError({ message: "graduation_date_invalid" });
const KIDS_PRIOR = BELTS.filter((b) => b.kids);

export type LevelOption = { id: string; belt: BeltColor; maxDegrees: number };
export type TrackLevels = Record<BeltTrack, LevelOption[]>;

const formSchema = z
  .object({
    track: z.enum(["kids", "adults"], { error: "Escolha a trilha." }),
    levelId: z.string().min(1, { error: "Escolha a faixa." }),
    degree: z.string().min(1, { error: "Escolha o grau." }),
    beltSince: z.string().refine((v) => isCalendarDate(v), {
      error: "Informe desde quando o aluno está nesta faixa.",
    }),
    degreeSince: z
      .string()
      .refine((v) => v === "" || isCalendarDate(v), { error: "Data do último grau inválida." }),
    priorKidsBelt: z.string(),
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
  })
  .refine((v) => v.degreeSince === "" || v.degreeSince >= v.beltSince, {
    path: ["degreeSince"],
    error: "O último grau não pode ser antes da entrada na faixa.",
  });
type Values = z.infer<typeof formSchema>;

type Props = {
  /** confirmStartingBeltAction com (slug, studentId) no bind. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  studentName: string;
  birthDate: string;
  declaredBelt: BeltColor | null;
  declaredDegree: number | null;
  /** Datas que vieram na planilha, para a faixa e o grau declarados. */
  sheetDates: SheetDates;
  /** O aluno já teve qualquer histórico (ativo ou anulado): reconfirmar pede justificativa. */
  hasHistory: boolean;
  levels: TrackLevels;
  today: string;
  /** Quem confirma. O nome vai para o histórico, e não muda depois. */
  approver: { name: string; belt: BeltColor; degree: number | null };
  /** O que fazer se o nome estiver errado (signerHelp). */
  signerHelp: string;
  cancelHref: string;
  /** Página de "Conferir faixas" de onde a pessoa veio: a confirmação volta para ela. */
  listPage: number | null;
};

function degreeLabel(d: number) {
  return d === 0 ? "Sem grau" : `${d}º grau`;
}

/** Faixa da trilha igual à declarada; senão a primeira (branca). */
function levelFor(levels: readonly LevelOption[], declared: BeltColor | null) {
  return levels.find((l) => l.belt === declared) ?? levels[0];
}

/**
 * Confirmar a faixa atual (ponto de partida). Trilha, faixa e grau começam com a declarada; grau
 * declarado acima do limite da faixa começa vazio, com aviso. As datas começam com as da planilha,
 * se vieram. Avisa antes quando a confirmação vai pedir justificativa (idade, acima da declarada ou
 * reconfirmação); o banco confere de novo.
 */
export function ConfirmBeltForm({
  action,
  studentName,
  birthDate,
  declaredBelt,
  declaredDegree,
  sheetDates,
  hasHistory,
  levels,
  today,
  approver,
  signerHelp,
  cancelHref,
  listPage,
}: Props) {
  const [state, formAction, isPending] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const confirmRef = useRef<HTMLButtonElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const sentenceId = useId();
  const sealsId = useId();
  const justificationTextId = useId();
  const signerId = useId();
  const immutableId = useId();
  const age = yearAge(birthDate, today);
  const initialTrack = suggestedTrack(declaredBelt, age);
  const initialLevel = levelFor(levels[initialTrack], declaredBelt);
  // Depois da preta, o grau declarado é o que a faixa já representa (o 7º, na vermelha e preta).
  const startingDegree = representedDegrees(declaredBelt).includes(declaredDegree ?? 0)
    ? 0
    : (declaredDegree ?? 0);
  const declaredFits =
    initialLevel?.belt === declaredBelt ? startingDegree <= initialLevel.maxDegrees : true;
  const initialDegree =
    initialLevel?.belt === declaredBelt ? (declaredFits ? String(startingDegree) : "") : "0";

  const sheetFor = (belt: BeltColor | undefined, degree: string) =>
    sheetDatesFor(
      sheetDates,
      { belt: declaredBelt, degree: declaredDegree },
      { belt, degree: Number(degree) },
    );

  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    mode: "onTouched",
    defaultValues: {
      track: initialTrack,
      levelId: initialLevel?.id ?? "",
      degree: initialDegree,
      ...sheetFor(initialLevel?.belt, initialDegree),
      priorKidsBelt: "",
      notes: "",
      justification: "",
    },
  });
  const { register, control, formState, getValues, setValue, setError } = form;

  const [confirmingFor, setConfirmingFor] = useState<ActionState | null>(null);
  const confirming = confirmingFor === state;

  const track = useWatch({ control, name: "track" });
  const levelId = useWatch({ control, name: "levelId" });
  const degreeValue = useWatch({ control, name: "degree" });
  const beltSince = useWatch({ control, name: "beltSince" });
  const degreeSince = useWatch({ control, name: "degreeSince" });
  const justification = useWatch({ control, name: "justification" });

  const trackLevels = levels[track] ?? [];
  const level = trackLevels.find((l) => l.id === levelId) ?? null;
  const degree = degreeValue === "" ? null : Number(degreeValue);
  // O que a planilha diz para a faixa e o grau escolhidos agora.
  const sheet = sheetFor(level?.belt, degreeValue);
  const dateHint = (value: string, fromSheet: string) =>
    value !== "" && value === fromSheet
      ? "Veio da planilha. Confira antes de confirmar."
      : "Sem o dia exato, use o primeiro dia do mês.";
  const reasons = level
    ? confirmJustificationReasons({
        track,
        belt: level.belt,
        degree: degree ?? 0,
        declaredBelt,
        declaredDegree,
        hasHistory,
        age,
      })
    : [];
  const warnings = level ? approverWarnings(approver, level.belt) : [];
  const justificationRequired = reasons.length > 0;
  const serverAskedJustification = Boolean(state.fieldErrors?.justification);
  // Sem selo, o banco não guarda a justificativa que ficou escrita: a tela avisa.
  const keptWithSeal = justificationRequired || serverAskedJustification;
  const showJustification = keptWithSeal || justification.trim() !== "";
  const seals = justificationRequired ? confirmSeals(reasons) : null;

  const { message: errorMessage } = useFormError(state, () => {
    const key = Object.keys(state.fieldErrors ?? {})[0];
    return key ? document.getElementById(`field-${key}`) : null;
  });

  const err = (name: keyof Values) => {
    const client = formState.errors[name]?.message;
    if (client) return [String(client)];
    return state.fieldErrors?.[name];
  };

  /** Mudou a faixa ou o grau: a data da planilha sai ou volta junto. A que o mestre digitou fica. */
  function followSheetDates(belt: BeltColor | undefined) {
    const next = sheetFor(belt, getValues("degree"));
    for (const field of ["beltSince", "degreeSince"] as const) {
      if (getValues(field) === sheet[field])
        setValue(field, next[field], { shouldValidate: Boolean(formState.errors[field]) });
    }
  }

  function onTrackChange(next: BeltTrack) {
    const nextLevel = levelFor(levels[next] ?? [], declaredBelt);
    setValue("levelId", nextLevel?.id ?? "");
    setValue("degree", "0");
    if (next === "kids") setValue("priorKidsBelt", "");
    followSheetDates(nextLevel?.belt);
  }

  function onLevelChange(id: string) {
    const next = trackLevels.find((l) => l.id === id);
    const current = Number(getValues("degree"));
    if (next && getValues("degree") !== "" && current > next.maxDegrees) setValue("degree", "");
    followSheetDates(next?.belt);
  }

  function openConfirmation() {
    void form.handleSubmit(() => {
      const since = getValues("beltSince");
      const last = getValues("degreeSince");
      if (since > today || since < birthDate) {
        setError("beltSince", { message: DATE_INVALID }, { shouldFocus: true });
        return;
      }
      if (last !== "" && last > today) {
        setError("degreeSince", { message: DATE_INVALID }, { shouldFocus: true });
        return;
      }
      // A confirmação vai pedir justificativa: ela só abre com a justificativa escrita.
      if (justificationRequired && getValues("justification").trim().length < L.justificationMin) {
        setError("justification", { message: JUSTIFICATION_NEEDED_MESSAGE }, { shouldFocus: true });
        return;
      }
      flushSync(() => setConfirmingFor(state));
      confirmRef.current?.focus();
    })();
  }

  function submitFinal() {
    if (isPending) return;
    const v = getValues();
    const fd = new FormData();
    fd.set("levelId", v.levelId);
    fd.set("degree", v.degree);
    fd.set("beltSince", v.beltSince);
    fd.set("degreeSince", v.degreeSince);
    fd.set("priorKidsBelt", v.track === "adults" ? v.priorKidsBelt : "");
    fd.set("notes", v.notes);
    fd.set("justification", v.justification);
    if (listPage) fd.set("lista", String(listPage));
    startTransition(() => formAction(fd));
  }

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirming) submitFinal();
        else openConfirmation();
      }}
    >
      {errorMessage}

      <p className="text-sm">
        Faixa declarada no cadastro:{" "}
        <span className="font-semibold">
          {declaredBelt
            ? `${BELT_LABELS[declaredBelt]}${declaredDegree ? `, ${declaredDegree}º grau` : ""}`
            : "não informada"}
        </span>
        .
      </p>

      <fieldset disabled={confirming || isPending} className="grid min-w-0 gap-5">
        <legend className="sr-only">Faixa atual do aluno</legend>
        <SelectField
          label="Trilha"
          errors={err("track")}
          {...register("track", { onChange: (e) => onTrackChange(e.target.value as BeltTrack) })}
        >
          <option value="kids">{TRACK_LABELS.kids} (até 15 anos no ano)</option>
          <option value="adults">{TRACK_LABELS.adults} (16 anos ou mais no ano)</option>
        </SelectField>

        <div className="grid items-start gap-5 sm:grid-cols-2">
          {/* A trilha troca as opções: remontado, o seletor mostra a faixa que o formulário guarda. */}
          <SelectField
            key={track}
            label="Faixa"
            errors={err("levelId")}
            {...register("levelId", { onChange: (e) => onLevelChange(e.target.value) })}
          >
            {trackLevels.map((l) => (
              <option key={l.id} value={l.id}>
                {BELT_LABELS[l.belt]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Grau"
            errors={err("degree")}
            {...register("degree", { onChange: () => followSheetDates(level?.belt) })}
          >
            <option value="" disabled>
              Escolha o grau
            </option>
            {level
              ? Array.from({ length: level.maxDegrees + 1 }, (_, d) => (
                  <option key={d} value={d}>
                    {degreeLabel(d)}
                  </option>
                ))
              : null}
          </SelectField>
        </div>

        {!declaredFits ? (
          <Notice tone="warning">
            <p>O grau declarado ({declaredDegree}º) passa do limite desta faixa. Escolha o grau.</p>
          </Notice>
        ) : null}

        <div className="grid items-start gap-5 sm:grid-cols-2">
          <Field
            label="Na faixa desde"
            type="date"
            min={birthDate}
            max={today}
            required
            hint={dateHint(beltSince, sheet.beltSince)}
            errors={err("beltSince")}
            {...register("beltSince")}
          />
          <Field
            label="Último grau em (opcional)"
            type="date"
            min={beltSince || birthDate}
            max={today}
            hint={dateHint(degreeSince, sheet.degreeSince)}
            errors={err("degreeSince")}
            {...register("degreeSince")}
          />
        </div>

        {track === "adults" ? (
          <SelectField
            label="Faixa infantil anterior (opcional)"
            hint="Usada nas reduções oficiais de tempo da IBJJF."
            errors={err("priorKidsBelt")}
            {...register("priorKidsBelt")}
          >
            <option value="">Não teve ou não sabe</option>
            {KIDS_PRIOR.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </SelectField>
        ) : null}

        <TextareaField
          label="Observação (opcional)"
          hint="Não registre dados de saúde."
          maxLength={L.notesMax}
          rows={3}
          errors={err("notes")}
          {...register("notes")}
        />

        {reasons.length > 0 ? (
          <Notice tone="warning">
            {reasons.map((r) => (
              <p key={r}>{CONFIRM_REASON_TEXT[r]}</p>
            ))}
            <p>Escreva a justificativa. Ela fica no histórico, junto com o selo.</p>
          </Notice>
        ) : null}

        {showJustification ? (
          <TextareaField
            label={keptWithSeal ? "Justificativa (obrigatória)" : "Justificativa"}
            hint={`${keptWithSeal ? "" : `${JUSTIFICATION_NOT_KEPT} `}De ${L.justificationMin} a ${L.justificationMax} caracteres. Não registre dados de saúde.`}
            maxLength={L.justificationMax}
            rows={3}
            errors={err("justification")}
            {...register("justification")}
          />
        ) : null}
      </fieldset>

      <ApproverWarnings warnings={warnings} />
      <p id={signerId} className="text-sm">
        Quem confirma: <span className="font-semibold">{approver.name}</span>. O nome vai para o
        histórico. {signerHelp}
      </p>

      {confirming && level && degree !== null ? (
        <div className="grid gap-3 rounded-2xl border p-4 sm:p-5">
          <p id={sentenceId} className="font-semibold">
            {confirmSentence(studentName, level.belt, degree, getValues("beltSince"))}
          </p>
          {seals ? (
            <p id={sealsId} className="text-sm">
              {sealsSentence(seals)}
            </p>
          ) : null}
          {justification.trim() ? (
            <div id={justificationTextId} className="grid gap-1 text-sm">
              <p className="wrap-anywhere whitespace-pre-line">
                Justificativa: {justification.trim()}
              </p>
              {keptWithSeal ? null : <p>{JUSTIFICATION_NOT_KEPT}</p>}
            </div>
          ) : null}
          <p id={immutableId} className="text-muted-foreground text-sm">
            O registro não pode ser editado. Para corrigir, anule a confirmação na ficha do aluno.
          </p>
          <div className="flex flex-wrap gap-3">
            <SubmitButton
              ref={confirmRef}
              variant="action"
              pendingLabel="Confirmando…"
              disabled={isPending}
              aria-describedby={[
                sentenceId,
                seals ? sealsId : null,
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
                  Confirmando…
                </>
              ) : (
                <>
                  <BadgeCheck aria-hidden />
                  Confirmar faixa atual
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
          <SubmitButton ref={submitRef} variant="action" pendingLabel="Confirmando…">
            <BadgeCheck aria-hidden />
            Confirmar faixa atual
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
