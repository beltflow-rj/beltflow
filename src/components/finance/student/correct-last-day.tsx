"use client";

import { CalendarClock } from "lucide-react";
import { useId, useRef } from "react";

import { Field, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { correctSubscriptionEndAction } from "@/features/finance/actions";
import { END_SUBSCRIPTION_FIELDS } from "@/lib/finance/form-data";

import { InlineResult, useInlineForm } from "./inline-form";
import { useAttemptAction } from "./use-attempt-action";
import { lastDayHint, type LastDayLimits } from "./view";

/**
 * "Corrigir último dia" do último plano encerrado, em "Planos anteriores" (dono e financeiro): a data
 * da troca ou do encerramento saiu errada. Só antecipa, dentro do que o banco aceita (`limits`). Fica
 * montado depois de salvar, para a confirmação continuar na tela.
 */
export function CorrectLastDay({
  slug,
  subscriptionId,
  label,
  endsOn,
  limits,
}: {
  slug: string;
  subscriptionId: string;
  /** "Adulto, de 01/03/2026 a 30/06/2026", para o nome acessível do botão. */
  label: string;
  endsOn: string | null;
  /** null: não é o último plano encerrado, há um plano atual ou não sobra dia para escolher. */
  limits: LastDayLimits | null;
}) {
  const [state, formAction] = useAttemptAction(
    correctSubscriptionEndAction.bind(null, slug, subscriptionId),
    END_SUBSCRIPTION_FIELDS,
  );
  const dateId = `field-last-day-${subscriptionId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, dateId, triggerRef, resultRef);
  const { error, message, dismiss } = useFormError(state, () => document.getElementById(dateId));
  const descriptionId = useId();

  if (!limits && !form.result) return null;

  return (
    <div className="mt-1.5 grid gap-3">
      <InlineResult result={form.result} resultRef={resultRef} />
      {!limits ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          noValidate
          className="grid gap-3 rounded-lg border p-3"
          aria-label={`Corrigir último dia: ${label}`}
        >
          {message}
          <Field
            id={dateId}
            name="endsOn"
            type="date"
            label="Último dia do plano"
            min={limits.earliest}
            max={limits.latest}
            defaultValue={error?.values?.endsOn ?? endsOn ?? ""}
            hint={lastDayHint(limits)}
            errors={error?.fieldErrors?.endsOn}
          />
          <p id={descriptionId} className="text-sm">
            O mês desse dia ainda conta inteiro neste plano. A partir do dia seguinte, o aluno pode
            ser ligado a outro plano, ou a este de novo se for ficar mais tempo.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Salvando…" aria-describedby={descriptionId}>
              Salvar último dia
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => {
                dismiss();
                form.close();
              }}
            >
              Voltar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 w-fit px-4"
          aria-label={`Corrigir último dia: ${label}`}
          onClick={form.open}
        >
          <CalendarClock aria-hidden />
          Corrigir último dia
        </Button>
      )}
    </div>
  );
}
