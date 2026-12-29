import { addMonths, competenceOf, formatCompetence, isCompetence } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText, parseBRLToCents } from "@/lib/finance/money";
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
//   Piloto            hasInvoiceBlockingPilot, pilotUntilMax, isPilotDatePassed, pilotDateText
//                     (a equipe BeltFlow), ownerPilotText (o dono)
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
  | "startPilot"
  | "changePilotDate"
  | "endPilot"
  | "discount"
  | "terms"
  | "suspend"
  | "reactivate"
  | "cancelContract";

/**
 * O que a tela da plataforma oferece em cada situação efetiva. Espelha as recusas do banco
 * (platform_status_transition_invalid, platform_trial_extension_invalid): estender o teste só em
 * `trial`; pôr em piloto só em `trial` e `active` (a atrasada tem fatura, e piloto não convive com
 * fatura); mudar a data e encerrar o piloto só em `pilot`; reativar só a suspensa; encerrada não
 * muda mais. O banco confere de novo.
 */
export function subscriptionActionsFor(status: SubscriptionStatus): SubscriptionAction[] {
  switch (status) {
    case "pilot":
      return [
        "endPilot",
        "changePilotDate",
        "changePlan",
        "discount",
        "terms",
        "suspend",
        "cancelContract",
      ];
    case "trial":
      return [
        "extendTrial",
        "startPilot",
        "changePlan",
        "discount",
        "terms",
        "suspend",
        "cancelContract",
      ];
    case "active":
      return ["startPilot", "changePlan", "discount", "terms", "suspend", "cancelContract"];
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

/**
 * A academia já tem fatura que impede o piloto (platform_pilot_has_invoices)? Qualquer uma que não
 * esteja cancelada, paga inclusive: piloto é sem cobrança.
 */
export function hasInvoiceBlockingPilot(
  invoices: readonly { status: PlatformInvoiceStatus }[],
  /** O teste ainda vale: a fatura sem pagamento é cancelada junto, e só a que tem pagamento impede. */
  inTrial = false,
): boolean {
  return invoices.some((inv) => inv.status !== "cancelled" && !(inTrial && inv.status === "open"));
}

/**
 * A academia tem fatura paga em parte? Estender o teste (extend_trial) adia ou cancela a fatura em
 * aberto, mas não mexe na que já recebeu pagamento: ela pode vencer dentro do teste estendido.
 */
export function hasPartialInvoice(invoices: readonly { status: PlatformInvoiceStatus }[]): boolean {
  return invoices.some((inv) => inv.status === "partial");
}

/** A última data que o banco aceita para o fim do piloto: hoje mais um ano (29/02 vira 28/02). */
export function pilotUntilMax(today: string): string {
  const next = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  return next.endsWith("-02-29") ? `${next.slice(0, 8)}28` : next;
}

/**
 * A data combinada do piloto já passou? O último dia ainda é piloto. A data é só um lembrete: o
 * piloto não termina sozinho, então, passada, vira algo para a equipe BeltFlow resolver. Só vale
 * para quem está em piloto (encerrar o piloto não apaga a data).
 */
export function isPilotDatePassed(
  pilotUntil: string | null,
  today: string = billingToday(),
): boolean {
  return pilotUntil !== null && pilotUntil < today;
}

/**
 * O fim do piloto para a equipe BeltFlow, depois da palavra "Piloto": "até 10/04/2027", "sem data de
 * fim" ou, passada a data, o que fazer.
 */
export function pilotDateText(pilotUntil: string | null, today: string = billingToday()): string {
  if (pilotUntil === null) return "sem data de fim";
  const until = `até ${formatBillingDate(pilotUntil)}`;
  return isPilotDatePassed(pilotUntil, today)
    ? `${until}: a data já passou. Encerre o piloto ou mude a data.`
    : until;
}

/** O piloto para o dono da academia: passada a data, continua sem cobrança até alguém encerrar. */
export function ownerPilotText(pilotUntil: string | null, today: string = billingToday()): string {
  if (pilotUntil === null) return "Sem cobrança durante o piloto";
  const date = formatBillingDate(pilotUntil);
  return isPilotDatePassed(pilotUntil, today)
    ? `Sem cobrança enquanto durar o piloto (o fim combinado era ${date})`
    : `Sem cobrança até ${date}`;
}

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

/** A fatura ainda tem algo a pagar (em aberto ou paga em parte)? */
export function isOpenPlatformInvoice(status: PlatformInvoiceStatus): boolean {
  return status === "open" || status === "partial";
}

export type OpenInvoicesSummary = {
  /** Soma do que falta pagar nas faturas em aberto e pagas em parte (centavos). */
  totalCents: number;
  count: number;
  /** A em aberto de vencimento mais antigo. */
  oldest: { period: string; dueOn: string } | null;
};

/**
 * O resumo do que está em aberto (UX-M3), a partir das faturas: total, quantas e a de vencimento
 * mais antigo. Nunca soma fatura paga ou cancelada.
 */
export function openInvoicesSummary(
  invoices: readonly {
    status: PlatformInvoiceStatus;
    amountCents: number;
    paidCents: number;
    period: string;
    dueOn: string;
  }[],
): OpenInvoicesSummary {
  let totalCents = 0;
  let count = 0;
  let oldest: OpenInvoicesSummary["oldest"] = null;
  for (const inv of invoices) {
    if (!isOpenPlatformInvoice(inv.status)) continue;
    const balance = invoiceBalanceCents(inv.status, inv.amountCents, inv.paidCents);
    if (balance <= 0) continue;
    totalCents += balance;
    count += 1;
    if (oldest === null || inv.dueOn < oldest.dueOn)
      oldest = { period: inv.period, dueOn: inv.dueOn };
  }
  return { totalCents, count, oldest };
}

/**
 * A frase do resumo: "Em aberto: R$ 71,91, fatura de dezembro de 2026, venceu em 12/12/2026." ou,
 * com várias, "Em aberto: R$ 151,81 em 2 faturas; a mais antiga venceu em 12/12/2026.". null:
 * nada em aberto.
 */
export function openInvoicesSentence(
  summary: OpenInvoicesSummary,
  today: string = billingToday(),
): string | null {
  if (summary.count === 0 || summary.oldest === null) return null;
  const { dueOn, period } = summary.oldest;
  const when =
    dueOn < today
      ? `venceu em ${formatBillingDate(dueOn)}`
      : `vence em ${formatBillingDate(dueOn)}`;
  if (summary.count === 1)
    return `Em aberto: ${formatBRL(summary.totalCents)}, fatura de ${formatPeriod(period)}, ${when}.`;
  return `Em aberto: ${formatBRL(summary.totalCents)} em ${summary.count} faturas; a mais antiga ${when}.`;
}

/**
 * A plataforma pode gerar fatura para esta academia (UX-M7)? Em dia e atrasada, e também em teste:
 * a academia em teste já fatura nas competências depois do fim do teste, e a prévia da folha diz,
 * antes de gravar, se o mês escolhido gera alguma coisa. Piloto, suspensa e encerrada nunca geram:
 * o botão nem aparece.
 */
export function canGeneratePlatformInvoice(status: SubscriptionStatus): boolean {
  return status === "active" || status === "past_due" || status === "trial";
}

/** Cancelar a fatura: só sem pagamento válido (platform_invoice_has_payments) e não cancelada. */
export function canCancelPlatformInvoice(
  status: PlatformInvoiceStatus,
  validPaymentsCount: number,
): boolean {
  return status !== "cancelled" && validPaymentsCount === 0;
}

/**
 * O que a confirmação de "Cancelar a fatura" diz sobre cobrar o mês depois: o banco gera fatura só do
 * mês passado ao mês que vem (private.platform_check_period).
 */
export function cancelInvoiceNote(period: string, today: string): string {
  const current = competenceOf(today);
  return period >= addMonths(current, -1) && period <= addMonths(current, 1)
    ? "Não dá para desfazer: para cobrar este mês depois, gere a fatura de novo."
    : "Não dá para desfazer, e este mês não poderá mais ser cobrado: ele está fora dos meses em que dá para gerar fatura.";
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

// ---------------------------------------------------------------------------- personalização (21c)
/**
 * A cobrança única da personalização do aplicativo, como o banco a vê (private.platform_customization): dá para lançar, espera
 * a próxima fatura, está numa fatura, já foi paga (no todo ou em parte) ou não se aplica (piloto e os outros planos).
 */
export const CUSTOMIZATION_STATES = [
  "available",
  "pending",
  "invoiced",
  "paid",
  "unavailable",
] as const;
export type CustomizationState = (typeof CUSTOMIZATION_STATES)[number];
export type Customization = {
  state: CustomizationState;
  /** Do banco: a tela nunca escreve o valor. */
  amountCents: number;
  /** AAAA-MM-01 da fatura em que está. */
  period: string | null;
  /** A fatura que receberia a linha agora. null: ela esperaria a próxima. */
  targetPeriod: string | null;
  /** O último e-mail daquela fatura que já saiu, com o valor sem a linha. */
  targetEmail: InvoiceEmailKind | null;
};

/** O que a folha de lançar diz: onde a linha entra, e se o dono já recebeu a fatura com outro valor. */
export function customizationTargetText({ targetPeriod, targetEmail }: Customization): {
  text: string;
  warning: string | null;
} {
  if (!targetPeriod)
    return {
      text: "Não há fatura em aberto, sem pagamento e no prazo: ela espera a próxima.",
      warning: null,
    };
  const month = formatPeriod(targetPeriod);
  return {
    text: `Entra na fatura de ${month}, que já existe.`,
    warning:
      targetEmail === null
        ? null
        : targetEmail === "new_invoice"
          ? `O dono já recebeu a fatura de ${month} por e-mail, com o valor de antes. O e-mail de 2 dias antes do vencimento leva o valor novo, mas avise o dono agora.`
          : `Os e-mails da fatura de ${month} já saíram com o valor de antes, e não sai outro antes do vencimento. Avise o dono você mesmo.`,
  };
}

/** A linha "Personalização do aplicativo" da tela da equipe. null: a tela não mostra nada. */
export function customizationText({ state, amountCents, period }: Customization): string | null {
  const amount = formatBRL(amountCents);
  const where = period ? `na fatura de ${formatPeriod(period)}` : "numa fatura";
  switch (state) {
    case "available":
      return `Não lançada (${amount}, uma vez só)`;
    case "pending":
      return `${amount}, espera a próxima fatura`;
    case "invoiced":
      return `${amount} ${where}`;
    case "paid":
      return `${amount} ${where}, já paga no todo ou em parte`;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------- e-mails de cobrança (21c)
/** Os e-mails ao dono da academia (CHECK de platform_invoice_emails). */
export const INVOICE_EMAIL_KINDS = ["new_invoice", "due_soon", "overdue"] as const;
export type InvoiceEmailKind = (typeof INVOICE_EMAIL_KINDS)[number];

// ---------------------------------------------------------------------------- geração automática (21c)
export const INVOICE_RUN_STATES = ["never", "ok", "failed", "late"] as const;
export type InvoiceRunStatus = {
  state: (typeof INVOICE_RUN_STATES)[number];
  ranAt: string | null;
  createdCount: number | null;
  /** O código do erro do banco, para a equipe procurar. */
  errorCode: string | null;
  lastOkAt: string | null;
  /** O agendamento existe na nuvem? null: não deu para saber. */
  scheduled: boolean | null;
};

const runMoment = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** O que a Plataforma diz da geração automática, e se pede atenção. */
export function invoiceRunText(run: InvoiceRunStatus): { text: string; warning: boolean } {
  const moment = (at: string | null) => (at ? runMoment.format(new Date(at)) : "");
  const when = moment(run.ranAt);
  const lastOk = run.lastOkAt ? ` A última que deu certo foi em ${moment(run.lastOkAt)}.` : "";
  const byHand = "Enquanto isso, use “Gerar faturas do mês”.";
  if (run.state === "never") {
    if (run.scheduled === true)
      return {
        text: "A geração automática está ligada e ainda não rodou. Ela roda todo dia, às 5h.",
        warning: false,
      };
    return run.scheduled === false
      ? {
          text: "A geração automática ainda não foi ligada: as faturas saem pelo botão.",
          warning: false,
        }
      : {
          text: "A geração automática ainda não rodou. Se ela já foi ligada, veja o agendamento.",
          warning: false,
        };
  }
  if (run.state === "late")
    return {
      text:
        run.scheduled === false
          ? `A geração automática está desligada: não há agendamento. A última rodada foi em ${when}. Use “Gerar faturas do mês”.`
          : `A rotina não roda desde ${when}. Ela deveria rodar todo dia, às 5h. ${byHand}`,
      warning: true,
    };
  if (run.state === "failed")
    return {
      text: `A última rodada, em ${when}, falhou${run.errorCode ? ` (código ${run.errorCode})` : ""} e não gerou nada.${lastOk} A próxima é às 5h. ${byHand}`,
      warning: true,
    };
  const n = run.createdCount ?? 0;
  const made = n === 0 ? "nenhuma fatura" : n === 1 ? "1 fatura" : `${n} faturas`;
  return {
    text: `Última rodada em ${when}: ${made}. Cada fatura sai 7 dias antes de vencer.`,
    warning: false,
  };
}

/** Um mês sem fatura que a rotina não gera sozinha (platform_missing_invoices). */
export const MISSING_INVOICE_REASONS = ["past", "short"] as const;
export type MissingInvoice = {
  academyId: string;
  name: string;
  slug: string;
  period: string;
  dueOn: string;
  reason: (typeof MISSING_INVOICE_REASONS)[number];
};

/** "janeiro de 2027: o vencimento, 10/01/2027, já passou". */
export function missingInvoiceText({ period, dueOn, reason }: MissingInvoice): string {
  return reason === "past"
    ? `${formatPeriod(period)}: o vencimento, ${formatBillingDate(dueOn)}, já passou`
    : `${formatPeriod(period)}: vence em ${formatBillingDate(dueOn)}, perto demais para a rotina gerar`;
}

/** A página da academia, com o mês já escolhido em "Gerar fatura". */
export function generateInvoicePath(slug: string, period: string): string {
  return `${platformSubscriptionPath(slug)}?mes=${period.slice(0, 7)}#faturas`;
}

/** O mês da URL, se dá para gerar fatura nele (do anterior ao próximo); senão, o de hoje. */
export function monthToGenerate(raw: unknown, today: string): string {
  const current = periodOf(today);
  const ok = [-1, 0, 1].map((n) => addPeriods(current, n).slice(0, 7));
  return typeof raw === "string" && ok.includes(raw) ? raw : current.slice(0, 7);
}

// ---------------------------------------------------------------------------- encerrar e mudar o vencimento (21c)
export type EndingInvoices = {
  /** O teste ainda vale: quem desiste não deve a fatura sem pagamento, e o banco a cancela. */
  inTrial: boolean;
  /** Em aberto, sem nenhum pagamento. */
  unpaid: { count: number; cents: number };
  /** Pagas em parte: nunca são canceladas junto. */
  partial: { count: number; openCents: number; paidCents: number };
  /** Tudo o que já entrou, também nas faturas pagas inteiras. */
  paidCents: number;
};

/** O que acontece com as faturas se o contrato for encerrado agora (o banco confere de novo). */
export function endingInvoices(
  subscription: { storedStatus: StoredSubscriptionStatus; trialEndsOn: string | null },
  invoices: readonly { status: PlatformInvoiceStatus; amountCents: number; paidCents: number }[],
  today: string,
): EndingInvoices {
  const unpaid = invoices.filter((i) => i.status === "open");
  const partial = invoices.filter((i) => i.status === "partial");
  const live = invoices.filter((i) => i.status !== "cancelled");
  const sum = (list: typeof unpaid, of: (i: (typeof unpaid)[number]) => number) =>
    list.reduce((total, i) => total + of(i), 0);
  return {
    inTrial:
      (subscription.storedStatus === "trial" || subscription.storedStatus === "suspended") &&
      subscription.trialEndsOn !== null &&
      subscription.trialEndsOn >= today,
    unpaid: { count: unpaid.length, cents: sum(unpaid, (i) => i.amountCents) },
    partial: {
      count: partial.length,
      openCents: sum(partial, (i) => i.amountCents - i.paidCents),
      paidCents: sum(partial, (i) => i.paidCents),
    },
    paidCents: sum(live, (i) => i.paidCents),
  };
}

/** As frases da confirmação de encerrar. `cancelUnpaid`: a equipe marcou para cancelar as sem pagamento. */
export function endingInvoicesText(e: EndingInvoices, cancelUnpaid: boolean): string[] {
  const out: string[] = [];
  const n = (count: number) => (count === 1 ? "1 fatura" : `${count} faturas`);
  if (e.unpaid.count > 0) {
    const total = formatBRL(e.unpaid.cents);
    if (e.inTrial)
      out.push(
        `O teste ainda vale: ${n(e.unpaid.count)} sem pagamento (${total}) ${e.unpaid.count === 1 ? "é cancelada" : "são canceladas"} junto, e nada é cobrado.`,
      );
    else if (cancelUnpaid)
      out.push(
        `${n(e.unpaid.count)} sem pagamento (${total}) ${e.unpaid.count === 1 ? "é cancelada" : "são canceladas"} junto.`,
      );
    else
      out.push(
        `${e.unpaid.count === 1 ? "Fica" : "Ficam"} ${n(e.unpaid.count)} em aberto, sem pagamento: ${total}.`,
      );
  }
  if (e.partial.count > 0 && e.inTrial)
    out.push(
      `${n(e.partial.count)} com pagamento em parte não ${e.partial.count === 1 ? "é cancelada" : "são canceladas"}: ${formatBRL(e.partial.openCents)} em aberto.`,
    );
  else if (e.partial.count > 0)
    out.push(
      `${n(e.partial.count)} com pagamento em parte não ${e.partial.count === 1 ? "é cancelada" : "são canceladas"}: ${formatBRL(e.partial.paidCents)} já ${e.partial.count === 1 ? "pagos" : "pagos no total"}, ${formatBRL(e.partial.openCents)} em aberto. Combine com o dono o que fazer.`,
    );
  if (out.length === 0) out.push("Não há fatura em aberto.");
  if (e.inTrial && e.paidCents > 0)
    out.push(
      `Esta academia pagou ${formatBRL(e.paidCents)} durante o teste. O app não devolve dinheiro: combine a devolução com o dono.`,
    );
  return out;
}

/** Um dia de vencimento possível, e o que ele faz com as próximas faturas (platform_due_day_outlook). */
export type DueDayOutlook = {
  dueDay: number;
  nextPeriod: string | null;
  nextDueOn: string | null;
  /** O mês que ficaria sem fatura automática. */
  missingPeriod: string | null;
  /** Mantendo o dia de hoje naquele mês, quando ele venceria. null: também já não dá. */
  keptDueOn: string | null;
};

export function dueDayText(o: DueDayOutlook): { next: string; missing: string | null } {
  return {
    next:
      o.nextPeriod && o.nextDueOn
        ? `Próxima fatura: ${formatPeriod(o.nextPeriod)}, com vencimento em ${formatBillingDate(o.nextDueOn)}.`
        : "Sem próxima fatura: a academia não está sendo cobrada.",
    missing: o.missingPeriod
      ? `Com esse dia, ${formatPeriod(o.missingPeriod)} fica sem fatura automática.`
      : null,
  };
}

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
  "extra_added",
  "extra_removed",
  "trial_payment",
  "invoice_emails_set",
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
  extra_added: "Lançou a personalização",
  extra_removed: "Retirou a personalização",
  trial_payment: "Pagou durante o teste e desistiu",
  invoice_emails_set: "Mudou os e-mails de cobrança",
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

/**
 * A faixa leva o dono para a assinatura? Todas levam (UX-A3): na suspensa e na encerrada, direto
 * para "Como pagar", que é o caminho de volta.
 */
export function bannerLinksToSubscription(kind: BannerKind): boolean {
  return BANNER_KINDS.includes(kind);
}

/** O texto e a âncora do link da faixa para o dono. */
export function bannerLink(kind: BannerKind): { label: string; hash: string } {
  return kind === "suspended" || kind === "cancelled" || kind === "past_due"
    ? { label: "Como pagar", hash: "#como-pagar" }
    : { label: "Ver assinatura", hash: "" };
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

/** "12 de 50", para a linha que já se chama "Alunos ativos" (UX-B5). */
export function studentUsageShort(activeStudents: number, studentLimit: number): string {
  return `${activeStudents} de ${studentLimit}`;
}

/** "12 de 50 alunos ativos" (singular quando o limite é 1). */
export function studentUsageLabel(activeStudents: number, studentLimit: number): string {
  const noun = studentLimit === 1 ? "aluno ativo" : "alunos ativos";
  return `${activeStudents} de ${studentLimit} ${noun}`;
}

/**
 * Passou do limite de alunos ativos do plano? Só aviso: ninguém é desativado (D-S9-7). No piloto o
 * limite não vale, como na faixa do dono (academy_billing_banner).
 */
export function isOverStudentLimit(
  activeStudents: number,
  studentLimit: number,
  status: SubscriptionStatus | null = null,
): boolean {
  return status !== "pilot" && activeStudents > studentLimit;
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

/** Quantos dias entre duas datas AAAA-MM-DD (b − a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round(
    (Date.UTC(by ?? 0, (bm ?? 1) - 1, bd ?? 1) - Date.UTC(ay ?? 0, (am ?? 1) - 1, ad ?? 1)) /
      86_400_000,
  );
}

/**
 * O vencimento da lista de academias (UX-M2): "Venceu em 30/11/2026 (há 20 dias)" quando já
 * passou, "Vence hoje" ou a data. `label` é o rótulo da linha.
 */
export function dueOnDisplay(
  dueOn: string | null,
  today: string = billingToday(),
): { label: string; value: string; overdue: boolean } {
  if (dueOn === null) return { label: "Próximo vencimento", value: "Nenhum", overdue: false };
  if (dueOn < today) {
    const days = daysBetween(dueOn, today);
    return {
      label: "Vencimento em aberto",
      value: `Venceu em ${formatBillingDate(dueOn)} (há ${days === 1 ? "1 dia" : `${days} dias`})`,
      overdue: true,
    };
  }
  if (dueOn === today) return { label: "Próximo vencimento", value: "Vence hoje", overdue: false };
  return { label: "Próximo vencimento", value: formatBillingDate(dueOn), overdue: false };
}

/**
 * Ordem da lista da plataforma (UX-M2): o que pede uma ação primeiro. Atrasadas, suspensas e pilotos
 * com a data já passada; o resto na ordem do banco.
 */
export function sortForCollection<
  T extends { effectiveStatus: SubscriptionStatus; pilotUntil?: string | null },
>(rows: readonly T[], today: string = billingToday()): T[] {
  const rank = (row: T) => {
    if (row.effectiveStatus === "past_due") return 0;
    if (row.effectiveStatus === "suspended") return 1;
    if (row.effectiveStatus === "pilot" && isPilotDatePassed(row.pilotUntil ?? null, today))
      return 2;
    return 3;
  };
  return [...rows].sort((a, b) => rank(a) - rank(b));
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
 * O motivo de um evento como texto de gente (UX-M1): a suspensão gravava o código do motivo na
 * frente da nota ("non_payment: Sem resposta aos contatos"); aqui o código vira o rótulo ("Falta de
 * pagamento: Sem resposta aos contatos"). Os outros motivos passam como vieram.
 */
export function describeEventReason(reason: string | null): string | null {
  if (reason === null || reason.trim() === "") return null;
  const v = reason.trim();
  for (const code of SUSPENSION_REASONS) {
    if (v === code) return SUSPENSION_REASON_LABELS[code];
    if (v.startsWith(`${code}:`)) {
      const note = v.slice(code.length + 1).trim();
      return note ? `${SUSPENSION_REASON_LABELS[code]}: ${note}` : SUSPENSION_REASON_LABELS[code];
    }
  }
  return v;
}

/**
 * Os valores de antes e depois de `platform_subscription_events` vêm do banco como texto curto
 * ("2027-01", "6990", "Belt Start v1 (7990)", "500 centavos até 2027-03-01", "dia 5, carência 5").
 * Esta função os transforma em texto de gente: competência por extenso, dinheiro em reais e
 * datas no formato brasileiro. Nunca mostra centavos crus.
 */
export function describeEventValue(
  kind: SubscriptionEventKind,
  value: string | null,
): string | null {
  if (value === null || value.trim() === "") return null;
  const v = value.trim();
  if (v === "cancelled" && kind === "invoice_cancelled") return "cancelada";
  if (isSubscriptionStatus(v)) return SUBSCRIPTION_STATUS_LABELS[v];
  const period = (ym: string) => formatPeriod(`${ym}-01`);
  if (/^\d{4}-\d{2}$/.test(v)) return `fatura de ${period(v)}`;
  if (
    (kind === "payment_recorded" || kind === "payment_voided" || kind === "trial_payment") &&
    /^\d+$/.test(v)
  ) {
    return formatBRLInText(Number(v));
  }
  return v
    .replace(/(\d+) centavos/g, (_, c: string) => formatBRLInText(Number(c)))
    .replace(/\((\d+)\)/g, (_, c: string) => `(${formatBRLInText(Number(c))})`)
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (_, d: string) => formatBillingDate(d))
    .replace(/^(\d{4}-\d{2})\b/, (_, ym: string) => `fatura de ${period(ym)}`)
    .replace(/^dia (\d+), carência (\d+)$/, "vencimento dia $1, carência de $2 dias");
}
