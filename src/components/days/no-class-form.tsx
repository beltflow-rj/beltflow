"use client";

import { CalendarOff, Megaphone } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import {
  Field,
  focusReply,
  FormMessage,
  SubmitButton,
  useFormError,
} from "@/components/forms/form-parts";
import { NO_CLASS_START_ID, useUndonePeriod } from "@/components/days/no-class-desk";
import { Button } from "@/components/ui/button";
import type { NoClassReply } from "@/features/days/actions";
import {
  type GridHour,
  isNoClassRange,
  NO_CLASS_MAX_DAYS,
  NO_CLASS_REASON_MAX,
  type NoClassPeriod,
  previewNoClass,
  previewText,
} from "@/lib/days/domain";
import {
  type ActionState,
  formKey,
  formValues,
  initialActionState,
  settleFormAction,
} from "@/lib/forms";

const optionClass =
  "has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition-colors has-[:disabled]:cursor-default has-[:disabled]:opacity-60 has-[[aria-invalid=true]]:border-destructive";

/** O que o formulário manda, em texto. */
function readValues(formData: FormData) {
  const {
    startsOn = "",
    endsOn = "",
    audience = "all",
    reason = "",
  } = formValues(formData, ["startsOn", "endsOn", "audience", "reason"]);
  const classIds = formData.getAll("classIds").filter((v) => typeof v === "string");
  return { startsOn, endsOn, audience, reason, classIds: classIds.join(",") };
}
type Values = ReturnType<typeof readValues>;

const BLANK: Values = { startsOn: "", endsOn: "", audience: "all", reason: "", classIds: "" };

type FormProps = {
  action: (
    prev: ActionState<NoClassReply>,
    formData: FormData,
  ) => Promise<ActionState<NoClassReply>>;
  classes: { id: string; name: string }[];
  bounds: { min: string; max: string };
  today: string;
  grid: GridHour[];
  held: { classId: string; date: string }[];
  /** Os registros que já existem: a aula que eles tiraram não conta de novo. */
  periods: NoClassPeriod[];
};

/**
 * Registrar dias sem aula: de um dia a outro, a academia toda ou algumas turmas, e o motivo. Antes de gravar, diz
 * quantas aulas da grade saem e quantas chamadas desses dias continuam valendo. Registrado, oferece o recado no Mural
 * já escrito, sem obrigar.
 */
export function NoClassForm(props: FormProps) {
  const undone = useUndonePeriod();
  const start: Values = undone
    ? {
        startsOn: undone.startsOn,
        endsOn: undone.endsOn,
        audience: undone.classIds === null ? "all" : "classes",
        // A turma arquivada depois não tem caixa para marcar.
        classIds: props.classes
          .filter((c) => undone.classIds?.includes(c.id))
          .map((c) => c.id)
          .join(","),
        reason: undone.reason ?? "",
      }
    : { ...BLANK, startsOn: props.today };
  // Desfeito um registro, o formulário recomeça com as datas dele.
  return <NoClassFields key={undone?.id ?? "new"} {...props} start={start} />;
}

function NoClassFields({
  action,
  classes,
  bounds,
  grid,
  held,
  periods,
  start,
}: FormProps & { start: Values }) {
  const [state, formAction] = useActionState<ActionState<NoClassReply>, FormData>(
    (prev, formData) => settleFormAction(() => action(prev, formData), readValues(formData)),
    initialActionState,
  );
  // Registrado, a data não volta para hoje: um toque a mais no botão tiraria também as aulas de hoje.
  const defaults = state.status === "success" ? BLANK : start;
  const values = state.status === "error" ? { ...defaults, ...state.values } : defaults;
  const [draft, setDraft] = useState(values);
  // A prévia segue os campos também quando eles mudam sem onChange: o que se marcou antes de a página carregar inteira,
  // e a volta ao que foi enviado, ou ao começo, depois de cada resposta.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (form.current) setDraft(readValues(new FormData(form.current)));
  }, [state]);
  // Registrado, o formulário volta ao começo e o foco se perderia: ele vai para a resposta, no alto, junto do recado.
  const reply = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "success")
      focusReply(reply.current?.querySelector<HTMLElement>('[role="status"]') ?? null);
  }, [state]);
  const { message } = useFormError(
    state,
    () => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null,
  );
  const errors = state.fieldErrors ?? {};
  const marked = (ids: string) => ids.split(",").filter(Boolean);
  const forClasses = draft.audience === "classes";
  const range = { from: draft.startsOn, to: draft.endsOn || draft.startsOn };
  const chosen = marked(draft.classIds);
  const preview =
    forClasses && chosen.length === 0
      ? null
      : previewNoClass({ ...range, classIds: forClasses ? chosen : null }, grid, held, periods);
  const text = preview && previewText(preview);
  const href = state.status === "success" ? state.data?.announcementHref : null;

  return (
    <div className="grid min-w-0 gap-5">
      {state.status === "success" ? (
        <div ref={reply} className="grid gap-3">
          <FormMessage state={state} />
          {href ? (
            <div className="bg-brand-soft/60 grid gap-3 rounded-2xl p-4">
              <p className="text-sm text-pretty">
                <span className="font-bold">Quer avisar os alunos?</span> O recado do Mural já vem
                escrito, sem o motivo. Você confere antes de publicar.
              </p>
              <Button asChild variant="outline" className="bg-card h-11 w-fit rounded-full px-4">
                <Link href={href}>
                  <Megaphone aria-hidden />
                  Escrever o recado
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <form
        key={formKey(state)}
        ref={form}
        action={formAction}
        onChange={(event) => setDraft(readValues(new FormData(event.currentTarget)))}
        noValidate
        className="grid min-w-0 gap-5"
      >
        {message}
        <div className="grid items-start gap-4 min-[22rem]:grid-cols-2">
          <Field
            id={NO_CLASS_START_ID}
            name="startsOn"
            type="date"
            label="Primeiro dia"
            required
            min={bounds.min}
            max={bounds.max}
            defaultValue={values.startsOn}
            errors={errors.startsOn}
          />
          <Field
            name="endsOn"
            type="date"
            label="Último dia"
            min={draft.startsOn || bounds.min}
            max={bounds.max}
            defaultValue={values.endsOn}
            hint="Em branco: um dia só."
            errors={errors.endsOn}
          />
        </div>

        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-1.5 text-sm leading-none font-medium">Quem fica sem aula</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["all", "classes"] as const).map((audience) => (
              <label key={audience} className={optionClass}>
                <input
                  type="radio"
                  name="audience"
                  value={audience}
                  defaultChecked={values.audience === audience}
                  disabled={audience === "classes" && classes.length === 0}
                  className="accent-primary size-4 shrink-0"
                />
                {audience === "all" ? "Toda a academia" : "Algumas turmas"}
              </label>
            ))}
          </div>
        </fieldset>
        {/* Escondida, e não tirada: quem troca de ideia encontra as turmas como deixou. */}
        <fieldset hidden={!forClasses} className="grid min-w-0 gap-2 [&[hidden]]:hidden">
          <legend className="mb-1.5 text-sm leading-none font-medium">Turmas</legend>
          {errors.classIds?.length ? (
            <p id="no-class-classes-error" className="text-destructive text-xs">
              {errors.classIds.join(" ")}
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {classes.map((c) => (
              <label key={c.id} className={optionClass}>
                <input
                  type="checkbox"
                  name="classIds"
                  value={c.id}
                  defaultChecked={marked(values.classIds).includes(c.id)}
                  aria-invalid={errors.classIds ? true : undefined}
                  aria-describedby={errors.classIds ? "no-class-classes-error" : undefined}
                  className="accent-primary size-4 shrink-0 aria-invalid:scroll-mt-28"
                />
                <span className="min-w-0 wrap-anywhere">{c.name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field
          name="reason"
          label="Motivo (opcional)"
          autoComplete="off"
          maxLength={NO_CLASS_REASON_MAX}
          defaultValue={values.reason}
          hint="Só a equipe vê. Exemplo: recesso de fim de ano."
          errors={errors.reason}
        />

        {/* Sempre na tela, mesmo vazio: o leitor de tela só anuncia o que muda dentro dele. */}
        <div aria-live="polite" data-no-class-preview className="text-sm">
          {text ? (
            <div className="bg-muted grid gap-1 rounded-2xl p-3.5">
              <p className="font-bold">{text.lessons}</p>
              {text.held ? <p className="text-pretty">{text.held}</p> : null}
            </div>
          ) : draft.endsOn && !isNoClassRange(range.from, range.to) ? (
            <p className="text-muted-foreground">
              {range.to < range.from
                ? "O último dia vem antes do primeiro."
                : `Cada registro vai até ${NO_CLASS_MAX_DAYS} dias.`}
            </p>
          ) : null}
        </div>

        <SubmitButton pendingLabel="Registrando…" className="justify-self-start">
          <CalendarOff aria-hidden />
          Registrar dias sem aula
        </SubmitButton>
      </form>
    </div>
  );
}
