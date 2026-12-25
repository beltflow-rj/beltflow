"use client";

import type { ReactNode } from "react";

import { Field } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { DISCOUNT_KIND_LABELS, type DiscountKind } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { DISCOUNT_KINDS, FINANCE_LIMITS as L } from "@/lib/validations/finance";

import { type PlanOption, previewAmountCents, type SubscriptionDefaults } from "./view";

/** O que a pessoa preenche do plano. As observações são só da ficha. */
export type PlanValues = Omit<SubscriptionDefaults, "notes">;

/**
 * Os campos do plano do aluno: "Ligar a um plano" e "Trocar de plano", na ficha, e o bloco Plano do aluno novo.
 * Quem chama guarda os valores: fechado e aberto de novo, o bloco volta com o que foi digitado.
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
  optionalLabel,
}: {
  plans: readonly PlanOption[];
  values: PlanValues;
  onChange: (changes: Partial<PlanValues>) => void;
  errors?: Record<string, string[] | undefined>;
  defaultDueDay: number;
  /** O que a data tem de respeitar, embaixo da dica de sempre (só na ficha: o aluno novo não tem plano anterior). */
  startsHint?: ReactNode;
  optionalLabel?: string;
}) {
  const plan = plans.find((p) => p.id === values.planId);
  const kind = values.discountKind;
  const preview = previewAmountCents(plan, kind, values.discountPercent, values.discountAmount);
  const open = optionalLabel === undefined || plan !== undefined;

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
          <Field
            id="field-sub-starts"
            name="startsOn"
            type="date"
            label="Começa em"
            value={values.startsOn}
            onChange={(e) => onChange({ startsOn: e.target.value })}
            errors={errors?.startsOn}
            hint={
              <>
                <span className="block">
                  Começando no meio do mês, a mensalidade daquele mês vem cheia. Gerada naquele
                  mesmo mês, com o vencimento já passado, ela vence em 7 dias.
                </span>
                {startsHint}
              </>
            }
          />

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
