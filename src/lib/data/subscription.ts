import "server-only";

import { z } from "zod";

import { dbDate, dbNumeric, parseRows, untyped } from "@/lib/actions/db";
import {
  BANNER_KINDS,
  type BannerKind,
  isPlanCode,
  type PlanCode,
  sortBanners,
  SUBSCRIPTION_STATUSES,
  type SubscriptionDiscount,
  type SubscriptionStatus,
  SUSPENSION_REASONS,
  type SuspensionReason,
} from "@/lib/billing/domain";
import { isUuid } from "@/lib/data/classes";
import { dbCount, invoiceRowSchema, type PlatformInvoice } from "@/lib/data/platform-billing";
import { translateDbError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

// Sprint 09a — o DAL da assinatura do lado da ACADEMIA (contrato, seção 2). A academia vem SEMPRE
// de requireAcademy(slug) (a URL): quem chama passa `academy.id`; nada aqui aceita academy_id de
// formulário. A assinatura e as faturas são só do dono (D-S9-11, can.seeAcademySubscription); o
// banco confere de novo e recusa os outros papéis. A faixa de aviso vale para toda a equipe, e o
// banco escolhe o que cada papel vê (suspensa e encerrada para todos; o resto só para o dono).
//
// Tipos provisórios: o cliente vai sem tipo (`untyped`) até src/types/database.ts ter as funções
// da 09a, e todo retorno passa por Zod. Troque por `await createClient()` quando os tipos chegarem.
//
// API para a frente TELAS:
//   mySubscription(academyId)  → MySubscription | null  (null: não é o dono, ou sem assinatura)
//   myInvoices(academyId)      → PlatformInvoice[]      (vazio para quem não é o dono)
//   billingBanner(academyId)   → BillingBanner[]        (vazio: nenhum aviso; nunca lança)

const SUBSCRIPTION_ERROR = "Falha ao carregar a assinatura.";
const INVOICES_ERROR = "Falha ao carregar as faturas.";

export type { PlatformInvoice };

export type MySubscription = {
  planCode: PlanCode | null;
  planName: string;
  /** Preço da assinatura (centavos), antes do desconto. */
  priceCents: number;
  /** O que a academia paga hoje, com o desconto vigente (do banco). Sem a coluna, o preço cheio. */
  currentPriceCents: number;
  /** Dia do vencimento das faturas (1 a 28); null se o banco não mandar. */
  dueDay: number | null;
  studentLimit: number;
  /** Como o banco guardou (filtre com featuresForDisplay para exibir). */
  features: string[];
  effectiveStatus: SubscriptionStatus;
  trialEndsOn: string | null;
  /** Dias de teste que faltam (só em `trial`). */
  trialDaysLeft: number | null;
  pilotUntil: string | null;
  activeStudents: number;
  /** Desconto VIGENTE (o banco só manda o que vale hoje). */
  discount: SubscriptionDiscount;
  /** Texto da equipe BeltFlow; null: a tela diz "Fale com a equipe BeltFlow". */
  paymentInstructions: string | null;
  supportContact: string | null;
  /** Por que a academia foi suspensa (só com a situação `suspended`; o dono vê o rótulo). */
  suspendedReason: SuspensionReason | null;
  /** Total em aberto das faturas (centavos, do banco); null se o banco não mandar. */
  openCents: number | null;
  /** A personalização já lançada que espera a próxima fatura (Sprint 21c). */
  pendingExtra: { description: string; amountCents: number } | null;
};

export type BillingBanner = {
  kind: BannerKind;
  /** Só em `trial_ending`. */
  daysLeft: number | null;
  /** O contato da equipe BeltFlow (platform_settings.support_contact), quando houver. */
  supportContact: string | null;
};

const text = z
  .string()
  .nullish()
  .transform((v) => (v === undefined || v === null || v === "" ? null : v));
const nullableDate = dbDate.nullish().transform((v) => v ?? null);
const nullableInt = dbNumeric
  .nullish()
  .transform((v) => (v === null || v === undefined ? null : Math.trunc(v)));

const mySubscriptionRowSchema = z
  .object({
    plan_code: z.string().nullish(),
    plan_name: z.string().min(1),
    price_cents: dbCount,
    current_price_cents: nullableInt,
    due_day: nullableInt,
    student_limit: dbCount,
    features: z
      .array(z.string())
      .nullish()
      .transform((v) => v ?? []),
    effective_status: z.enum(SUBSCRIPTION_STATUSES),
    trial_ends_on: nullableDate,
    trial_days_left: nullableInt,
    pilot_until: nullableDate,
    active_students: dbCount,
    discount_cents: nullableInt,
    discount_percent: nullableInt,
    discount_until: nullableDate,
    payment_instructions: text,
    support_contact: text,
    suspended_reason: z
      .string()
      .nullish()
      .transform((v) => SUSPENSION_REASONS.find((r) => r === v) ?? null),
    open_cents: nullableInt,
    pending_extra: z.object({ description: z.string().min(1), amount_cents: dbCount }).nullish(),
  })
  .transform((r): MySubscription => ({
    planCode: isPlanCode(r.plan_code) ? r.plan_code : null,
    planName: r.plan_name,
    priceCents: r.price_cents,
    currentPriceCents: Math.max(0, r.current_price_cents ?? r.price_cents),
    dueDay: r.due_day,
    studentLimit: r.student_limit,
    features: r.features,
    effectiveStatus: r.effective_status,
    trialEndsOn: r.trial_ends_on,
    trialDaysLeft:
      r.effective_status === "trial" && r.trial_days_left !== null
        ? Math.max(0, r.trial_days_left)
        : null,
    pilotUntil: r.pilot_until,
    activeStudents: r.active_students,
    discount: { cents: r.discount_cents, percent: r.discount_percent, until: r.discount_until },
    paymentInstructions: r.payment_instructions,
    supportContact: r.support_contact,
    suspendedReason: r.effective_status === "suspended" ? r.suspended_reason : null,
    openCents: r.open_cents === null ? null : Math.max(0, r.open_cents),
    pendingExtra: r.pending_extra
      ? { description: r.pending_extra.description, amountCents: r.pending_extra.amount_cents }
      : null,
  }));

const bannerRowSchema = z
  .object({
    kind: z.enum(BANNER_KINDS),
    days_left: nullableInt,
    support_contact: text,
  })
  .transform((r): BillingBanner => ({
    kind: r.kind,
    daysLeft: r.kind === "trial_ending" && r.days_left !== null ? Math.max(0, r.days_left) : null,
    supportContact: r.support_contact,
  }));

/** Recusas do banco que só querem dizer "não é para você" (papel que não é o dono, outra academia). */
function isRefusal(error: { message?: string } | null): boolean {
  return error?.message === "forbidden" || error?.message === "not_found";
}

async function rpc(name: string, args: Record<string, unknown>) {
  const supabase = untyped(await createClient());
  return supabase.rpc(name, args);
}

/** A assinatura da academia, para o dono (my_platform_subscription). */
export async function mySubscription(academyId: string): Promise<MySubscription | null> {
  if (!isUuid(academyId)) return null;
  const { data, error } = await rpc("my_platform_subscription", { p_academy_id: academyId });
  if (error) {
    if (isRefusal(error)) return null;
    throw new Error(SUBSCRIPTION_ERROR);
  }
  const [row] = parseRows(mySubscriptionRowSchema, data, SUBSCRIPTION_ERROR);
  return row ?? null;
}

/**
 * As faturas da academia com a BeltFlow, para o dono (my_platform_invoices), na ordem do banco: as
 * em aberto primeiro, pelo vencimento mais antigo; depois as outras, da competência mais nova para
 * a mais antiga (UX-M3).
 */
export async function myInvoices(academyId: string): Promise<PlatformInvoice[]> {
  if (!isUuid(academyId)) return [];
  const { data, error } = await rpc("my_platform_invoices", { p_academy_id: academyId });
  if (error) {
    if (isRefusal(error)) return [];
    throw new Error(INVOICES_ERROR);
  }
  return parseRows(invoiceRowSchema, data, INVOICES_ERROR);
}

/**
 * Os avisos da faixa do topo (academy_billing_banner), do mais grave ao mais leve. Nunca lança: a
 * faixa fica no layout de todas as telas, e uma falha dela não pode derrubar o app (a recusa de
 * escrita da academia suspensa é do banco, com ou sem faixa). Linha desconhecida é ignorada.
 */
export async function billingBanner(academyId: string): Promise<BillingBanner[]> {
  if (!isUuid(academyId)) return [];
  try {
    const { data, error } = await rpc("academy_billing_banner", { p_academy_id: academyId });
    if (error || !Array.isArray(data)) return [];
    const rows: BillingBanner[] = [];
    for (const item of data) {
      const parsed = bannerRowSchema.safeParse(item);
      if (parsed.success && !rows.some((r) => r.kind === parsed.data.kind)) rows.push(parsed.data);
    }
    return sortBanners(rows);
  } catch {
    return [];
  }
}

/**
 * A academia está somente leitura (suspensa ou com o contrato encerrado)? Lê a faixa do banco,
 * que vale para toda a equipe. Serve às ações que gravam fora das funções do banco (o envio de foto
 * e de logo ao Storage, SEG-B5): a recusa da policy viria sem a mensagem combinada. Nunca lança;
 * na dúvida, devolve false e o banco decide.
 */
export async function isAcademyReadOnly(academyId: string): Promise<boolean> {
  const banners = await billingBanner(academyId);
  return banners.some((b) => b.kind === "suspended" || b.kind === "cancelled");
}

/**
 * A mensagem de um envio ao Storage recusado (foto do aluno, logo do certificado). Na academia
 * suspensa a policy recusa o envio, e a resposta do Storage não traz a nossa chave de erro: aqui
 * ela vira a mensagem combinada (`academy_suspended`, SEG-B5). Nos outros casos, `fallback`.
 */
export async function storageUploadErrorMessage(
  academyId: string,
  error: { message?: string } | null,
  fallback: string,
): Promise<string> {
  if (error?.message?.includes("academy_suspended") || (await isAcademyReadOnly(academyId)))
    return translateDbError({ message: "academy_suspended" });
  return fallback;
}
