"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle, Wand2 } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { get, useFieldArray, useForm } from "react-hook-form";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { BeltInfo } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { saveBeltSystemAction } from "@/features/graduation/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import {
  KIDS_SUGGESTION_LABELS,
  KIDS_SUGGESTIONS,
  type KidsSuggestion,
} from "@/lib/graduation/ibjjf-suggestions";
import type { BeltTrack } from "@/lib/graduation/official-rules";
import {
  applyKidsSuggestion,
  degreeLimit,
  inactiveBeltText,
  isRegistrationOnly,
  officialRule,
  type RulesFormValues,
  rulesFormSchema,
  serializeLevels,
} from "@/lib/graduation/rules-form";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

import { KidsSuggestionNote, OfficialRuleList } from "./rules-parts";

type Props = {
  slug: string;
  systemId: string;
  track: BeltTrack;
  defaults: RulesFormValues;
};

/** Caixa de seleção com rótulo e área de toque de 44 px. */
function CheckboxRow({
  id,
  label,
  hint,
  error,
  ...input
}: React.ComponentProps<"input"> & { id: string; label: string; hint?: string; error?: string }) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="grid gap-1">
      <label
        htmlFor={id}
        className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium has-disabled:cursor-not-allowed has-disabled:opacity-70"
      >
        <input
          id={id}
          type="checkbox"
          className="accent-primary size-5 shrink-0"
          aria-describedby={describedBy || undefined}
          aria-invalid={error ? true : undefined}
          {...input}
        />
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Critérios da academia de uma trilha (só o dono). React Hook Form com a lista das faixas (como a
 * grade da turma): valida no navegador com os limites do banco e manda a trilha inteira em JSON
 * no campo `levels`. Os botões da sugestão da IBJJF só preenchem os campos; nada é salvo sem
 * "Salvar critérios". O banco confere tudo de novo (save_belt_system).
 */
export function BeltSystemForm({ slug, systemId, track, defaults }: Props) {
  const [state, formAction, isPending] = useActionState<ActionState, FormData>(
    settledAction(saveBeltSystemAction.bind(null, slug, systemId)),
    initialActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const form = useForm<RulesFormValues>({
    resolver: zodResolver(rulesFormSchema(track) as never) as never,
    mode: "onTouched",
    defaultValues: defaults,
  });
  const { register, control, formState, getValues, reset } = form;
  const { fields } = useFieldArray({ control, name: "levels" });
  // A sugestão preenchida e a resposta que estava na tela naquela hora: quando uma gravação nova dá
  // certo, o "Nada foi salvo ainda" sai.
  const [filled, setFilled] = useState<{ system: KidsSuggestion; at: ActionState } | null>(null);
  const unsaved = filled && (state.status !== "success" || filled.at === state) ? filled : null;

  // Salvou: o que está na tela passa a ser o valor salvo (some o aviso de alteração pendente).
  useEffect(() => {
    if (state.status === "success") reset(getValues());
  }, [state, reset, getValues]);

  const err = (name: string): string[] | undefined => {
    const found = get(formState.errors, name) as { message?: unknown } | undefined;
    return typeof found?.message === "string" && found.message !== "" ? [found.message] : undefined;
  };

  function fillSuggestion(system: KidsSuggestion) {
    reset(
      { levels: applyKidsSuggestion(getValues("levels"), system) },
      { keepDefaultValues: true },
    );
    setFilled({ system, at: state });
  }

  const L = GRADUATION_LIMITS;
  const prefix = `rules-${track}`;

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (isPending) return;
        void form.handleSubmit(() => {
          const formData = new FormData();
          formData.set("levels", serializeLevels(getValues("levels")));
          startTransition(() => formAction(formData));
        })(event);
      }}
    >
      {track === "kids" ? (
        <div className="bg-card grid gap-3 rounded-2xl border p-4 sm:p-5">
          <p className="text-sm">
            A IBJJF sugere três sistemas de graus para as faixas infantis. O BeltFlow preenche o
            trimestral e o quadrimestral. O mensal, de 11 graus, não está disponível: cada faixa
            aceita até 10. O botão preenche os campos de todas as faixas (a branca e a cinza e
            branca seguem o item 1.4); confira e salve.
          </p>
          <div className="flex flex-wrap gap-2">
            {KIDS_SUGGESTIONS.map((system) => (
              <Button
                key={system}
                type="button"
                variant="outline"
                className="h-auto min-h-11 max-w-full shrink px-4 py-2 text-left whitespace-normal"
                onClick={() => fillSuggestion(system)}
              >
                <Wand2 aria-hidden />
                Usar a sugestão da IBJJF: {KIDS_SUGGESTION_LABELS[system]}
              </Button>
            ))}
          </div>
          <p role="status" className="text-sm font-medium empty:hidden">
            {unsaved
              ? `Sugestão ${KIDS_SUGGESTION_LABELS[unsaved.system]} preenchida. Nada foi salvo ainda: confira as faixas e salve.`
              : null}
          </p>
        </div>
      ) : null}

      {/*
        Sem campo oculto `levels` de propósito (como a grade da turma): um envio antes de a
        página carregar não grava nada; com a página carregada, o onSubmit monta o JSON.
      */}
      <ol className="grid gap-4 lg:grid-cols-2">
        {fields.map((field, index) => {
          // Ids pela posição: o field.id do React Hook Form muda entre o servidor e a hidratação.
          const id = `${prefix}-${index}`;
          const rule = officialRule(track, field.belt);
          const limit = degreeLimit(track, field.belt);
          const registrationOnly = isRegistrationOnly(track, field.belt);
          const first = field.position === 1;
          return (
            <li key={field.id} className="min-w-0">
              <fieldset className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-4 rounded-(--radius-card) p-5 ring-1 sm:p-6">
                <legend className="sr-only">Faixa {index + 1}</legend>
                <h3 className="text-base font-bold">
                  <BeltInfo belt={field.belt} />
                </h3>

                {rule ? <OfficialRuleList rule={rule} /> : null}
                {track === "kids" ? <KidsSuggestionNote belt={field.belt} /> : null}

                <div className="grid gap-3">
                  <p className="text-sm font-semibold">Critério da academia</p>
                  {first ? (
                    // Fora do React Hook Form de propósito: campo desabilitado registrado vira
                    // `undefined`. O valor salvo da primeira faixa é sempre "em uso".
                    <CheckboxRow
                      id={`${id}-active`}
                      label="Faixa em uso"
                      disabled
                      checked
                      readOnly
                      hint="A primeira faixa fica sempre em uso."
                    />
                  ) : (
                    <CheckboxRow
                      id={`${id}-active`}
                      label="Faixa em uso"
                      hint={`Fora de uso, ${inactiveBeltText(track)}.`}
                      error={err(`levels.${index}.active`)?.[0]}
                      defaultChecked={field.active}
                      {...register(`levels.${index}.active`)}
                    />
                  )}

                  {registrationOnly ? (
                    <p className="text-muted-foreground text-sm">
                      Da preta em diante, o BeltFlow só registra a graduação: tempo na faixa e idade
                      aparecem como informação.
                    </p>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2">
                    {limit > 0 ? (
                      <Field
                        id={`${id}-maxDegrees`}
                        label="Graus nesta faixa"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={2}
                        hint={`De 0 a ${limit}.`}
                        defaultValue={field.maxDegrees}
                        errors={err(`levels.${index}.maxDegrees`)}
                        {...register(`levels.${index}.maxDegrees`)}
                      />
                    ) : null}
                    {!registrationOnly ? (
                      <>
                        <Field
                          id={`${id}-minMonthsInBelt`}
                          label="Tempo nesta faixa antes da próxima (meses)"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={3}
                          hint="Vazio: sem critério de tempo."
                          defaultValue={field.minMonthsInBelt}
                          errors={err(`levels.${index}.minMonthsInBelt`)}
                          {...register(`levels.${index}.minMonthsInBelt`)}
                        />
                        <Field
                          id={`${id}-degreeMinMonths`}
                          label="Tempo entre graus (meses)"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={3}
                          defaultValue={field.degreeMinMonths}
                          errors={err(`levels.${index}.degreeMinMonths`)}
                          {...register(`levels.${index}.degreeMinMonths`)}
                        />
                        <Field
                          id={`${id}-beltMinClasses`}
                          label="Aulas nesta faixa"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={4}
                          hint="Vazio: sem critério de aulas."
                          defaultValue={field.beltMinClasses}
                          errors={err(`levels.${index}.beltMinClasses`)}
                          {...register(`levels.${index}.beltMinClasses`)}
                        />
                        <Field
                          id={`${id}-degreeMinClasses`}
                          label="Aulas entre graus"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={4}
                          defaultValue={field.degreeMinClasses}
                          errors={err(`levels.${index}.degreeMinClasses`)}
                          {...register(`levels.${index}.degreeMinClasses`)}
                        />
                      </>
                    ) : null}
                  </div>

                  {!registrationOnly ? (
                    <CheckboxRow
                      id={`${id}-requireAllDegrees`}
                      label="Exige todos os graus"
                      hint="A próxima faixa só depois do último grau desta."
                      defaultChecked={field.requireAllDegrees}
                      {...register(`levels.${index}.requireAllDegrees`)}
                    />
                  ) : null}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-3">
        {formState.isDirty && state.status !== "error" ? (
          <p className="text-muted-foreground text-sm">Há alterações ainda não salvas.</p>
        ) : null}
        <FormMessage state={state} />
        <div className="flex flex-wrap gap-3">
          <SubmitButton pendingLabel="Salvando…" disabled={isPending}>
            {isPending ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden />
                Salvando…
              </>
            ) : (
              "Salvar critérios"
            )}
          </SubmitButton>
        </div>
        <p className="text-muted-foreground text-xs">
          Salva a trilha inteira. Valores aceitos: meses de 0 a {L.monthsMax}, aulas de 0 a{" "}
          {L.classesMax}.
        </p>
      </div>
    </form>
  );
}
