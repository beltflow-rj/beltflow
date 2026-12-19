import { translateDbError } from "@/lib/errors";
import { formatCompetence } from "@/lib/finance/domain";
import type { ActionState } from "@/lib/forms";

// Campos dos formulários do financeiro e a tradução dos erros do banco em erro de campo, sem
// dependência de servidor (testados em tests/unit/finance-form-data.test.ts). As Server Actions
// (src/features/finance/actions.ts) leem exatamente estes campos do FormData; a tela usa os mesmos
// nomes nos inputs.

export const FINANCE_SETTINGS_FIELDS = ["defaultDueDay"] as const;
export const PLAN_FIELDS = ["name", "amount", "description"] as const;
export const SUBSCRIPTION_FIELDS = [
  "planId",
  "startsOn",
  "discountKind",
  "discountPercent",
  "discountAmount",
  "dueDay",
  "notes",
] as const;
export const END_SUBSCRIPTION_FIELDS = ["endsOn"] as const;
export const GENERATE_FIELDS = ["competence"] as const;
export const PAYMENT_FIELDS = ["amount", "paidOn", "method", "reference"] as const;
export const REASON_FIELDS = ["reason"] as const;

/** Mensagens do financeiro que pedem um texto diferente do mapa geral (src/lib/errors.ts). */
export const FINANCE_MESSAGES = {
  /** student_not_eligible no mapa geral fala de turma e chamada. */
  studentNotEligible:
    "Este aluno não pode receber um plano agora (arquivado, inativo ou cancelado).",
  endBeforeStart: "O último dia não pode ser antes do início do plano.",
  paidOnFuture: "A data do pagamento não pode estar no futuro.",
  competenceTooLate: translateDbError({ message: "invalid_competence" }),
  planNameTakenOnRestore:
    "Já existe um plano ativo com esse nome. Renomeie um deles antes de desarquivar este.",
} as const;

/**
 * Erro do banco que vira erro de campo, para o formulário abrir o lugar certo. `fields` diz, por
 * chave do erro, qual campo destacar; `messages` troca o texto quando o do mapa geral não serve.
 * null quando o erro não é de campo (a ação mostra a mensagem geral).
 */
export function financeFieldError(
  error: { message?: string } | null,
  fields: Readonly<Record<string, string>>,
  values: Record<string, string>,
  messages: Readonly<Record<string, string>> = {},
): ActionState<never> | null {
  const key = error?.message;
  const field = key !== undefined && Object.hasOwn(fields, key) ? fields[key] : undefined;
  if (!key || !field) return null;
  return fieldErrorState(field, messages[key] ?? translateDbError(error), values);
}

/** Estado de erro de um campo só. */
export function fieldErrorState(
  field: string,
  message: string,
  values: Record<string, string>,
): ActionState<never> {
  return {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors: { [field]: [message] },
    values,
  };
}

/** Campo do desconto que recebe o erro invalid_discount, pelo tipo escolhido. */
export function discountField(kind: string | undefined): string {
  if (kind === "percent") return "discountPercent";
  if (kind === "fixed") return "discountAmount";
  return "discountKind";
}

/** Erros de cada RPC que viram erro de campo. */
export const PLAN_ERROR_FIELDS = { plan_name_taken: "name", invalid_amount: "amount" } as const;
export const SETTINGS_ERROR_FIELDS = { invalid_due_day: "defaultDueDay" } as const;
export const END_SUBSCRIPTION_ERROR_FIELDS = {
  invalid_subscription: "endsOn",
  subscription_has_invoices: "endsOn",
} as const;
export const GENERATE_ERROR_FIELDS = { invalid_competence: "competence" } as const;
export const PAYMENT_ERROR_FIELDS = {
  invalid_amount: "amount",
  payment_exceeds_balance: "amount",
  invalid_payment_date: "paidOn",
  invalid_payment_method: "method",
  invalid_payment_reference: "reference",
} as const;
export const CANCEL_ERROR_FIELDS = { reason_required: "reason" } as const;
export const REVERSE_ERROR_FIELDS = { reversal_reason_required: "reason" } as const;

/** Erros de subscribe_student que viram erro de campo (o desconto depende do tipo). */
export function subscriptionErrorFields(discountKind: string | undefined): Record<string, string> {
  return {
    plan_archived: "planId",
    invalid_discount: discountField(discountKind),
    invalid_due_day: "dueDay",
    subscription_overlap: "startsOn",
    subscription_has_invoices: "startsOn",
    invalid_subscription: "startsOn",
  };
}

/** Campo de data vazio vira hoje (fuso da academia): "registrar com a data de hoje". */
export function withDefaultDate(
  values: Record<string, string>,
  field: string,
  today: string,
): Record<string, string> {
  return (values[field] ?? "").trim() === "" ? { ...values, [field]: today } : values;
}

/** Mensagem de sucesso de generate_invoices. */
export function generatedMessage(created: number, competence: string): string {
  const month = formatCompetence(competence);
  if (created === 0) return `Nenhuma mensalidade nova: as de ${month} já estavam geradas.`;
  if (created === 1) return `1 mensalidade gerada para ${month}.`;
  return `${created} mensalidades geradas para ${month}.`;
}
