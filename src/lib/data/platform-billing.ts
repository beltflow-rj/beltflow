import "server-only";

import { z } from "zod";

import { dbDate, dbNumeric, dbTimestamp, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import {
  type Customization,
  CUSTOMIZATION_STATES,
  type DueDayOutlook,
  INVOICE_EMAIL_KINDS,
  INVOICE_RUN_STATES,
  type InvoiceRunStatus,
  MISSING_INVOICE_REASONS,
  type MissingInvoice,
  isPlanCode,
  isSubscriptionStatus,
  PLAN_CODES,
  type PlanCode,
  PLATFORM_INVOICE_STATUSES,
  PLATFORM_PAYMENT_METHODS,
  type PlatformInvoiceStatus,
  type PlatformPaymentMethod,
  STORED_SUBSCRIPTION_STATUSES,
  type StoredSubscriptionStatus,
  SUBSCRIPTION_EVENT_KINDS,
  SUBSCRIPTION_STATUSES,
  type SubscriptionDiscount,
  type SubscriptionEventKind,
  type SubscriptionStatus,
  SUSPENSION_REASONS,
  type SuspensionReason,
} from "@/lib/billing/domain";
import { isCalendarDate } from "@/lib/classes/domain";
import { isUuid } from "@/lib/data/classes";
import { createClient } from "@/lib/supabase/server";
import { slugSchema } from "@/lib/validations/schemas";

// Sprint 09a — o DAL da cobrança da BeltFlow do lado da PLATAFORMA (contrato, seção 2). Só a
// equipe BeltFlow: a página confere isPlatformAdmin() antes de chamar, e cada função do banco
// confere platform_admins de novo. Nada aqui devolve dado de aluno (B8): só a CONTAGEM de alunos
// ativos.
//
// Tipos provisórios: enquanto src/types/database.ts não tiver as funções da migration
// 20261230000100_platform_billing.sql, o cliente vai sem tipo (`untyped`, src/lib/actions/db.ts)
// e TODO retorno passa por Zod (formato inesperado vira erro genérico, nunca dado torto na tela).
// Quando os tipos forem gerados, troque `untyped(await createClient())` por `await createClient()`;
// os esquemas Zod continuam valendo. As colunas esperadas de cada função estão nos esquemas abaixo.
//
// API para a frente TELAS:
//   resolvePlatformAcademy(slug)              → PlatformAcademyRef | null (a academia pela URL)
//   platformAcademiesOverview(filters?)       → PlatformAcademyOverviewRow[]
//   platformBillingSummary(today?)            → PlatformBillingSummary
//   platformAcademySubscription(academyId)    → PlatformSubscriptionDetail | null
//   platformAcademyInvoices(academyId)        → PlatformInvoice[]
//   platformAcademyEvents(academyId)          → PlatformSubscriptionEvent[]
//   listPlatformPlans()                       → PlatformPlan[]  (versões atuais primeiro)
//   getPlatformSettings()                     → PlatformBillingSettings
//   platformInvoiceRunStatus()                → InvoiceRunStatus (a última rodada da geração automática)
//   previewPlatformInvoices(period, academyId?) → PlatformInvoicePreview[] (o que "Gerar" criaria)

const OVERVIEW_ERROR = "Falha ao carregar as academias.";
const SUMMARY_ERROR = "Falha ao carregar os números da plataforma.";
const SUBSCRIPTION_ERROR = "Falha ao carregar a assinatura.";
const INVOICES_ERROR = "Falha ao carregar as faturas.";
const EVENTS_ERROR = "Falha ao carregar o histórico da assinatura.";
const PLANS_ERROR = "Falha ao carregar os planos.";
const SETTINGS_ERROR = "Falha ao carregar as configurações da cobrança.";
const ACADEMY_ERROR = "Falha ao carregar a academia.";
const RUN_ERROR = "Falha ao carregar a geração automática.";
const PREVIEW_ERROR = "Falha ao calcular as faturas do mês.";

// ---------------------------------------------------------------------------- tipos exportados
/** A academia que a rota da plataforma aponta (pelo slug). */
export type PlatformAcademyRef = { id: string; name: string; slug: string };

export type PlatformAcademyOverviewRow = {
  academyId: string;
  name: string;
  slug: string;
  planCode: PlanCode | null;
  planName: string | null;
  effectiveStatus: SubscriptionStatus;
  trialEndsOn: string | null;
  pilotUntil: string | null;
  /** Próximo vencimento de fatura em aberto (AAAA-MM-DD) ou null. */
  nextDueOn: string | null;
  openCents: number;
  /** Só a contagem (B8). */
  activeStudents: number;
  studentLimit: number | null;
};

export type PlatformBillingSummary = {
  /** MRR contratado: assinaturas `active` e `past_due`, com o desconto vigente. */
  mrrCents: number;
  receivedThisMonthCents: number;
  openCents: number;
  countsByStatus: Record<SubscriptionStatus, number>;
  trialsEnding7d: number;
};

export type PlatformPlan = {
  id: string;
  code: PlanCode;
  name: string;
  version: number;
  priceCents: number;
  studentLimit: number;
  /** Como o banco guardou (filtre com featuresForDisplay para exibir). */
  features: string[];
  isCurrent: boolean;
  createdAt: string | null;
};

export type PlatformSubscriptionDetail = {
  academyId: string;
  academyName: string | null;
  planId: string | null;
  planCode: PlanCode | null;
  planName: string | null;
  planVersion: number | null;
  storedStatus: StoredSubscriptionStatus;
  effectiveStatus: SubscriptionStatus;
  pilotUntil: string | null;
  trialEndsOn: string | null;
  startedOn: string | null;
  dueDay: number;
  graceDays: number;
  /** Preço copiado do plano ao contratar (centavos). */
  priceCents: number;
  /** O preço com o desconto vigente hoje (do banco). Sem a coluna, o preço cheio. */
  currentPriceCents: number;
  discount: SubscriptionDiscount;
  suspendedReason: SuspensionReason | null;
  notes: string | null;
  activeStudents: number;
  studentLimit: number | null;
  updatedAt: string | null;
  /** Os e-mails de cobrança ao dono (Sprint 21c). */
  invoiceEmails: boolean;
  customization: Customization;
};

export type PlatformPayment = {
  id: string;
  amountCents: number;
  paidOn: string;
  method: PlatformPaymentMethod;
  reference: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  recordedAt: string | null;
};

/** Uma linha além da mensalidade (hoje, só a personalização do aplicativo). */
export type PlatformInvoiceExtra = { id: string; description: string; amountCents: number };

export type PlatformInvoice = {
  id: string;
  /** AAAA-MM-01. */
  period: string;
  /** O total: a mensalidade mais as linhas de `extras`. É o que se paga. */
  amountCents: number;
  monthlyCents: number;
  extras: PlatformInvoiceExtra[];
  dueOn: string;
  status: PlatformInvoiceStatus;
  cancelReason: string | null;
  /** Soma dos pagamentos válidos. */
  paidCents: number;
  payments: PlatformPayment[];
  createdAt: string | null;
};

export type PlatformSubscriptionEvent = {
  id: string;
  kind: SubscriptionEventKind;
  fromValue: string | null;
  toValue: string | null;
  reason: string | null;
  /** Nome do ator montado no banco ("Equipe BeltFlow" quando for da plataforma). */
  actorName: string;
  createdAt: string;
};

/** Uma fatura que "Gerar faturas" criaria (preview_platform_invoices, UX-M4). */
export type PlatformInvoicePreview = {
  academyId: string;
  name: string;
  slug: string;
  amountCents: number;
  /** AAAA-MM-DD. */
  dueOn: string;
};

export type PlatformBillingSettings = {
  paymentInstructions: string | null;
  supportContact: string | null;
  defaultTrialDays: number;
  defaultGraceDays: number;
  updatedAt: string | null;
};

export type OverviewFilters = {
  status?: string | null;
  planCode?: string | null;
};

// ---------------------------------------------------------------------------- peças dos esquemas
const text = z
  .string()
  .nullish()
  .transform((v) => (v === undefined || v === null || v === "" ? null : v));
const nullableDate = dbDate.nullish().transform((v) => v ?? null);
/** Inteiro ≥ 0 (contagens e centavos). Nulo vira 0. */
export const dbCount = dbNumeric
  .nullish()
  .transform((v) => (v === null || v === undefined ? 0 : Math.max(0, Math.trunc(v))));
const nullableInt = dbNumeric
  .nullish()
  .transform((v) => (v === null || v === undefined ? null : Math.trunc(v)));
const planCode = z
  .string()
  .nullish()
  .transform((v) => (isPlanCode(v) ? v : null));
const features = z
  .array(z.string())
  .nullish()
  .transform((v) => v ?? []);

const overviewRowSchema = z
  .object({
    academy_id: dbUuid,
    name: z.string().min(1),
    slug: z.string().min(1),
    plan_code: planCode,
    plan_name: text,
    effective_status: z.enum(SUBSCRIPTION_STATUSES),
    trial_ends_on: nullableDate,
    pilot_until: nullableDate,
    next_due_on: nullableDate,
    open_cents: dbCount,
    active_students: dbCount,
    student_limit: nullableInt,
  })
  .transform((r): PlatformAcademyOverviewRow => ({
    academyId: r.academy_id,
    name: r.name,
    slug: r.slug,
    planCode: r.plan_code,
    planName: r.plan_name,
    effectiveStatus: r.effective_status,
    trialEndsOn: r.trial_ends_on,
    pilotUntil: r.pilot_until,
    nextDueOn: r.next_due_on,
    openCents: r.open_cents,
    activeStudents: r.active_students,
    studentLimit: r.student_limit,
  }));

/**
 * A contagem por situação pode vir em colunas (`pilot_count`, `trial_count`...) ou num jsonb
 * `status_counts` ({ "pilot": 1, ... }); as duas formas são aceitas.
 */
const summaryRowSchema = z
  .object({
    mrr_cents: dbCount,
    received_this_month_cents: dbCount,
    open_cents: dbCount,
    trials_ending_7d: dbCount,
    status_counts: z.record(z.string(), dbNumeric).nullish(),
    pilot_count: dbCount,
    trial_count: dbCount,
    active_count: dbCount,
    past_due_count: dbCount,
    suspended_count: dbCount,
    cancelled_count: dbCount,
  })
  .transform((r): PlatformBillingSummary => {
    const fromColumns: Record<SubscriptionStatus, number> = {
      pilot: r.pilot_count,
      trial: r.trial_count,
      active: r.active_count,
      past_due: r.past_due_count,
      suspended: r.suspended_count,
      cancelled: r.cancelled_count,
    };
    const countsByStatus = { ...fromColumns };
    if (r.status_counts)
      for (const [status, value] of Object.entries(r.status_counts))
        if (isSubscriptionStatus(status)) countsByStatus[status] = Math.max(0, Math.trunc(value));
    return {
      mrrCents: r.mrr_cents,
      receivedThisMonthCents: r.received_this_month_cents,
      openCents: r.open_cents,
      countsByStatus,
      trialsEnding7d: r.trials_ending_7d,
    };
  });

const planRowSchema = z
  .object({
    id: dbUuid,
    code: z.enum(PLAN_CODES),
    name: z.string().min(1),
    version: dbNumeric,
    price_cents: dbNumeric,
    student_limit: dbNumeric,
    features,
    is_current: z.boolean().nullish(),
    created_at: dbTimestamp.nullish(),
  })
  .refine(
    (r) =>
      Number.isInteger(r.price_cents) &&
      r.price_cents > 0 &&
      Number.isInteger(r.student_limit) &&
      r.student_limit > 0,
  )
  .transform((r): PlatformPlan => ({
    id: r.id,
    code: r.code,
    name: r.name,
    version: Math.trunc(r.version),
    priceCents: r.price_cents,
    studentLimit: r.student_limit,
    features: r.features,
    isCurrent: r.is_current === true,
    createdAt: r.created_at ?? null,
  }));

const subscriptionRowSchema = z
  .object({
    academy_id: dbUuid,
    academy_name: text,
    plan_id: dbUuid.nullish(),
    plan_code: planCode,
    plan_name: text,
    plan_version: nullableInt,
    stored_status: z.enum(STORED_SUBSCRIPTION_STATUSES),
    effective_status: z.enum(SUBSCRIPTION_STATUSES),
    pilot_until: nullableDate,
    trial_ends_on: nullableDate,
    started_on: nullableDate,
    due_day: dbNumeric,
    grace_days: dbCount,
    price_cents: dbCount,
    current_price_cents: nullableInt,
    discount_cents: nullableInt,
    discount_percent: nullableInt,
    discount_until: nullableDate,
    suspended_reason: z.enum(SUSPENSION_REASONS).nullish(),
    notes: text,
    active_students: dbCount,
    student_limit: nullableInt,
    updated_at: dbTimestamp.nullish(),
    invoice_emails: z.boolean().nullish(),
    customization: z
      .object({
        state: z.enum(CUSTOMIZATION_STATES),
        amount_cents: dbCount,
        period: nullableDate,
        target_period: nullableDate,
        target_email: z
          .enum(INVOICE_EMAIL_KINDS)
          .nullish()
          .transform((v) => v ?? null),
      })
      .nullish(),
  })
  .transform((r): PlatformSubscriptionDetail => ({
    academyId: r.academy_id,
    academyName: r.academy_name,
    planId: r.plan_id ?? null,
    planCode: r.plan_code,
    planName: r.plan_name,
    planVersion: r.plan_version,
    storedStatus: r.stored_status,
    effectiveStatus: r.effective_status,
    pilotUntil: r.pilot_until,
    trialEndsOn: r.trial_ends_on,
    startedOn: r.started_on,
    dueDay: Math.trunc(r.due_day),
    graceDays: r.grace_days,
    priceCents: r.price_cents,
    currentPriceCents: Math.max(0, r.current_price_cents ?? r.price_cents),
    discount: {
      cents: r.discount_cents,
      percent: r.discount_percent,
      until: r.discount_until,
    },
    suspendedReason: r.suspended_reason ?? null,
    notes: r.notes,
    activeStudents: r.active_students,
    studentLimit: r.student_limit,
    updatedAt: r.updated_at ?? null,
    invoiceEmails: r.invoice_emails ?? true,
    customization: r.customization
      ? {
          state: r.customization.state,
          amountCents: r.customization.amount_cents,
          period: r.customization.period,
          targetPeriod: r.customization.target_period,
          targetEmail: r.customization.target_email,
        }
      : {
          state: "unavailable",
          amountCents: 0,
          period: null,
          targetPeriod: null,
          targetEmail: null,
        },
  }));

/** Um pagamento dentro do jsonb `payments` (as chaves do banco, em snake_case). */
export const paymentJsonSchema = z
  .object({
    id: dbUuid,
    amount_cents: dbNumeric,
    paid_on: dbDate,
    method: z.enum(PLATFORM_PAYMENT_METHODS),
    reference: text,
    voided_at: dbTimestamp.nullish(),
    void_reason: text,
    recorded_at: dbTimestamp.nullish(),
  })
  .refine((r) => Number.isInteger(r.amount_cents) && r.amount_cents > 0)
  .transform((r): PlatformPayment => ({
    id: r.id,
    amountCents: r.amount_cents,
    paidOn: r.paid_on,
    method: r.method,
    reference: r.reference,
    voidedAt: r.voided_at ?? null,
    voidReason: r.void_reason,
    recordedAt: r.recorded_at ?? null,
  }));

/** Faturas (platform_academy_invoices e my_platform_invoices): o mesmo formato. */
export const invoiceRowSchema = z
  .object({
    id: dbUuid,
    period: dbDate,
    amount_cents: dbNumeric,
    monthly_cents: nullableInt,
    extras: z
      .array(z.object({ id: dbUuid, description: z.string().min(1), amount_cents: dbCount }))
      .nullish()
      .transform((v) => v ?? []),
    due_on: dbDate,
    status: z.enum(PLATFORM_INVOICE_STATUSES),
    cancel_reason: text,
    paid_cents: dbCount,
    payments: z
      .array(paymentJsonSchema)
      .nullish()
      .transform((v) => v ?? []),
    created_at: dbTimestamp.nullish(),
  })
  .refine((r) => Number.isInteger(r.amount_cents) && r.amount_cents >= 0)
  .transform((r): PlatformInvoice => ({
    id: r.id,
    period: r.period,
    amountCents: r.amount_cents,
    monthlyCents: r.monthly_cents ?? r.amount_cents,
    extras: r.extras.map((x) => ({
      id: x.id,
      description: x.description,
      amountCents: x.amount_cents,
    })),
    dueOn: r.due_on,
    status: r.status,
    cancelReason: r.cancel_reason,
    paidCents: r.paid_cents,
    payments: r.payments,
    createdAt: r.created_at ?? null,
  }));

const eventRowSchema = z
  .object({
    id: dbUuid,
    kind: z.enum(SUBSCRIPTION_EVENT_KINDS),
    from_value: text,
    to_value: text,
    reason: text,
    actor_name: text,
    created_at: dbTimestamp,
  })
  .transform((r): PlatformSubscriptionEvent => ({
    id: r.id,
    kind: r.kind,
    fromValue: r.from_value,
    toValue: r.to_value,
    reason: r.reason,
    actorName: r.actor_name ?? "Equipe BeltFlow",
    createdAt: r.created_at,
  }));

const settingsRowSchema = z
  .object({
    payment_instructions: text,
    support_contact: text,
    default_trial_days: dbNumeric,
    default_grace_days: dbNumeric,
    updated_at: dbTimestamp.nullish(),
  })
  .transform((r): PlatformBillingSettings => ({
    paymentInstructions: r.payment_instructions,
    supportContact: r.support_contact,
    defaultTrialDays: Math.trunc(r.default_trial_days),
    defaultGraceDays: Math.trunc(r.default_grace_days),
    updatedAt: r.updated_at ?? null,
  }));

const previewRowSchema = z
  .object({
    academy_id: dbUuid,
    name: z.string().min(1),
    slug: z.string().min(1),
    amount_cents: dbCount,
    due_on: dbDate,
  })
  .transform((r): PlatformInvoicePreview => ({
    academyId: r.academy_id,
    name: r.name,
    slug: r.slug,
    amountCents: r.amount_cents,
    dueOn: r.due_on,
  }));

const runRowSchema = z
  .object({
    state: z.enum(INVOICE_RUN_STATES),
    ran_at: dbTimestamp.nullish(),
    created_count: nullableInt,
    error_code: text,
    last_ok_at: dbTimestamp.nullish(),
    scheduled: z.boolean().nullish(),
  })
  .transform((r): InvoiceRunStatus => ({
    state: r.state,
    ranAt: r.ran_at ?? null,
    createdCount: r.created_count,
    errorCode: r.error_code,
    lastOkAt: r.last_ok_at ?? null,
    scheduled: r.scheduled ?? null,
  }));

const missingRowSchema = z
  .object({
    academy_id: dbUuid,
    name: z.string().min(1),
    slug: z.string().min(1),
    period: dbDate,
    due_on: dbDate,
    reason: z.enum(MISSING_INVOICE_REASONS),
  })
  .transform((r): MissingInvoice => ({
    academyId: r.academy_id,
    name: r.name,
    slug: r.slug,
    period: r.period,
    dueOn: r.due_on,
    reason: r.reason,
  }));

const dueDayRowSchema = z
  .object({
    due_day: dbNumeric,
    next_period: nullableDate,
    next_due_on: nullableDate,
    missing_period: nullableDate,
    kept_due_on: nullableDate,
  })
  .transform((r): DueDayOutlook => ({
    dueDay: Math.trunc(r.due_day),
    nextPeriod: r.next_period,
    nextDueOn: r.next_due_on,
    missingPeriod: r.missing_period,
    keptDueOn: r.kept_due_on,
  }));

/** Recusa nossa de "não existe". */
function isNotFound(error: { message?: string } | null): boolean {
  return error?.message === "not_found";
}

async function rpc(name: string, args?: Record<string, unknown>) {
  const supabase = untyped(await createClient());
  return supabase.rpc(name, args);
}

// ---------------------------------------------------------------------------- academia pela URL
/**
 * A academia da rota /platform/academies/<slug>/... (a plataforma lê academies pela RLS de
 * platform_admins). É daqui que as ações tiram o academy_id: nunca do formulário. null: slug
 * inválido ou academia inexistente (ou quem chama não é da plataforma).
 */
export async function resolvePlatformAcademy(slug: string): Promise<PlatformAcademyRef | null> {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academies")
    .select("id, name, slug")
    .eq("slug", parsed.data)
    .maybeSingle();
  if (error) throw new Error(ACADEMY_ERROR);
  if (!data) return null;
  return { id: data.id, name: data.name, slug: data.slug };
}

// ---------------------------------------------------------------------------- leitura
/**
 * Academias clientes com plano, situação efetiva e só a contagem de alunos ativos
 * (platform_academies_overview). Filtro fora da lista não vai ao banco: lista vazia.
 */
export async function platformAcademiesOverview(
  filters: OverviewFilters = {},
): Promise<PlatformAcademyOverviewRow[]> {
  const status = filters.status || null;
  const plan = filters.planCode || null;
  if (status !== null && !isSubscriptionStatus(status)) return [];
  if (plan !== null && !isPlanCode(plan)) return [];
  const { data, error } = await rpc("platform_academies_overview", {
    p_status: status,
    p_plan_code: plan,
  });
  if (error) throw new Error(OVERVIEW_ERROR);
  return parseRows(overviewRowSchema, data, OVERVIEW_ERROR);
}

/** Os números da plataforma (platform_billing_summary). `today` AAAA-MM-DD; sem ele, o do banco. */
export async function platformBillingSummary(today?: string): Promise<PlatformBillingSummary> {
  if (today !== undefined && !isCalendarDate(today)) throw new Error(SUMMARY_ERROR);
  const { data, error } = await rpc("platform_billing_summary", { p_today: today ?? null });
  if (error) throw new Error(SUMMARY_ERROR);
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const [row] = parseRows(summaryRowSchema, rows, SUMMARY_ERROR);
  if (!row) throw new Error(SUMMARY_ERROR);
  return row;
}

/** A última rodada da geração automática de faturas (platform_invoice_run_status). */
export async function platformInvoiceRunStatus(): Promise<InvoiceRunStatus> {
  const { data, error } = await rpc("platform_invoice_run_status");
  if (error) throw new Error(RUN_ERROR);
  const [row] = parseRows(runRowSchema, data, RUN_ERROR);
  if (!row) throw new Error(RUN_ERROR);
  return row;
}

/** Os meses sem fatura que a rotina não gera sozinha (platform_missing_invoices): o anterior, este e o próximo. */
export async function platformMissingInvoices(): Promise<MissingInvoice[]> {
  const { data, error } = await rpc("platform_missing_invoices");
  if (error) throw new Error(RUN_ERROR);
  return parseRows(missingRowSchema, data, RUN_ERROR);
}

/** O que cada dia de vencimento faria com as próximas faturas da academia (platform_due_day_outlook). */
export async function platformDueDayOutlook(academyId: string): Promise<DueDayOutlook[]> {
  if (!isUuid(academyId)) return [];
  const { data, error } = await rpc("platform_due_day_outlook", { p_academy_id: academyId });
  if (error) throw new Error(INVOICES_ERROR);
  return parseRows(dueDayRowSchema, data, INVOICES_ERROR);
}

/** A assinatura de uma academia (platform_academy_subscription); null se não existe. */
export async function platformAcademySubscription(
  academyId: string,
): Promise<PlatformSubscriptionDetail | null> {
  if (!isUuid(academyId)) return null;
  const { data, error } = await rpc("platform_academy_subscription", {
    p_academy_id: academyId,
  });
  if (error) {
    if (isNotFound(error)) return null;
    throw new Error(SUBSCRIPTION_ERROR);
  }
  const [row] = parseRows(subscriptionRowSchema, data, SUBSCRIPTION_ERROR);
  return row ?? null;
}

/**
 * Faturas da academia com os pagamentos (platform_academy_invoices), na ordem do banco: as em
 * aberto primeiro, pelo vencimento mais antigo; depois as outras, da competência mais nova para a
 * mais antiga (UX-M3).
 */
export async function platformAcademyInvoices(academyId: string): Promise<PlatformInvoice[]> {
  if (!isUuid(academyId)) return [];
  const { data, error } = await rpc("platform_academy_invoices", { p_academy_id: academyId });
  if (error) {
    if (isNotFound(error)) return [];
    throw new Error(INVOICES_ERROR);
  }
  return parseRows(invoiceRowSchema, data, INVOICES_ERROR);
}

/**
 * O que "Gerar faturas" criaria na competência (preview_platform_invoices), sem gravar nada (UX-M4):
 * academia, valor e vencimento. `academyId` null: todas as academias que cobram.
 */
export async function previewPlatformInvoices(
  period: string,
  academyId: string | null = null,
): Promise<PlatformInvoicePreview[]> {
  if (!isCalendarDate(period)) throw new Error(PREVIEW_ERROR);
  if (academyId !== null && !isUuid(academyId)) return [];
  const { data, error } = await rpc("preview_platform_invoices", {
    p_period: period,
    p_academy_id: academyId,
  });
  if (error) throw new Error(PREVIEW_ERROR);
  return parseRows(previewRowSchema, data, PREVIEW_ERROR);
}

/** Eventos da assinatura com o nome do ator (platform_academy_events), mais novo primeiro. */
export async function platformAcademyEvents(
  academyId: string,
): Promise<PlatformSubscriptionEvent[]> {
  if (!isUuid(academyId)) return [];
  const { data, error } = await rpc("platform_academy_events", { p_academy_id: academyId });
  if (error) {
    if (isNotFound(error)) return [];
    throw new Error(EVENTS_ERROR);
  }
  return parseRows(eventRowSchema, data, EVENTS_ERROR).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

/** Catálogo de planos (list_platform_plans): versões atuais primeiro, depois a ordem do banco. */
export async function listPlatformPlans(): Promise<PlatformPlan[]> {
  const { data, error } = await rpc("list_platform_plans");
  if (error) throw new Error(PLANS_ERROR);
  const plans = parseRows(planRowSchema, data, PLANS_ERROR);
  return [...plans.filter((p) => p.isCurrent), ...plans.filter((p) => !p.isCurrent)];
}

/** A linha de configuração da cobrança (get_platform_settings). */
export async function getPlatformSettings(): Promise<PlatformBillingSettings> {
  const { data, error } = await rpc("get_platform_settings");
  if (error) throw new Error(SETTINGS_ERROR);
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const [row] = parseRows(settingsRowSchema, rows, SETTINGS_ERROR);
  if (!row) throw new Error(SETTINGS_ERROR);
  return row;
}
