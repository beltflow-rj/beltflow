import { translateDbError } from "@/lib/errors";
import { formatCompetence, type GenerationTotal } from "@/lib/finance/domain";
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
/** Campo escondido de "Gerar de novo", um por cancelada que a tela mostra (p_cancelled_invoice_ids). */
export const CANCELLED_INVOICE_FIELD = "cancelledInvoice";
/** Campo escondido da geração: quantas mensalidades, quanto e os vencimentos que a tela mostrou. */
export const SHOWN_TOTAL_FIELD = "shownTotal";
/** O valor dele. A ação só compara com o de agora. */
export const shownTotal = ({ count, cents, dueDates }: GenerationTotal) =>
  [`${count}/${cents}`, ...dueDates.map((d) => `${d.count}/${d.dueOn}`)].join(" ");
/** Campo escondido da edição do plano: a última mudança que a tela mostra (updatedAt). */
export const PLAN_VERSION_FIELD = "updatedAt";
export const PAYMENT_FIELDS = ["amount", "paidOn", "method", "reference"] as const;
export const REASON_FIELDS = ["reason"] as const;

/** Resposta de "Cancelar mensalidade": de quem parou e continua com plano aberto, para oferecer a ficha. */
export type CancelResult = { stopStudentId: string };

/**
 * Resposta de "Registrar pagamento", aqui e na fatura da BeltFlow. `requestRefused`: o banco recusou
 * o id do envio (payment_request_mismatch).
 */
export type PaymentResult = { paymentId: string } | { requestRefused: true };

/** O reenvio de um pagamento que já estava gravado: nada novo entrou. */
export const PAYMENT_ALREADY_RECORDED =
  "Este pagamento já estava registrado. Nada foi gravado em dobro.";

/**
 * O id do envio já cumpriu o papel dele: o pagamento foi gravado, ou o banco recusou o id. Em
 * qualquer outro caso (sem resposta, erro do servidor, campo errado) um envio anterior pode ter
 * gravado, e trocar o id gravaria em dobro.
 */
export function requestSpent(state: ActionState<unknown>): boolean {
  if (state.status === "success") return true;
  const data = state.data;
  return typeof data === "object" && data !== null && "requestRefused" in data;
}

/** Mensagens do financeiro que pedem um texto diferente do mapa geral (src/lib/errors.ts). */
export const FINANCE_MESSAGES = {
  /** student_not_eligible no mapa geral fala de turma e chamada. */
  studentNotEligible:
    "Este aluno não pode receber um plano agora (arquivado, inativo ou cancelado).",
  endBeforeStart: "O último dia não pode ser antes do início do plano.",
  /** subscription_ended ao corrigir o último dia: o dia novo não é antes do que está marcado. */
  lastDayNotEarlier:
    "Escolha um dia antes do último dia marcado. Para o aluno ficar mais tempo no plano, ligue de novo a partir do dia seguinte.",
  paidOnFuture: "A data do pagamento não pode estar no futuro.",
  competenceTooLate: translateDbError({ message: "invalid_competence" }),
  /** "Gerar de novo" com a lista velha. A ação revalida a tela, então os nomes já são os de agora. */
  cancelledChanged:
    "As mensalidades canceladas deste mês mudaram depois que você abriu a tela, e nada foi gerado. A lista já está atualizada: confira os nomes antes de gerar de novo.",
  /**
   * Alguém ligou ou mudou um plano, ou o vencimento padrão, com a pergunta aberta. A ação revalida a tela, e
   * a pergunta se refaz.
   */
  totalChanged:
    "As mensalidades deste mês mudaram depois que você abriu a tela, e nada foi gerado. O total e os vencimentos já estão atualizados: confira antes de confirmar.",
  planNameTakenOnRestore:
    "Já existe um plano ativo com esse nome. Renomeie um deles antes de desarquivar este.",
  /** O mapa geral só fala da data; quem ligou o plano errado, ou errou o último dia, tem outra saída. */
  subscriptionOverlap:
    "O aluno já tem um plano nessa data. Se o plano novo vale desde o começo desse, não mude a data: anule a ligação errada e ligue de novo. Com uma data mais à frente, os meses até ela ficam no plano de antes. Se só o último dia dele está errado, corrija-o em Planos anteriores.",
  /** subscription_has_invoices no mapa geral também fala de encerrar. */
  switchHasInvoices:
    "O plano atual já tem mensalidade gerada depois dessa data. Para o plano novo valer nesse mês, cancele antes a mensalidade dele. Se esse mês fica no plano atual, escolha o mês seguinte.",
  /** reason_required no mapa geral fala de cancelamento. */
  voidReasonRequired: "Informe o motivo da anulação (de 3 a 300 caracteres).",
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
/** Ao corrigir o último dia, "já encerrado" quer dizer que o dia novo não é antes do marcado. */
export const LAST_DAY_ERROR_FIELDS = {
  ...END_SUBSCRIPTION_ERROR_FIELDS,
  subscription_ended: "endsOn",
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
export const VOID_ERROR_FIELDS = { reason_required: "reason" } as const;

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
  if (created === 0) return `Nenhuma mensalidade nova: não havia nada a gerar em ${month}.`;
  if (created === 1) return `1 mensalidade gerada para ${month}.`;
  return `${created} mensalidades geradas para ${month}.`;
}
