"use client";

import { useActionState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { Field, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { FINANCE_SETTINGS_FIELDS } from "@/lib/finance/form-data";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { FINANCE_LIMITS } from "@/lib/validations/finance";

import { DUE_DAY_HINT } from "./plan-view";

type Props = {
  /** updateFinanceSettingsAction com o slug no bind. */
  action: (userId: string, prev: ActionState, formData: FormData) => Promise<ActionState>;
  defaultDueDay: number;
};

/** Vencimento padrão da academia (D-S5-4). Só é renderizado para dono e financeiro. */
export function DueDayForm({ action, defaultDueDay }: Props) {
  const userId = useOpenedBy();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(action.bind(null, userId), FINANCE_SETTINGS_FIELDS),
    initialActionState,
  );
  // Depois de um erro, o campo volta com o que foi digitado; depois do sucesso, com o valor salvo
  // (a página recarrega com ele).
  const value = state.values?.defaultDueDay ?? String(defaultDueDay);

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />
      <FormFields locked={pending} legend="Vencimento padrão">
        <Field
          name="defaultDueDay"
          label="Dia de vencimento padrão"
          type="number"
          inputMode="numeric"
          min={FINANCE_LIMITS.dueDayMin}
          max={FINANCE_LIMITS.dueDayMax}
          step={1}
          required
          hint={DUE_DAY_HINT}
          defaultValue={value}
          errors={state.fieldErrors?.defaultDueDay}
        />
      </FormFields>
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel="Salvando…" sending={pending}>
          Salvar vencimento
        </SubmitButton>
      </div>
    </form>
  );
}
