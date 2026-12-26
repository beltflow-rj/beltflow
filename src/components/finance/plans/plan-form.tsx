"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { Field, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { PLAN_FIELDS, PLAN_VERSION_FIELD } from "@/lib/finance/form-data";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { FINANCE_LIMITS } from "@/lib/validations/finance";

import {
  AMOUNT_CHANGE_HINT,
  AMOUNT_HINT,
  normalizeAmountInput,
  type PlanFormValues,
} from "./plan-view";

type Props = {
  mode: "create" | "edit";
  /** saveMembershipPlanAction com (slug, planId) no bind: planId null cria. */
  action: (
    userId: string,
    prev: ActionState<{ planId: string }>,
    formData: FormData,
  ) => Promise<ActionState<{ planId: string }>>;
  defaults: PlanFormValues;
  /** Edição: a última mudança do plano que esta tela mostra. A ação recusa se ele já mudou. */
  updatedAt?: string;
  /** Lista de planos: destino depois de salvar e do "Cancelar". */
  listHref: string;
};

/**
 * Cadastro e edição de plano. O valor é digitado em reais ("180", "180,50", "1.234,56") e a ação
 * converte para centavos; ao sair do campo, o texto ganha o formato "1.234,56". Os erros do Zod e
 * do banco (nome repetido, valor inválido) aparecem no campo. Depois de um erro, os campos voltam
 * com o que foi digitado (`values` da ação). Salvo, volta para a lista, que já mostra o plano.
 */
export function PlanForm({ mode, action, defaults, updatedAt, listHref }: Props) {
  const userId = useOpenedBy();
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState<{ planId: string }>, FormData>(
    async (prev, formData) => {
      const result = await settledAction(action.bind(null, userId), PLAN_FIELDS)(prev, formData);
      // Depois da espera: a resposta que chega tarde não leva a pessoa de onde ela já está.
      if (result.status === "success") router.push(listHref);
      return result;
    },
    initialActionState,
  );

  // Os campos guardam o que a tela abriu mostrando; a data da leitura fica com eles.
  const [shownVersion] = useState(updatedAt);

  // O React limpa o formulário depois de cada envio: os campos voltam com os valores enviados.
  const value = (key: keyof PlanFormValues): string => state.values?.[key] ?? defaults[key];
  const L = FINANCE_LIMITS;

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />
      {shownVersion ? (
        <input type="hidden" readOnly name={PLAN_VERSION_FIELD} value={shownVersion} />
      ) : null}

      <FormFields locked={pending} legend="Dados do plano" className="gap-5">
        <Field
          name="name"
          label="Nome do plano"
          autoComplete="off"
          required
          minLength={L.planNameMin}
          maxLength={L.planNameMax}
          hint={`De ${L.planNameMin} a ${L.planNameMax} caracteres. Exemplo: Mensal adulto.`}
          defaultValue={value("name")}
          errors={state.fieldErrors?.name}
        />

        <Field
          name="amount"
          label="Valor mensal (R$)"
          inputMode="decimal"
          autoComplete="off"
          required
          placeholder="180,00"
          hint={mode === "edit" ? `${AMOUNT_HINT} ${AMOUNT_CHANGE_HINT}` : AMOUNT_HINT}
          defaultValue={value("amount")}
          errors={state.fieldErrors?.amount}
          onBlur={(e) => {
            e.currentTarget.value = normalizeAmountInput(e.currentTarget.value);
          }}
        />

        <TextareaField
          name="description"
          label="Descrição (opcional)"
          rows={3}
          maxLength={L.descriptionMax}
          hint={`Até ${L.descriptionMax} caracteres. Exemplo: 3 treinos por semana, kimono não incluso.`}
          defaultValue={value("description")}
          errors={state.fieldErrors?.description}
        />
      </FormFields>

      <div className="flex flex-wrap gap-3">
        <SubmitButton variant="action" pendingLabel="Salvando…">
          {mode === "create" ? "Criar plano" : "Salvar plano"}
        </SubmitButton>
        <Button asChild variant="ghost" className="h-11 px-4">
          <Link href={listHref}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
