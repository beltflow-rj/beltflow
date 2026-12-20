import { addMonths, competenceOf, formatCompetence, isCompetence } from "@/lib/finance/domain";
import { formatBRL, parseBRLToCents } from "@/lib/finance/money";
import { todayIn } from "@/lib/students/domain";

// Sprint 09a — assinaturas da BeltFlow com cobrança manual (contrato
// docs/sprints/sprint-09/CONTRACT_09A.md, seção 2). ATENÇÃO: aqui é a BeltFlow cobrando a
// ACADEMIA. Nada daqui se mistura com a Sprint 05 (a academia cobrando o aluno, src/lib/finance).
// Só reaproveita as funções puras de dinheiro e de competência de lá.
//
// Sem dependência de servidor: as telas, os esquemas (src/features/billing/schemas.ts) e o DAL
// importam daqui. O banco é a fonte de verdade de toda regra; estas listas espelham os CHECKs da
// migration 20261230000100_platform_billing.sql (o db-mirror compara quando ela existir).
//
// API para a frente TELAS (nomes estáveis):
//   Listas e rótulos  SUBSCRIPTION_STATUSES / SUBSCRIPTION_STATUS_LABELS (situação efetiva),
//                     STORED_SUBSCRIPTION_STATUSES, PLATFORM_INVOICE_STATUSES /
//                     PLATFORM_INVOICE_STATUS_LABELS, PLATFORM_PAYMENT_METHODS /
//                     PLATFORM_PAYMENT_METHOD_LABELS, SUSPENSION_REASONS /
//                     SUSPENSION_REASON_LABELS, PLAN_CODES, PLAN_FEATURES / PLAN_FEATURE_LABELS,
//                     SUBSCRIPTION_EVENT_KINDS / SUBSCRIPTION_EVENT_LABELS, BANNER_KINDS,
//                     PILOT_END_TARGETS / PILOT_END_TARGET_LABELS
//   Tons das pílulas  subscriptionStatusTone, platformInvoiceTone
//   Formatação        formatBRL, formatPeriod ("março de 2027"), formatPercent, discountLabel,
//                     studentUsageLabel ("12 de 50 alunos ativos"), trialDaysLeftLabel,
//                     bannerText, annualizedCents
//   Regras de tela    subscriptionActionsFor (quais folhas oferecer em cada situação),
//                     isOverStudentLimit, invoiceBalanceCents, isPlatformInvoiceOverdue,
//                     canCancelPlatformInvoice, canRecordPlatformPayment, featuresForDisplay
//   Datas             billingToday (hoje em São Paulo), currentPeriod, periodOf, isPeriod
//   Caminhos          PLATFORM_ACADEMIES_PATH, platformSubscriptionPath, PLATFORM_PLANS_PATH,
//                     PLATFORM_BILLING_SETTINGS_PATH, academySubscriptionPath

export { formatBRL, parseBRLToCents };

// ---------------------------------------------------------------------------- situação
/** Situação gravada (platform_subscriptions.stored_status). */
export const STORED_SUBSCRIPTION_STATUSES = [
  "pilot",
  "trial",
  "active",
  "suspended",
  "cancelled",
] as const;
export type StoredSubscriptionStatus = (typeof STORED_SUBSCRIPTION_STATUSES)[number];

/**
 * Situação efetiva (private.platform_subscription_status): a gravada ou `past_due`, que é
 * calculada (fatura vencida além da carência), nunca gravada.
 */
export const SUBSCRIPTION_STATUSES = [
  "pilot",
  "trial",
  "active",
  "past_due",
  "suspended",
  "cancelled",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  pilot: "Piloto",
  trial: "Em teste",
  active: "Em dia",
  past_due: "Atrasada",
  suspended: "Suspensa",
  cancelled: "Encerrada",
};

export function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
  return typeof value === "string" && (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}

/** Tom da pílula de situação (as cores ficam nos componentes). */
export type BillingTone = "neutral" | "info" | "success" | "warning" | "danger";

export function subscriptionStatusTone(status: SubscriptionStatus): BillingTone {
  switch (status) {
    case "active":
      return "success";
    case "pilot":
    case "trial":
      return "info";
    case "past_due":
      return "warning";
    case "suspended":
      return "danger";
    default:
      return "neutral";
  }
}

/** Somente leitura: a academia não grava nada (D-S9-5). */
export function isReadOnlyStatus(status: SubscriptionStatus): boolean {
  return status === "suspended" || status === "cancelled";
}

/** As folhas de mudança da assinatura que a plataforma pode abrir em cada situação. */
export type SubscriptionAction =
  | "changePlan"
  | "extendTrial"
  | "endPilot"
  | "discount"
  | "terms"
  | "suspend"
  | "reactivate"
  | "cancelContract";

/**
 * O que a tela da plataforma oferece em cada situação efetiva. Espelha as recusas do banco
 * (platform_status_transition_invalid, platform_trial_extension_invalid): estender o teste só em
 * `trial`; encerrar o piloto só em `pilot`; reativar só a suspensa; encerrada não muda mais. O
 * banco confere de novo.
 */
export function subscriptionActionsFor(status: SubscriptionStatus): SubscriptionAction[] {
  switch (status) {
    case "pilot":
      return ["endPilot", "changePlan", "discount", "terms", "suspend", "cancelContract"];
    case "trial":
      return ["extendTrial", "changePlan", "discount", "terms", "suspend", "cancelContract"];
    case "active":
    case "past_due":
      return ["changePlan", "discount", "terms", "suspend", "cancelContract"];
    case "suspended":
      return ["reactivate", "changePlan", "discount", "terms", "cancelContract"];
    default:
      return [];
  }
}

/** Para onde o piloto pode ir (end_academy_pilot, p_to). */
export const PILOT_END_TARGETS = ["trial", "active"] as const;
export type PilotEndTarget = (typeof PILOT_END_TARGETS)[number];
export const PILOT_END_TARGET_LABELS: Record<PilotEndTarget, string> = {
  trial: "Em teste (com os dias padrão)",
  active: "Em dia (começa a cobrar)",
};

// ---------------------------------------------------------------------------- suspensão
export const SUSPENSION_REASONS = ["non_payment", "academy_request", "other"] as const;
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number];
export const SUSPENSION_REASON_LABELS: Record<SuspensionReason, string> = {
  non_payment: "Falta de pagamento",
  academy_request: "Pedido da academia",
  other: "Outro",
};

// ---------------------------------------------------------------------------- planos
export const PLAN_CODES = ["start", "pro", "elite"] as const;
export type PlanCode = (typeof PLAN_CODES)[number];
/** Nomes de catálogo (o nome de cada versão vem do banco; este é o padrão do seed). */
export const PLAN_CODE_LABELS: Record<PlanCode, string> = {
  start: "Belt Start",
  pro: "Belt Pro",
  elite: "Belt Elite",
};

export function isPlanCode(value: unknown): value is PlanCode {
  return typeof value === "string" && (PLAN_CODES as readonly string[]).includes(value);
}

/**
 * Recursos que um plano pode listar: SÓ o que existe hoje no app (plano, seção 3; regra do
 * BUSINESS e do CLAUDE.md: recurso planejado não aparece como incluso). Unidades, automações,
 * domínio personalizado e relatório de impacto NÃO estão aqui de propósito. É só exibição: nenhum
 * recurso é bloqueado por plano na 09a (D-S9-8).
 */
export const PLAN_FEATURES = [
  "students",
  "attendance",
  "graduation",
  "finance",
  "certificates",
  "portal",
  "site",
  "crm",
  "guardians",
  "results",
  "actions",
  "championships",
  "priority_support",
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number];

export const PLAN_FEATURE_LABELS: Record<PlanFeature, string> = {
  students: "Cadastro de alunos",
  attendance: "Turmas e frequência",
  graduation: "Graduação",
  finance: "Mensalidades (cobrança manual)",
  certificates: "Certificados",
  portal: "Portal do aluno",
  site: "Site da academia",
  crm: "Interessados (CRM)",
  guardians: "Responsáveis",
  results: "Resultados",
  actions: "Ações do dia",
  championships: "Campeonatos",
  priority_support: "Suporte prioritário",
};

export function isPlanFeature(value: unknown): value is PlanFeature {
  return typeof value === "string" && (PLAN_FEATURES as readonly string[]).includes(value);
}

/** Os recursos do banco que a tela pode mostrar: só os da lista fechada, na ordem dela. */
export function featuresForDisplay(features: readonly string[]): PlanFeature[] {
  return PLAN_FEATURES.filter((feature) => features.includes(feature));
}

export const PLAN_NAME_MAX = 40;
export const PLAN_NAME_MIN = 2;
/** Teto de sanidade para o preço digitado (R$ 100.000,00): evita erro de digitação de zeros. */
export const PLAN_PRICE_MAX_CENTS = 10_000_000;
export const STUDENT_LIMIT_MAX = 100_000;

// ---------------------------------------------------------------------------- faturas
export const PLATFORM_INVOICE_STATUSES = ["open", "partial", "paid", "cancelled"] as const;
export type PlatformInvoiceStatus = (typeof PLATFORM_INVOICE_STATUSES)[number];
export const PLATFORM_INVOICE_STATUS_LABELS: Record<PlatformInvoiceStatus, string> = {
  open: "Em aberto",
  partial: "Paga em parte",
  paid: "Paga",
  cancelled: "Cancelada",
};
/** Rótulo extra quando a fatura em aberto (ou paga em parte) já passou do vencimento. */
export const PLATFORM_INVOICE_OVERDUE_LABEL = "Vencida";

/** O que ainda falta pagar (0 para paga ou cancelada; nunca negativo). */
export function invoiceBalanceCents(
  status: PlatformInvoiceStatus,
  amountCents: number,
  paidCents: number,
): number {
  if (status === "paid" || status === "cancelled") return 0;
  return Math.max(0, amountCents - paidCents);
}

/** Em aberto (ou paga em parte) e o vencimento já passou (hoje em São Paulo). */
export function isPlatformInvoiceOverdue(
  status: PlatformInvoiceStatus,
  dueOn: string,
  today: string = billingToday(),
): boolean {
  return (status === "open" || status === "partial") && dueOn < today;
}

export function platformInvoiceTone(
  status: PlatformInvoiceStatus,
  dueOn: string,
  today: string = billingToday(),
): BillingTone {
  if (status === "paid") return "success";
  if (status === "cancelled") return "neutral";
  if (isPlatformInvoiceOverdue(status, dueOn, today)) return "danger";
  return status === "partial" ? "warning" : "info";
}

/** Rótulo da fatura na lista: "Vencida" quando passou do vencimento sem quitar. */
export function platformInvoiceLabel(
  status: PlatformInvoiceStatus,
  dueOn: string,
  today: string = billingToday(),
): string {
  if (isPlatformInvoiceOverdue(status, dueOn, today)) return PLATFORM_INVOICE_OVERDUE_LABEL;
  return PLATFORM_INVOICE_STATUS_LABELS[status];
}

/** Cancelar a fatura: só sem pagamento válido (platform_invoice_has_payments) e não cancelada. */
export function canCancelPlatformInvoice(
  status: PlatformInvoiceStatus,
  validPaymentsCount: number,
): boolean {
  return status !== "cancelled" && validPaymentsCount === 0;
}

/** Registrar pagamento: só fatura em aberto ou paga em parte. */
export function canRecordPlatformPayment(status: PlatformInvoiceStatus): boolean {
  return status === "open" || status === "partial";
}

// ---------------------------------------------------------------------------- pagamentos
export const PLATFORM_PAYMENT_METHODS = ["pix", "transfer", "boleto", "other"] as const;
export type PlatformPaymentMethod = (typeof PLATFORM_PAYMENT_METHODS)[number];
export const PLATFORM_PAYMENT_METHOD_LABELS: Record<PlatformPaymentMethod, string> = {
  pix: "Pix",
  transfer: "Transferência",
  boleto: "Boleto",
  other: "Outro",
};
export const PAYMENT_REFERENCE_MAX = 80;

// ---------------------------------------------------------------------------- eventos
export const SUBSCRIPTION_EVENT_KINDS = [
  "status_change",
  "plan_change",
  "trial_extended",
  "discount_set",
  "terms_changed",
  "invoice_generated",
  "invoice_cancelled",
  "payment_recorded",
  "payment_voided",
] as const;
export type SubscriptionEventKind = (typeof SUBSCRIPTION_EVENT_KINDS)[number];
export const SUBSCRIPTION_EVENT_LABELS: Record<SubscriptionEventKind, string> = {
  status_change: "Mudou a situação",
  plan_change: "Mudou o plano",
  trial_extended: "Estendeu o teste",
  discount_set: "Mudou o desconto",
  terms_changed: "Mudou vencimento e carência",
  invoice_generated: "Gerou fatura",
  invoice_cancelled: "Cancelou fatura",
  payment_recorded: "Registrou pagamento",
  payment_voided: "Cancelou pagamento",
};

// ---------------------------------------------------------------------------- faixa de aviso
/**
 * Tipos de academy_billing_banner. `suspended` e `cancelled` para toda a equipe; os outros só para
 * o dono (o banco filtra).
 */
export const BANNER_KINDS = [
  "suspended",
  "cancelled",
  "past_due",
  "trial_ending",
  "over_limit",
] as const;
export type BannerKind = (typeof BANNER_KINDS)[number];

/** Textos da faixa (sem travessão). `daysLeft` só pesa em `trial_ending`. */
export function bannerText(kind: BannerKind, daysLeft: number | null = null): string {
  switch (kind) {
    case "suspended":
      return "Academia suspensa: somente leitura";
    case "cancelled":
      return "Contrato encerrado: somente leitura";
    case "past_due":
      return "Fatura vencida";
    case "over_limit":
      return "Acima do limite do plano";
    case "trial_ending":
      return `Em teste: ${trialDaysLeftLabel(daysLeft ?? 0)}`;
  }
}

/** A faixa leva o dono para a assinatura? (as de somente leitura não têm ação para ele fazer). */
export function bannerLinksToSubscription(kind: BannerKind): boolean {
  return kind === "past_due" || kind === "trial_ending" || kind === "over_limit";
}

/** Ordem de importância quando vierem várias linhas (a mais grave primeiro). */
export function sortBanners<T extends { kind: BannerKind }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => BANNER_KINDS.indexOf(a.kind) - BANNER_KINDS.indexOf(b.kind));
}

// ---------------------------------------------------------------------------- limites dos campos
export const REASON_MIN = 3;
export const REASON_MAX = 300;
export const NOTES_MAX = 300;
export const TRIAL_EXTENSION_MIN = 1;
export const TRIAL_EXTENSION_MAX = 30;
export const DUE_DAY_MIN = 1;
export const DUE_DAY_MAX = 28;
export const GRACE_DAYS_MIN = 0;
export const GRACE_DAYS_MAX = 30;
export const DEFAULT_TRIAL_DAYS_MIN = 1;
export const DEFAULT_TRIAL_DAYS_MAX = 90;
export const DISCOUNT_PERCENT_MIN = 1;
export const DISCOUNT_PERCENT_MAX = 100;
export const PAYMENT_INSTRUCTIONS_MAX = 1000;
export const SUPPORT_CONTACT_MAX = 200;

/**
 * Caracteres recusados nos textos da cobrança: controle (fora a quebra de linha, conferida à
 * parte), formatação invisível e troca de direção do texto.
 */
const UNSAFE_CHARS =
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;

export function hasUnsafeBillingChars(text: string): boolean {
  return UNSAFE_CHARS.test(text);
}

// ---------------------------------------------------------------------------- datas
/** O fuso da cobrança da BeltFlow (D-S9-12): sempre São Paulo, não o da academia. */
export const BILLING_TIME_ZONE = "America/Sao_Paulo";

/** Hoje (AAAA-MM-DD) em São Paulo. */
export function billingToday(now: Date = new Date()): string {
  return todayIn(BILLING_TIME_ZONE, now);
}

/** Competência (AAAA-MM-01) de uma data AAAA-MM-DD. */
export function periodOf(isoDate: string): string {
  return competenceOf(isoDate);
}

/** A competência de hoje em São Paulo. */
export function currentPeriod(now: Date = new Date()): string {
  return periodOf(billingToday(now));
}

export function isPeriod(value: unknown): value is string {
  return isCompetence(value);
}

/** Competência deslocada em meses (aceita negativo). */
export function addPeriods(period: string, months: number): string {
  return addMonths(period, months);
}

/** "2027-03-01" → "março de 2027". */
export function formatPeriod(period: string): string {
  return formatCompetence(period);
}

/** "2027-03-14" → "14/03/2027". */
export function formatBillingDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

// ---------------------------------------------------------------------------- formatação
/** 15 → "15%". */
export function formatPercent(percent: number): string {
  return `${percent}%`;
}

export type SubscriptionDiscount = {
  cents: number | null;
  percent: number | null;
  /** AAAA-MM-DD. */
  until: string | null;
};

/** Há desconto cadastrado (fixo ou percentual)? */
export function hasDiscount(discount: SubscriptionDiscount): boolean {
  return (discount.cents ?? 0) > 0 || (discount.percent ?? 0) > 0;
}

/** "R$ 20,00 até 31/03/2027", "15% até 31/03/2027" ou "Sem desconto". */
export function discountLabel(discount: SubscriptionDiscount): string {
  if (!hasDiscount(discount)) return "Sem desconto";
  const value =
    (discount.percent ?? 0) > 0
      ? formatPercent(discount.percent ?? 0)
      : formatBRL(discount.cents ?? 0);
  return discount.until ? `${value} até ${formatBillingDate(discount.until)}` : value;
}

/**
 * O preço com o desconto, para exibir (o valor da fatura é sempre o do banco). Percentual arredonda
 * ao centavo; nunca fica negativo.
 */
export function discountedPriceCents(priceCents: number, discount: SubscriptionDiscount): number {
  const off =
    (discount.percent ?? 0) > 0
      ? Math.round((priceCents * (discount.percent ?? 0)) / 100)
      : (discount.cents ?? 0);
  return Math.max(0, priceCents - off);
}

/** "12 de 50 alunos ativos" (singular quando o limite é 1). */
export function studentUsageLabel(activeStudents: number, studentLimit: number): string {
  const noun = studentLimit === 1 ? "aluno ativo" : "alunos ativos";
  return `${activeStudents} de ${studentLimit} ${noun}`;
}

/** Passou do limite de alunos ativos do plano? Só aviso: ninguém é desativado (D-S9-7). */
export function isOverStudentLimit(activeStudents: number, studentLimit: number): boolean {
  return activeStudents > studentLimit;
}

/** "falta 1 dia", "faltam 5 dias", "termina hoje". */
export function trialDaysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "termina hoje";
  return daysLeft === 1 ? "falta 1 dia" : `faltam ${daysLeft} dias`;
}

/** MRR anualizado (exibido como "anualizado", nunca como receita recebida). */
export function annualizedCents(mrrCents: number): number {
  return mrrCents * 12;
}

// ---------------------------------------------------------------------------- caminhos
export const PLATFORM_ACADEMIES_PATH = "/platform/academies";
export const PLATFORM_PLANS_PATH = "/platform/plans";
export const PLATFORM_BILLING_SETTINGS_PATH = "/platform/billing-settings";

export function platformSubscriptionPath(slug: string): string {
  return `/platform/academies/${slug}/subscription`;
}

export function academySubscriptionPath(slug: string): string {
  return `/app/${slug}/settings/subscription`;
}

// ---------------------------------------------------------------------------- histórico
/**
 * Os valores de antes e depois de `platform_subscription_events` vêm do banco como texto curto
 * ("2027-01", "6990", "Belt Start v1 (7990)", "500 centavos até 2027-03-01", "dia 5, carência 5").
 * Esta função os transforma em texto de gente: competência por extenso, dinheiro em reais e
 * datas no formato brasileiro. Nunca mostra centavos crus.
 */
export function describeEventValue(kind: SubscriptionEventKind, value: string | null): string | null {
  if (value === null || value.trim() === "") return null;
  const v = value.trim();
  if (v === "cancelled" && kind === "invoice_cancelled") return "cancelada";
  if (isSubscriptionStatus(v)) return SUBSCRIPTION_STATUS_LABELS[v];
  const period = (ym: string) => formatPeriod(`${ym}-01`);
  if (/^\d{4}-\d{2}$/.test(v)) return `fatura de ${period(v)}`;
  if ((kind === "payment_recorded" || kind === "payment_voided") && /^\d+$/.test(v)) {
    return formatBRL(Number(v));
  }
  return v
    .replace(/(\d+) centavos/g, (_, c: string) => formatBRL(Number(c)))
    .replace(/\((\d+)\)/g, (_, c: string) => `(${formatBRL(Number(c))})`)
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (_, d: string) => formatBillingDate(d))
    .replace(/^(\d{4}-\d{2})\b/, (_, ym: string) => `fatura de ${period(ym)}`)
    .replace(/^dia (\d+), carência (\d+)$/, "vencimento dia $1, carência de $2 dias");
}
