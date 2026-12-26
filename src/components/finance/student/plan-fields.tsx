"use client";

import { type ReactNode, useState } from "react";

import { Field } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { ChoicePills } from "@/components/leads/choice-pills";
import { DISCOUNT_KIND_LABELS, type DiscountKind } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { DISCOUNT_KINDS, FINANCE_LIMITS as L } from "@/lib/validations/finance";

import {
  firstChargeText,
  type FirstMonthChoice,
  firstMonthDates,
  type PlanOption,
  previewAmountCents,
  type SubscriptionDefaults,
} from "./view";

/** O que a pessoa preenche do plano. As observações são só da ficha. */
export type PlanValues = Omit<SubscriptionDefaults, "notes">;

/** De quando se cobra uma ligação nova: hoje, no fuso da academia, e o fim do plano de antes, se houve um. */
type FirstMonth = {
  today: string;
  lastEndedOn: string | null;
  /** Refazendo uma ligação anulada: fica a data de lá, e a tela só diz o que ela quer dizer. */
  dateOnly?: boolean;
};

/**
 * "Primeira mensalidade": este mês, mês que vem ou outra data, cada uma com o que ela quer dizer. Só muda `startsOn`, e é
 * ele que vai no envio.
 */
function FirstMonthField({
  firstMonth: { today, lastEndedOn, dateOnly = false },
  values,
  onChange,
  errors,
  defaultDueDay,
  amountCents,
  dateField,
}: {
  firstMonth: FirstMonth;
  values: PlanValues;
  onChange: (changes: Partial<PlanValues>) => void;
  errors?: string[];
  defaultDueDay: number;
  amountCents: number | null;
  dateField: ReactNode;
}) {
  const [asked, setAsked] = useState(false);
  const dates = firstMonthDates(today, lastEndedOn);
  const choice: FirstMonthChoice = asked
    ? "other"
    : values.startsOn === dates.next
      ? "next"
      : values.startsOn === dates.this
        ? "this"
        : "other";
  const meaning = (startsOn: string) =>
    firstChargeText({
      startsOn,
      today,
      dueDay: values.dueDay,
      defaultDueDay,
      amountCents,
      lastEndedOn,
    });
  const dated = (
    <>
      {dateField}
      <p className="-mt-2 text-sm" aria-live="polite">
        {meaning(values.startsOn)}
      </p>
    </>
  );
  // Sem escolha também quando o plano de antes ainda vale no mês que vem.
  if (dateOnly || !dates.next) return dated;
  return (
    <>
      <ChoicePills<FirstMonthChoice>
        name="firstMonth"
        legend="Primeira mensalidade"
        options={[
          ...(dates.this
            ? [{ value: "this" as const, label: "Este mês", hint: meaning(dates.this) }]
            : []),
          { value: "next", label: "Mês que vem", hint: meaning(dates.next) },
          { value: "other", label: "Outra data", hint: "Você escolhe o dia em que começa." },
        ]}
        value={choice}
        onValueChange={(next) => {
          setAsked(next === "other");
          const date = next === "other" ? null : dates[next];
          if (date) onChange({ startsOn: date });
        }}
        errors={choice === "other" ? undefined : errors}
      />
      {choice === "other" ? dated : <input type="hidden" name="startsOn" value={values.startsOn} />}
    </>
  );
}

/**
 * Os campos do plano do aluno: "Ligar a um plano" e "Trocar de plano", na ficha, e o bloco Plano do aluno novo.
 * Quem chama guarda os valores: fechado e aberto de novo, o bloco volta com o que foi digitado.
 *
 * `firstMonth`: a ligação é nova, e a tela pergunta de quando se cobra. Sem ele (trocar de plano), só o dia de início.
 *
 * `optionalLabel`: o plano pode ficar para depois. A lista começa nesta opção, e o resto só abre com um plano.
 */
export function PlanFields({
  plans,
  values,
  onChange,
  errors,
  defaultDueDay,
  startsHint,
  firstMonth,
  optionalLabel,
}: {
  plans: readonly PlanOption[];
  values: PlanValues;
  onChange: (changes: Partial<PlanValues>) => void;
  errors?: Record<string, string[] | undefined>;
  defaultDueDay: number;
  /** O que a data tem de respeitar, embaixo da dica de sempre (só na ficha: o aluno novo não tem plano anterior). */
  startsHint?: ReactNode;
  firstMonth?: FirstMonth;
  optionalLabel?: string;
}) {
  const plan = plans.find((p) => p.id === values.planId);
  const kind = values.discountKind;
  const preview = previewAmountCents(plan, kind, values.discountPercent, values.discountAmount);
  const open = optionalLabel === undefined || plan !== undefined;

  const dateField = (
    <Field
      id="field-sub-starts"
      name="startsOn"
      type="date"
      label="Começa em"
      required
      value={values.startsOn}
      onChange={(e) => onChange({ startsOn: e.target.value })}
      errors={errors?.startsOn}
      hint={
        <>
          <span className="block">
            Começando no meio do mês, a mensalidade daquele mês vem cheia. Gerada naquele mesmo mês,
            com o vencimento já passado, ela vence em 7 dias.
          </span>
          {startsHint}
        </>
      }
    />
  );

  return (
    <>
      <SelectField
        id="field-sub-plan"
        name="planId"
        label="Plano"
        value={values.planId}
        onChange={(e) => onChange({ planId: e.target.value })}
        errors={errors?.planId}
        className="[&_select]:h-11"
      >
        <option value="">{optionalLabel ?? "Escolha o plano"}</option>
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({formatBRL(p.amountCents)})
          </option>
        ))}
      </SelectField>

      {open ? (
        <>
          {firstMonth ? (
            <FirstMonthField
              firstMonth={firstMonth}
              values={values}
              onChange={onChange}
              errors={errors?.startsOn}
              defaultDueDay={defaultDueDay}
              amountCents={preview}
              dateField={dateField}
            />
          ) : (
            dateField
          )}

          <SelectField
            id="field-sub-discount"
            name="discountKind"
            label="Desconto"
            value={kind}
            onChange={(e) => onChange({ discountKind: e.target.value as DiscountKind })}
            errors={errors?.discountKind}
            className="[&_select]:h-11"
          >
            {DISCOUNT_KINDS.map((k) => (
              <option key={k} value={k}>
                {DISCOUNT_KIND_LABELS[k]}
              </option>
            ))}
          </SelectField>
          {kind === "percent" ? (
            <Field
              id="field-sub-percent"
              name="discountPercent"
              label="Percentual de desconto"
              inputMode="numeric"
              autoComplete="off"
              value={values.discountPercent}
              onChange={(e) => onChange({ discountPercent: e.target.value })}
              hint={`De ${L.percentMin} a ${L.percentMax}%. Arredonda para o centavo mais próximo.`}
              errors={errors?.discountPercent}
            />
          ) : null}
          {kind === "fixed" ? (
            <Field
              id="field-sub-amount"
              name="discountAmount"
              label="Desconto em reais"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={values.discountAmount}
              onChange={(e) => onChange({ discountAmount: e.target.value })}
              hint="Ex.: 30,00. Maior que o plano, a mensalidade fica zerada e não é gerada."
              errors={errors?.discountAmount}
            />
          ) : null}
          {kind === "scholarship" ? (
            <p className="text-muted-foreground -mt-2 text-xs">
              Bolsa integral: este plano não gera mensalidade.
            </p>
          ) : null}

          <p className="text-sm" aria-live="polite">
            {preview === null ? (
              <span className="text-muted-foreground">
                Escolha o plano e o desconto para ver o valor previsto.
              </span>
            ) : (
              <>
                Valor previsto da mensalidade:{" "}
                <strong className="whitespace-nowrap tabular-nums">{formatBRL(preview)}</strong>
              </>
            )}
          </p>

          <Field
            id="field-sub-due"
            name="dueDay"
            label="Dia de vencimento (opcional)"
            inputMode="numeric"
            autoComplete="off"
            value={values.dueDay}
            onChange={(e) => onChange({ dueDay: e.target.value })}
            hint={`Em branco, vale o padrão da academia (dia ${defaultDueDay}). De ${L.dueDayMin} a ${L.dueDayMax}; dia 31 em mês mais curto vence no último dia.`}
            errors={errors?.dueDay}
          />
        </>
      ) : null}
    </>
  );
}
