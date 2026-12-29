import { z } from "zod";

import {
  addPeriods,
  DEFAULT_TRIAL_DAYS_MAX,
  DEFAULT_TRIAL_DAYS_MIN,
  DISCOUNT_PERCENT_MAX,
  DISCOUNT_PERCENT_MIN,
  DUE_DAY_MAX,
  DUE_DAY_MIN,
  GRACE_DAYS_MAX,
  GRACE_DAYS_MIN,
  hasUnsafeBillingChars,
  isPeriod,
  NOTES_MAX,
  parseBRLToCents,
  PAYMENT_INSTRUCTIONS_MAX,
  PAYMENT_REFERENCE_MAX,
  periodOf,
  PILOT_END_TARGETS,
  pilotUntilMax,
  PLAN_FEATURES,
  PLAN_NAME_MAX,
  PLAN_NAME_MIN,
  PLAN_PRICE_MAX_CENTS,
  PLATFORM_PAYMENT_METHODS,
  REASON_MAX,
  REASON_MIN,
  STUDENT_LIMIT_MAX,
  SUPPORT_CONTACT_MAX,
  SUSPENSION_REASONS,
  TRIAL_EXTENSION_MAX,
  TRIAL_EXTENSION_MIN,
} from "@/lib/billing/domain";
import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { formValues } from "@/lib/forms";

// Sprint 09a — validação das ações da cobrança da BeltFlow (contrato, seção 2), fora do arquivo
// "use server" para os testes e para as telas. NENHUM esquema tem academy_id: a academia vem do
// slug da URL, resolvido no servidor (resolvePlatformAcademy). Os ids de fatura e de pagamento vêm
// do bind da página. Dinheiro sempre em centavos inteiros (o campo é texto em reais, "79,90", e
// vira centavos sem ponto flutuante). Nada aqui decide acesso: quem decide são as RPCs
// (platform_admins).
//
// API para a frente TELAS: os nomes dos campos de cada formulário são as listas *_FIELDS abaixo
// (os `name` dos inputs). Os recursos do plano vão em várias caixas com name="features" (um valor
// de PLAN_FEATURES em cada). O período de "Gerar faturas" aceita "AAAA-MM" (input type="month")
// ou "AAAA-MM-01".

export const BILLING_FORBIDDEN = translateDbError({ message: "forbidden" });
export const BILLING_INVALID = "Dados inválidos. Atualize a página e tente de novo.";
export const BILLING_NOT_FOUND = translateDbError({ message: "not_found" });

// ---------------------------------------------------------------------------- campos
export const PLAN_FIELDS = ["name", "price", "studentLimit"] as const;
/** Caixas de marcar repetidas (formData.getAll). */
export const PLAN_FEATURES_FIELD = "features";
/** O que a pessoa mandou, para o formulário voltar igual: a caixa do suporte também, que não é um campo de texto. */
export const planValues = (formData: FormData): Record<string, string> => ({
  ...formValues(formData, [...PLAN_FIELDS]),
  prioritySupport: formData.getAll(PLAN_FEATURES_FIELD).includes("priority_support") ? "on" : "",
});
export const CHANGE_PLAN_FIELDS = ["planId", "reason"] as const;
export const EXTEND_TRIAL_FIELDS = ["days", "reason"] as const;
/** Campo escondido de estender o teste: o fim que a tela mostrava (AAAA-MM-DD). */
export const TRIAL_END_FIELD = "trialEndsOn";
/** Pôr em piloto e mudar a data do piloto: os mesmos campos (`until` vazio: sem data). */
export const PILOT_FIELDS = ["until", "reason"] as const;
export const END_PILOT_FIELDS = ["to", "reason"] as const;
export const DISCOUNT_FIELDS = [
  "discountKind",
  "discountValue",
  "discountUntil",
  "reason",
] as const;
export const TERMS_FIELDS = ["dueDay", "graceDays", "notes", "keepMonth"] as const;
export const GENERATE_INVOICES_FIELDS = ["period"] as const;
export const CANCEL_INVOICE_FIELDS = ["reason"] as const;
export const ADD_CUSTOMIZATION_FIELDS = [] as const;
export const REMOVE_CUSTOMIZATION_FIELDS = ["reason"] as const;
export const PAYMENT_FIELDS = ["amount", "paidOn", "method", "reference"] as const;
/**
 * Campo escondido do pagamento: o id do envio. Fechar e abrir a folha mantém o mesmo até o pagamento
 * ser gravado ou o id ser recusado: o reenvio devolve o pagamento já gravado, em vez de gravar outro.
 */
export const PAYMENT_REQUEST_ID_FIELD = "requestId";
export const VOID_PAYMENT_FIELDS = ["reason"] as const;
export const SUSPEND_FIELDS = ["reasonCode", "note"] as const;
export const REACTIVATE_FIELDS = ["reason"] as const;
export const CANCEL_CONTRACT_FIELDS = ["reason", "cancelUnpaid"] as const;
export const SETTINGS_FIELDS = [
  "paymentInstructions",
  "supportContact",
  "defaultTrialDays",
  "defaultGraceDays",
] as const;

/** Tipos do desconto no formulário: sem desconto, valor fixo (reais) ou percentual. */
export const DISCOUNT_KINDS = ["none", "fixed", "percent"] as const;
export type DiscountFormKind = (typeof DISCOUNT_KINDS)[number];
export const DISCOUNT_KIND_LABELS: Record<DiscountFormKind, string> = {
  none: "Sem desconto",
  fixed: "Valor fixo",
  percent: "Percentual",
};

// ---------------------------------------------------------------------------- peças
const raw = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim());

const UNSAFE_MESSAGE = "O texto tem um caractere que não pode ser usado.";
const REASON_MESSAGE = `Escreva o motivo (de ${REASON_MIN} a ${REASON_MAX} caracteres).`;

/** Texto de uma linha (sem quebra de linha nem caractere invisível). */
function singleLine(min: number, max: number, requiredMessage: string) {
  return raw
    .refine((v) => v.length >= min, { error: requiredMessage })
    .refine((v) => v.length <= max, { error: `Até ${max} caracteres.` })
    .refine((v) => !hasUnsafeBillingChars(v) && !v.includes("\n"), { error: UNSAFE_MESSAGE });
}

/** Texto de várias linhas opcional (\r\n vira \n). Vazio vira null. */
function optionalText(max: number) {
  return z
    .string()
    .optional()
    .transform((v) => (v ?? "").replace(/\r\n/g, "\n").trim())
    .refine((v) => v.length <= max, { error: `Até ${max} caracteres.` })
    .refine((v) => !hasUnsafeBillingChars(v), { error: UNSAFE_MESSAGE })
    .transform((v) => (v === "" ? null : v));
}

/** Uma linha opcional. Vazia vira null. */
function optionalLine(max: number) {
  return singleLine(0, max, "").transform((v) => (v === "" ? null : v));
}

/** O motivo das mudanças (platform_reason_required): obrigatório, de 3 a 300. */
export const reasonField = z
  .string()
  .optional()
  .transform((v) => (v ?? "").replace(/\r\n/g, "\n").trim())
  .refine((v) => v.length >= REASON_MIN && v.length <= REASON_MAX, { error: REASON_MESSAGE })
  .refine((v) => !hasUnsafeBillingChars(v), { error: UNSAFE_MESSAGE });

/** Número inteiro digitado ("14"), dentro da faixa. */
function intField(min: number, max: number, message: string) {
  return raw
    .refine((v) => /^\d{1,6}$/.test(v) && Number(v) >= min && Number(v) <= max, { error: message })
    .transform(Number);
}

/** Valor em reais ("79,90", "1.234,56") → centavos inteiros > 0, até o teto. */
function moneyField(message: string, maxCents = PLAN_PRICE_MAX_CENTS) {
  return raw
    .transform((v) => parseBRLToCents(v))
    .refine((v): v is number => v !== null && v > 0 && v <= maxCents, { error: message });
}

/** Id do formulário (o plano escolhido). */
const formUuid = (message: string) =>
  z
    .string({ error: message })
    .trim()
    .pipe(z.uuid({ error: message }))
    .transform((v) => v.toLowerCase());

// ---------------------------------------------------------------------------- plano (catálogo)
/**
 * Nova versão de um plano (save_platform_plan). O código vem do bind da página. Mudar o preço
 * cria versão nova; nenhuma assinatura nem fatura existente muda.
 */
export const planSchema = z.object({
  name: singleLine(
    PLAN_NAME_MIN,
    PLAN_NAME_MAX,
    `Escreva o nome do plano (de ${PLAN_NAME_MIN} a ${PLAN_NAME_MAX} caracteres).`,
  ),
  price: moneyField("Informe o valor da assinatura em reais, maior que zero (ex.: 79,90)."),
  studentLimit: intField(
    1,
    STUDENT_LIMIT_MAX,
    "Informe o limite de alunos ativos (um número maior que zero).",
  ),
  features: z
    .array(z.enum(PLAN_FEATURES, { error: "Recurso fora da lista." }))
    .transform((list) => PLAN_FEATURES.filter((feature) => list.includes(feature))),
});
export type PlanInput = z.output<typeof planSchema>;

/** O jsonb de save_platform_plan. */
export function planPayload(input: PlanInput): Record<string, unknown> {
  return {
    name: input.name,
    price_cents: input.price,
    student_limit: input.studentLimit,
    features: input.features,
  };
}

// ---------------------------------------------------------------------------- assinatura
export const changePlanSchema = z.object({
  planId: formUuid("Escolha o plano."),
  reason: reasonField,
});
export type ChangePlanInput = z.output<typeof changePlanSchema>;

export const extendTrialSchema = z.object({
  days: intField(
    TRIAL_EXTENSION_MIN,
    TRIAL_EXTENSION_MAX,
    `Escolha de ${TRIAL_EXTENSION_MIN} a ${TRIAL_EXTENSION_MAX} dias.`,
  ),
  reason: reasonField,
});
export type ExtendTrialInput = z.output<typeof extendTrialSchema>;

/**
 * Pôr em piloto e mudar a data do piloto (start_academy_pilot). O fim é opcional (vazio vira null,
 * sem data); com data, vai de hoje a um ano à frente (`today`, São Paulo).
 */
export function pilotSchema(today: string) {
  const latest = pilotUntilMax(today);
  return z.object({
    until: raw
      .refine((v) => v === "" || (isCalendarDate(v) && v >= today && v <= latest), {
        error: translateDbError({ message: "platform_pilot_until_invalid" }),
      })
      .transform((v) => (v === "" ? null : v)),
    reason: reasonField,
  });
}
export type PilotInput = z.output<ReturnType<typeof pilotSchema>>;

export const endPilotSchema = z.object({
  to: z.enum(PILOT_END_TARGETS, { error: "Escolha a nova situação." }),
  reason: reasonField,
});
export type EndPilotInput = z.output<typeof endPilotSchema>;

/**
 * Desconto (set_subscription_discount): um valor fixo OU um percentual, ou nenhum (tirar o
 * desconto). Com desconto, a data de fim é obrigatória e não pode ter passado (`today`, São Paulo).
 */
export function discountSchema(today: string) {
  return z
    .object({
      discountKind: z.enum(DISCOUNT_KINDS, { error: "Escolha o tipo de desconto." }),
      discountValue: raw,
      discountUntil: raw,
      reason: reasonField,
    })
    .superRefine((v, ctx) => {
      if (v.discountKind === "none") return;
      if (v.discountKind === "fixed") {
        const cents = parseBRLToCents(v.discountValue);
        if (cents === null || cents <= 0 || cents > PLAN_PRICE_MAX_CENTS)
          ctx.addIssue({
            code: "custom",
            path: ["discountValue"],
            message: "Informe o desconto em reais, maior que zero (ex.: 20,00).",
          });
      } else {
        const ok =
          /^\d{1,3}$/.test(v.discountValue) &&
          Number(v.discountValue) >= DISCOUNT_PERCENT_MIN &&
          Number(v.discountValue) <= DISCOUNT_PERCENT_MAX;
        if (!ok)
          ctx.addIssue({
            code: "custom",
            path: ["discountValue"],
            message: `Informe o percentual de ${DISCOUNT_PERCENT_MIN} a ${DISCOUNT_PERCENT_MAX}.`,
          });
      }
      if (!isCalendarDate(v.discountUntil))
        ctx.addIssue({
          code: "custom",
          path: ["discountUntil"],
          message: "Escolha até quando vale o desconto.",
        });
      else if (v.discountUntil < today)
        ctx.addIssue({
          code: "custom",
          path: ["discountUntil"],
          message: "A data de fim do desconto não pode ter passado.",
        });
    })
    .transform((v) => ({
      discountCents: v.discountKind === "fixed" ? parseBRLToCents(v.discountValue) : null,
      discountPercent: v.discountKind === "percent" ? Number(v.discountValue) : null,
      until: v.discountKind === "none" ? null : v.discountUntil,
      reason: v.reason,
    }));
}
export type DiscountInput = z.output<ReturnType<typeof discountSchema>>;

export const termsSchema = z.object({
  dueDay: intField(DUE_DAY_MIN, DUE_DAY_MAX, `Escolha um dia de ${DUE_DAY_MIN} a ${DUE_DAY_MAX}.`),
  graceDays: intField(
    GRACE_DAYS_MIN,
    GRACE_DAYS_MAX,
    `A carência vai de ${GRACE_DAYS_MIN} a ${GRACE_DAYS_MAX} dias.`,
  ),
  notes: optionalText(NOTES_MAX),
});
export type TermsInput = z.output<typeof termsSchema>;

export const suspendSchema = z
  .object({
    reasonCode: z.enum(SUSPENSION_REASONS, { error: "Escolha o motivo da suspensão." }),
    note: optionalText(REASON_MAX),
  })
  .superRefine((v, ctx) => {
    if (v.reasonCode === "other" && (v.note === null || v.note.length < REASON_MIN))
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message: `Em "Outro", escreva o motivo (de ${REASON_MIN} a ${REASON_MAX} caracteres).`,
      });
    // A observação é opcional nos outros motivos, mas, escrita, segue a regra de todo motivo.
    else if (v.note !== null && v.note.length < REASON_MIN)
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message: `A observação vai de ${REASON_MIN} a ${REASON_MAX} caracteres (ou fica em branco).`,
      });
  });
export type SuspendInput = z.output<typeof suspendSchema>;

/** Reativar, encerrar o contrato, cancelar fatura e cancelar pagamento: só o motivo. */
export const reasonSchema = z.object({ reason: reasonField });
export type ReasonInput = z.output<typeof reasonSchema>;

// ---------------------------------------------------------------------------- faturas
/** Primeira competência aceita (a cobrança da BeltFlow nasce na 09a). */
export const FIRST_BILLING_PERIOD = "2026-01-01";

/**
 * "Gerar faturas do mês" (generate_platform_invoices): a competência de FIRST_BILLING_PERIOD até o
 * mês seguinte ao de hoje (São Paulo). Aceita "AAAA-MM" e "AAAA-MM-01"; sai "AAAA-MM-01".
 */
export function generateInvoicesSchema(today: string) {
  const latest = addPeriods(periodOf(today), 1);
  return z.object({
    period: raw
      .transform((v) => (/^\d{4}-\d{2}$/.test(v) ? `${v}-01` : v))
      .refine((v) => isPeriod(v) && v >= FIRST_BILLING_PERIOD && v <= latest, {
        error: "Escolha um mês válido, no máximo o mês seguinte ao atual.",
      }),
  });
}
export type GenerateInvoicesInput = z.output<ReturnType<typeof generateInvoicesSchema>>;

/** Registrar pagamento (record_platform_payment): data até hoje (São Paulo). */
export function paymentSchema(today: string) {
  return z.object({
    amount: moneyField("Informe o valor pago em reais, maior que zero (ex.: 79,90)."),
    paidOn: raw.refine((v) => isCalendarDate(v) && v <= today, {
      error: "Escolha a data do pagamento (até hoje).",
    }),
    method: z.enum(PLATFORM_PAYMENT_METHODS, { error: "Escolha a forma de pagamento." }),
    reference: optionalLine(PAYMENT_REFERENCE_MAX),
  });
}
export type PaymentInput = z.output<ReturnType<typeof paymentSchema>>;

// ---------------------------------------------------------------------------- configurações
export const settingsSchema = z.object({
  paymentInstructions: optionalText(PAYMENT_INSTRUCTIONS_MAX),
  supportContact: optionalLine(SUPPORT_CONTACT_MAX),
  defaultTrialDays: intField(
    DEFAULT_TRIAL_DAYS_MIN,
    DEFAULT_TRIAL_DAYS_MAX,
    `Os dias de teste vão de ${DEFAULT_TRIAL_DAYS_MIN} a ${DEFAULT_TRIAL_DAYS_MAX}.`,
  ),
  defaultGraceDays: intField(
    GRACE_DAYS_MIN,
    GRACE_DAYS_MAX,
    `A carência vai de ${GRACE_DAYS_MIN} a ${GRACE_DAYS_MAX} dias.`,
  ),
});
export type SettingsInput = z.output<typeof settingsSchema>;

/** O jsonb de save_platform_settings. */
export function settingsPayload(input: SettingsInput): Record<string, unknown> {
  return {
    payment_instructions: input.paymentInstructions,
    support_contact: input.supportContact,
    default_trial_days: input.defaultTrialDays,
    default_grace_days: input.defaultGraceDays,
  };
}
