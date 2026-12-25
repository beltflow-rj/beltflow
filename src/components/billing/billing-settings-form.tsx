"use client";

import { useActionState } from "react";

import { Field, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import {
  DEFAULT_TRIAL_DAYS_MAX,
  DEFAULT_TRIAL_DAYS_MIN,
  GRACE_DAYS_MAX,
  GRACE_DAYS_MIN,
  PAYMENT_INSTRUCTIONS_MAX,
  SUPPORT_CONTACT_MAX,
} from "@/lib/billing/domain";
import { SETTINGS_FIELDS } from "@/features/billing/schemas";
import { type ActionState, formKey, initialActionState, settledAction } from "@/lib/forms";

import type { FormAction } from "./types";

/**
 * Instruções de pagamento, contato de suporte e os dias padrão (save_platform_settings). O texto
 * das instruções aparece para o dono em Configurações, Assinatura. Nenhuma chave vem preenchida:
 * o fundador escreve quando a conta da BeltFlow existir.
 */
export function BillingSettingsForm({
  action,
  defaults,
}: {
  action: FormAction;
  defaults: {
    paymentInstructions: string;
    supportContact: string;
    defaultTrialDays: number;
    defaultGraceDays: number;
  };
}) {
  const [state, formAction, pending] = useActionState<ActionState<unknown>, FormData>(
    settledAction(
      action as (prev: ActionState<unknown>, formData: FormData) => Promise<ActionState<unknown>>,
      SETTINGS_FIELDS,
    ),
    initialActionState,
  );
  const value = (key: string, fallback: string) =>
    state.status === "error" ? (state.values?.[key] ?? fallback) : fallback;
  const err = (key: string) => state.fieldErrors?.[key];
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />
      <FormFields locked={pending} legend="Configurações da cobrança" className="gap-5">
        <TextareaField
          name="paymentInstructions"
          id="settings-paymentInstructions"
          label="Instruções de pagamento"
          hint={`O dono vê este texto em "Como pagar". Ex.: a chave Pix e o nome do recebedor. Até ${PAYMENT_INSTRUCTIONS_MAX} caracteres. Vazio: aparece "Fale com a equipe BeltFlow".`}
          maxLength={PAYMENT_INSTRUCTIONS_MAX}
          rows={6}
          defaultValue={value("paymentInstructions", defaults.paymentInstructions)}
          errors={err("paymentInstructions")}
        />
        <Field
          name="supportContact"
          id="settings-supportContact"
          label="Contato de suporte"
          hint="E-mail ou WhatsApp da equipe BeltFlow, para o dono falar com vocês."
          maxLength={SUPPORT_CONTACT_MAX}
          autoComplete="off"
          defaultValue={value("supportContact", defaults.supportContact)}
          errors={err("supportContact")}
        />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field
            name="defaultTrialDays"
            id="settings-defaultTrialDays"
            label="Dias de teste das academias novas"
            type="number"
            inputMode="numeric"
            min={DEFAULT_TRIAL_DAYS_MIN}
            max={DEFAULT_TRIAL_DAYS_MAX}
            required
            defaultValue={value("defaultTrialDays", String(defaults.defaultTrialDays))}
            errors={err("defaultTrialDays")}
          />
          <Field
            name="defaultGraceDays"
            id="settings-defaultGraceDays"
            label="Carência padrão (dias)"
            type="number"
            inputMode="numeric"
            min={GRACE_DAYS_MIN}
            max={GRACE_DAYS_MAX}
            hint="Dias depois do vencimento antes de virar “Atrasada”."
            required
            defaultValue={value("defaultGraceDays", String(defaults.defaultGraceDays))}
            errors={err("defaultGraceDays")}
          />
        </div>
      </FormFields>
      <div>
        <SubmitButton variant="action" pendingLabel="Salvando…" sending={pending}>
          Salvar configurações
        </SubmitButton>
      </div>
    </form>
  );
}
