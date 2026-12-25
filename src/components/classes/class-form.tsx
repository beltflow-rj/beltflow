"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { get, useFieldArray, useForm, useWatch } from "react-hook-form";

import { ScheduleSummary } from "@/components/classes/time-range";
import { Field, FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import { AUDIENCE_LABELS, CLASS_AUDIENCES } from "@/lib/classes/domain";
import {
  CLASS_VERSION_FIELD,
  type ClassFormValues,
  INACTIVE_DEFAULT_INSTRUCTOR_HINT,
} from "@/lib/classes/form-data";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { CLASS_LIMITS, classSchema } from "@/lib/validations/classes";

import {
  currentServerErrors,
  duplicateScheduleRows,
  isDuplicateScheduleMessage,
  nextScheduleRow,
  previewSchedules,
  type ScheduleRow,
  serializeScheduleRows,
  WEEKDAY_OPTIONS,
} from "./class-schedule-rows";

type Props = {
  mode: "create" | "edit";
  /** saveClassAction já com (slug, classId) no bind: classId null cria. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** Valores iniciais (classFormDefaults na edição). */
  defaults: ClassFormValues;
  /** Na edição, a turma de onde saíram os `defaults` (classVersion). */
  version?: string;
  /** Professores ATIVOS (listInstructorOptions). */
  instructors: readonly { id: string; fullName: string }[];
  /** O professor padrão gravado ficou inativo: o select começa vazio e o aviso aparece. */
  inactiveDefaultInstructor?: boolean;
  /** Página de professores, para a dica quando não há nenhum ativo. */
  instructorsHref: string;
  cancelHref: string;
};

/** Aviso dentro do formulário: ícone + texto, no mesmo estilo dos avisos da ficha do aluno. */
function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

/**
 * Cadastro e edição de turma com a grade semanal. Valida no navegador com o mesmo classSchema
 * da Server Action (que valida de novo) e manda a grade em JSON no campo `schedules`. Horário
 * repetido aparece na hora, na linha repetida. O formulário não é limpo depois de um erro: o
 * envio passa pelo React Hook Form, não pelo reset automático do <form>.
 */
export function ClassForm({
  mode,
  action,
  defaults,
  version,
  instructors,
  inactiveDefaultInstructor = false,
  instructorsHref,
  cancelHref,
}: Props) {
  // isPending (e não useFormStatus): o envio passa pela validação assíncrona do React Hook Form
  // e só depois entra na transição, então o React não marca o <form> como pendente sozinho.
  const [state, formAction, isPending] = useActionState<ActionState, FormData>(
    // O nome volta em cada falha: sem um `values` novo, o segundo erro igual não rolava até a mensagem.
    settledAction(action, ["name"]),
    initialActionState,
  );
  // A versão de quando o formulário abriu. A página pode se refazer embaixo dele ("Aparece no
  // site") e trazer a turma já mudada por outra pessoa, mas os campos continuam os da abertura.
  const [seenVersion] = useState(version);
  const formRef = useRef<HTMLFormElement>(null);
  const addRowRef = useRef<HTMLButtonElement>(null);
  const form = useForm<ClassFormValues>({
    // O schema converte números e horários; aqui ele só valida, o servidor revalida tudo.
    resolver: zodResolver(classSchema as never) as never,
    mode: "onTouched",
    defaultValues: defaults,
  });
  const { register, control, formState, getValues } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "schedules" });

  // useWatch (e não watch) para o React Compiler conseguir memoizar o componente.
  const watched = useWatch({ control });
  const rows: ScheduleRow[] = (watched.schedules ?? []).map((row) => ({
    weekday: row?.weekday ?? "",
    startsAt: row?.startsAt ?? "",
    durationMinutes: row?.durationMinutes ?? "",
  }));
  const duplicates = duplicateScheduleRows(rows);
  const preview = previewSchedules(rows);
  // Erro do servidor só vale para o valor enviado: mudou o campo (ou a grade), ele some.
  const server = currentServerErrors(state, {
    name: watched.name ?? "",
    audience: watched.audience ?? "",
    minAge: watched.minAge ?? "",
    maxAge: watched.maxAge ?? "",
    defaultInstructorId: watched.defaultInstructorId ?? "",
    capacity: watched.capacity ?? "",
    schedules: serializeScheduleRows(rows),
  });

  // Erro devolvido pelo servidor (ex.: nome repetido): o foco vai para o primeiro campo marcado. Sem o setFocus do
  // React Hook Form, que não pergunta: quem já digitava a capacidade terminava o número no nome da turma.
  useEffect(() => {
    if (state.status !== "error" || !state.fieldErrors) return;
    const first = Object.keys(state.fieldErrors).find((key) => key !== "schedules");
    if (first) focusReply(null, formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`));
  }, [state]);

  const clientError = (name: string): string | undefined => {
    const found = get(formState.errors, name) as { message?: unknown } | undefined;
    const message = found?.message;
    return typeof message === "string" && message !== "" ? message : undefined;
  };
  const err = (name: string): string[] | undefined => {
    const message = clientError(name);
    return message ? [message] : server[name];
  };
  // Repetição de dia e horário: sempre a conta ao vivo (a do último envio pode estar velha).
  const timeErrors = (index: number): string[] | undefined => {
    const duplicate = duplicates.get(index);
    if (duplicate) return [duplicate];
    const message = clientError(`schedules.${index}.startsAt`);
    if (message && !isDuplicateScheduleMessage(message)) return [message];
    return server[`schedules.${index}.startsAt`];
  };
  const gridErrors = (): string[] | undefined => {
    const list = formState.errors.schedules;
    const message = list?.root?.message ?? list?.message;
    return message ? [message] : server.schedules;
  };

  function addRow() {
    // O foco vai para o dia da linha nova.
    append(nextScheduleRow(getValues("schedules")), { shouldFocus: true });
  }

  function removeRow(index: number) {
    flushSync(() => remove(index));
    // O foco fica na linha que tomou o lugar (ou na anterior); sem linhas, em "Adicionar horário".
    const buttons = formRef.current?.querySelectorAll<HTMLButtonElement>("[data-remove-schedule]");
    const next =
      buttons && buttons.length > 0 ? buttons[Math.min(index, buttons.length - 1)] : null;
    (next ?? addRowRef.current)?.focus();
  }

  const pendingLabel = mode === "create" ? "Cadastrando…" : "Salvando…";
  const gridError = gridErrors();

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (isPending) return;
        void form.handleSubmit(() => {
          const formData = new FormData(formRef.current!);
          formData.set("schedules", serializeScheduleRows(getValues("schedules")));
          startTransition(() => formAction(formData));
        })(event);
      }}
    >
      <FormMessage state={state} />
      {seenVersion === undefined ? null : (
        <input type="hidden" name={CLASS_VERSION_FIELD} value={seenVersion} />
      )}

      <Field
        label="Nome da turma"
        autoComplete="off"
        required
        maxLength={CLASS_LIMITS.nameMax}
        hint="Ex.: Adulto iniciante, Kids 6 a 11 anos, Treino livre."
        defaultValue={defaults.name}
        errors={err("name")}
        {...register("name")}
      />

      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm leading-none font-medium">Público</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {CLASS_AUDIENCES.map((audience) => (
            <label
              key={audience}
              className="has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition-colors"
            >
              <input
                type="radio"
                value={audience}
                defaultChecked={defaults.audience === audience}
                aria-describedby={err("audience") ? "class-audience-error" : undefined}
                className="accent-primary size-4 shrink-0"
                {...register("audience")}
              />
              {AUDIENCE_LABELS[audience]}
            </label>
          ))}
        </div>
        {err("audience") ? (
          <p id="class-audience-error" className="text-destructive text-xs">
            {err("audience")?.join(" ")}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-2">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Idade mínima (opcional)"
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            defaultValue={defaults.minAge}
            errors={err("minAge")}
            {...register("minAge", { deps: "maxAge" })}
          />
          <Field
            label="Idade máxima (opcional)"
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            defaultValue={defaults.maxAge}
            errors={err("maxAge")}
            {...register("maxAge")}
          />
        </div>
        <p className="text-muted-foreground text-xs">
          Fora da faixa, a matrícula continua permitida: só aparece um aviso.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-3">
          <SelectField
            label="Professor padrão"
            defaultValue={defaults.defaultInstructorId}
            hint={
              instructors.length === 0 ? (
                <>
                  Nenhum professor ativo. Cadastre em{" "}
                  <Link
                    href={instructorsHref}
                    target="_blank"
                    rel="noopener"
                    className="text-primary font-semibold underline-offset-4 hover:underline"
                  >
                    Professores
                  </Link>{" "}
                  (abre em outra aba). Dá para salvar a turma assim e escolher o professor depois,
                  em Editar turma.
                </>
              ) : (
                "Vem marcado ao abrir a chamada. Dá para trocar em cada aula."
              )
            }
            errors={err("defaultInstructorId")}
            {...register("defaultInstructorId")}
          >
            <option value="">Sem professor padrão</option>
            {instructors.map((instructor) => (
              <option key={instructor.id} value={instructor.id}>
                {instructor.fullName}
              </option>
            ))}
          </SelectField>
          {inactiveDefaultInstructor ? <Notice>{INACTIVE_DEFAULT_INSTRUCTOR_HINT}</Notice> : null}
        </div>
        <Field
          label="Capacidade (opcional)"
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          hint="Só informativa: a turma cheia não bloqueia matrículas."
          defaultValue={defaults.capacity}
          errors={err("capacity")}
          {...register("capacity")}
        />
      </div>

      <fieldset className="grid gap-3">
        <legend className="text-base font-semibold">Grade semanal</legend>
        <p className="text-muted-foreground -mt-1 text-sm">
          Cada horário vira uma aula na tela Frequência, no horário local da academia.
          {mode === "edit" ? " Mudar a grade não altera as aulas que já aconteceram." : null}
        </p>
        <p className="text-muted-foreground -mt-1 text-sm">
          Quem está na turma leva falta em toda aula dela. Se os alunos se dividem por dia ou
          horário, faça uma turma para cada grupo.
        </p>

        {fields.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
            Nenhum horário na grade. Sem horário, a turma só entra na chamada como aula extra.
          </p>
        ) : (
          <ol className="grid gap-3">
            {fields.map((field, index) => {
              // Ids pela posição: o field.id do React Hook Form é aleatório e mudaria entre o HTML
              // do servidor e a hidratação (o label e o campo ficam juntos de qualquer jeito).
              const id = `schedule-${index}`;
              const rowErrors = server[`schedules.${index}`];
              return (
                <li key={field.id}>
                  <fieldset className="grid grid-cols-2 items-start gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_8.5rem_7.5rem_auto]">
                    <legend className="sr-only">Horário {index + 1}</legend>
                    <SelectField
                      id={`${id}-weekday`}
                      label="Dia"
                      className="col-span-2 sm:col-span-1"
                      defaultValue={field.weekday}
                      errors={err(`schedules.${index}.weekday`)}
                      {...register(`schedules.${index}.weekday`)}
                    >
                      {WEEKDAY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </SelectField>
                    <Field
                      id={`${id}-startsAt`}
                      type="time"
                      label="Início"
                      required
                      defaultValue={field.startsAt}
                      errors={timeErrors(index)}
                      {...register(`schedules.${index}.startsAt`)}
                    />
                    <Field
                      id={`${id}-duration`}
                      label="Duração (min)"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={3}
                      required
                      defaultValue={field.durationMinutes}
                      errors={err(`schedules.${index}.durationMinutes`)}
                      {...register(`schedules.${index}.durationMinutes`)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      data-remove-schedule=""
                      className="col-span-2 h-11 justify-self-start sm:col-span-1 sm:mt-5"
                      aria-label={`Remover horário ${index + 1}`}
                      onClick={() => removeRow(index)}
                    >
                      <Trash2 aria-hidden />
                      Remover
                    </Button>
                  </fieldset>
                  {rowErrors ? (
                    <p className="text-destructive mt-1 text-xs">{rowErrors.join(" ")}</p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}

        {gridError ? (
          <p role="alert" className="text-destructive text-xs">
            {gridError.join(" ")}
          </p>
        ) : null}

        {preview.length > 0 ? (
          <p className="text-sm">
            <span className="text-muted-foreground">Resumo: </span>
            <span className="tabular-nums">
              <ScheduleSummary schedules={preview} />
            </span>
          </p>
        ) : null}

        {fields.length < CLASS_LIMITS.schedulesMax ? (
          <Button
            ref={addRowRef}
            type="button"
            variant="outline"
            className="h-11 justify-self-start px-4"
            onClick={addRow}
          >
            <Plus aria-hidden />
            Adicionar horário
          </Button>
        ) : (
          <p className="text-muted-foreground text-xs">
            A grade chegou ao limite de {CLASS_LIMITS.schedulesMax} horários.
          </p>
        )}
      </fieldset>

      {/*
        Sem campo oculto `schedules` de propósito: ele sairia do HTML do servidor com a grade
        antiga, e um envio antes de a página carregar gravaria essa grade junto com os outros
        campos editados. Sem o campo, a ação recusa o envio (grade ausente) e nada é gravado;
        com a página carregada, o onSubmit monta o `schedules` a partir do formulário.
      */}

      <div className="flex flex-wrap gap-3">
        <SubmitButton variant="action" pendingLabel={pendingLabel} disabled={isPending}>
          {isPending ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden />
              {pendingLabel}
            </>
          ) : mode === "create" ? (
            "Cadastrar turma"
          ) : (
            "Salvar turma"
          )}
        </SubmitButton>
        <Link
          href={cancelHref}
          className="text-primary inline-flex h-11 items-center px-2 text-sm font-semibold underline-offset-4 hover:underline"
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}
