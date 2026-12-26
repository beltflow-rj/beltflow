import { z } from "zod";

import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { BATCH_MAX, BATCH_MESSAGES, SHOWN_MAX } from "@/lib/finance/batch-payments";
import { FINANCE_MESSAGES } from "@/lib/finance/form-data";
import { formatBRL, parseBRLToCents } from "@/lib/finance/money";

// Schemas do financeiro (Sprint 05), para o cliente e para as Server Actions. Cada regra que o
// banco confere (CHECK ou RPC de supabase/migrations/20261223000100_finance.sql) aparece aqui com
// mensagem própria. Dinheiro chega como texto em reais ("180,00") e sai em centavos inteiros.

/** Limites dos CHECKs e das RPCs. A tela usa os mesmos números em min, max e maxLength. */
export const FINANCE_LIMITS = {
  amountMinCents: 1,
  amountMaxCents: 10_000_000,
  planNameMin: 2,
  planNameMax: 80,
  descriptionMax: 300,
  notesMax: 300,
  percentMin: 1,
  percentMax: 99,
  dueDayMin: 1,
  dueDayMax: 31,
  referenceMax: 120,
  cancelReasonMin: 3,
  cancelReasonMax: 300,
  reversalReasonMin: 10,
  reversalReasonMax: 300,
  voidReasonMin: 3,
  voidReasonMax: 300,
} as const;

const L = FINANCE_LIMITS;
const dbMessage = (key: string) => translateDbError({ message: key });

export const DISCOUNT_KINDS = ["none", "percent", "fixed", "scholarship"] as const;
export const PAYMENT_METHODS = ["pix", "cash", "card", "transfer", "other"] as const;
export const INVOICE_STATUSES = ["open", "partial", "paid", "cancelled"] as const;

/**
 * O que há de errado num valor em reais digitado, ou null se ele serve (de 1 centavo a
 * R$ 100.000,00). `message` é a do campo vazio, zerado ou negativo. Ponto não vale como decimal:
 * "1.234" é milhar.
 */
export function amountProblem(
  text: string,
  message: string = dbMessage("invalid_amount"),
): string | null {
  const cents = parseBRLToCents(text);
  if (cents === null) {
    return /^\s*(-|$)/.test(text)
      ? message
      : "Escreva o valor só com números e vírgula nos centavos, com até 2 casas. Ex.: 180,50.";
  }
  if (cents < L.amountMinCents) return message;
  if (cents > L.amountMaxCents) return `O valor máximo é ${formatBRL(L.amountMaxCents)}.`;
  return null;
}

/** Valor em reais digitado → centavos. */
const money = (message: string) =>
  z.string({ error: message }).transform((v, ctx) => {
    const problem = amountProblem(v, message);
    if (problem) {
      ctx.addIssue({ code: "custom", message: problem });
      return z.NEVER;
    }
    return parseBRLToCents(v) as number;
  });

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .optional()
    .transform((v) => (v ? v : null));

const calendarDate = (message: string) =>
  z
    .string({ error: message })
    .trim()
    .refine((v) => isCalendarDate(v), { error: message });

const dueDay = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = /^\d{1,2}$/.test(v) ? Number(v) : Number.NaN;
    if (!Number.isInteger(n) || n < L.dueDayMin || n > L.dueDayMax) {
      ctx.addIssue({ code: "custom", message: dbMessage("invalid_due_day") });
      return z.NEVER;
    }
    return n;
  });

/** Plano (save_membership_plan). */
export const planSchema = z.object({
  name: z
    .string({ error: "Informe o nome do plano." })
    .trim()
    .min(L.planNameMin, { error: "Nome muito curto." })
    .max(L.planNameMax, { error: "Nome muito longo." }),
  amount: money(dbMessage("invalid_amount")),
  description: optionalText(
    L.descriptionMax,
    `A descrição pode ter até ${L.descriptionMax} caracteres.`,
  ),
});
export type PlanInput = z.output<typeof planSchema>;

/** Plano do aluno (subscribe_student). O valor do desconto depende do tipo. */
export const subscriptionSchema = z
  .object({
    planId: z.uuid({ error: "Escolha o plano." }),
    startsOn: calendarDate("Informe a data de início."),
    discountKind: z.enum(DISCOUNT_KINDS, { error: dbMessage("invalid_discount") }),
    discountPercent: z.string().trim().optional(),
    discountAmount: z.string().trim().optional(),
    dueDay,
    notes: optionalText(L.notesMax, `As observações podem ter até ${L.notesMax} caracteres.`),
  })
  .transform((v, ctx) => {
    let discountValue: number | null = null;
    if (v.discountKind === "percent") {
      const n = /^\d{1,2}$/.test(v.discountPercent ?? "") ? Number(v.discountPercent) : Number.NaN;
      if (!Number.isInteger(n) || n < L.percentMin || n > L.percentMax) {
        ctx.addIssue({
          code: "custom",
          path: ["discountPercent"],
          message: dbMessage("invalid_discount"),
        });
        return z.NEVER;
      }
      discountValue = n;
    } else if (v.discountKind === "fixed") {
      const text = v.discountAmount ?? "";
      const problem = amountProblem(text, dbMessage("invalid_discount"));
      if (problem) {
        ctx.addIssue({ code: "custom", path: ["discountAmount"], message: problem });
        return z.NEVER;
      }
      discountValue = parseBRLToCents(text);
    }
    return {
      planId: v.planId,
      startsOn: v.startsOn,
      discountKind: v.discountKind,
      discountValue,
      dueDay: v.dueDay,
      notes: v.notes,
    };
  });
export type SubscriptionInput = z.output<typeof subscriptionSchema>;

/** Competência "AAAA-MM" → primeiro dia do mês ("AAAA-MM-01"). */
export const competenceSchema = z
  .string({ error: dbMessage("invalid_competence") })
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: dbMessage("invalid_competence") })
  .transform((v) => `${v}-01`);

/** Registrar pagamento (record_payment). */
export const paymentSchema = z.object({
  amount: money(dbMessage("invalid_amount")),
  paidOn: calendarDate(dbMessage("invalid_payment_date")),
  method: z.enum(PAYMENT_METHODS, { error: dbMessage("invalid_payment_method") }),
  reference: optionalText(L.referenceMax, dbMessage("invalid_payment_reference")),
});
export type PaymentInput = z.output<typeof paymentSchema>;

// Em minúsculas, como o banco devolve: senão o mesmo registro passaria por dois.
const rowId = z.uuid().transform((id) => id.toLowerCase());

/**
 * Vários pagamentos de uma vez (record_payment, uma por uma): um dia e uma forma para todas. O valor já vem em
 * centavos, porque é o que a tela mostrou, e não o que alguém digitou.
 */
export const batchPaymentSchema = z.object({
  paidOn: calendarDate(BATCH_MESSAGES.dateRequired),
  method: z.enum(PAYMENT_METHODS, { error: dbMessage("invalid_payment_method") }),
  requestId: z.uuid(),
  items: z
    .array(
      z.object({
        invoiceId: rowId,
        amountCents: z.int().min(L.amountMinCents).max(L.amountMaxCents),
        stale: z.boolean().optional(),
      }),
    )
    .min(1, { error: BATCH_MESSAGES.noneMarked })
    .max(BATCH_MAX, { error: BATCH_MESSAGES.tooMany })
    .refine((items) => new Set(items.map((i) => i.invoiceId)).size === items.length, {
      error: BATCH_MESSAGES.repeated,
    }),
  shown: z.array(rowId).max(SHOWN_MAX),
});

/** O envio sem resposta que a aba guardou (resumePaymentBatchAction). */
export const lostBatchSchema = z.object({
  requestId: z.uuid(),
  items: z
    .array(z.object({ invoiceId: rowId, version: z.string().max(40) }))
    .min(1)
    .max(BATCH_MAX),
});

/** Cancelar mensalidade (cancel_invoice). */
export const cancelInvoiceSchema = z.object({
  reason: z
    .string({ error: dbMessage("reason_required") })
    .trim()
    .min(L.cancelReasonMin, { error: "Informe o motivo (de 3 a 300 caracteres)." })
    .max(L.cancelReasonMax, { error: "Informe o motivo (de 3 a 300 caracteres)." }),
});

/** Anular a ligação do aluno com um plano (void_subscription). */
export const voidSubscriptionSchema = z.object({
  reason: z
    .string({ error: FINANCE_MESSAGES.voidReasonRequired })
    .trim()
    .min(L.voidReasonMin, { error: FINANCE_MESSAGES.voidReasonRequired })
    .max(L.voidReasonMax, { error: FINANCE_MESSAGES.voidReasonRequired }),
});

/** Estornar pagamento (reverse_payment). */
export const reversePaymentSchema = z.object({
  reason: z
    .string({ error: dbMessage("reversal_reason_required") })
    .trim()
    .min(L.reversalReasonMin, { error: dbMessage("reversal_reason_required") })
    .max(L.reversalReasonMax, { error: dbMessage("reversal_reason_required") }),
});

/** Vencimento padrão (update_finance_settings). */
export const financeSettingsSchema = z.object({
  defaultDueDay: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = /^\d{1,2}$/.test(v) ? Number(v) : Number.NaN;
      if (!Number.isInteger(n) || n < L.dueDayMin || n > L.dueDayMax) {
        ctx.addIssue({ code: "custom", message: dbMessage("invalid_due_day") });
        return z.NEVER;
      }
      return n;
    }),
});
