import { discountCents } from "@/lib/finance/money";
import type { Database } from "@/types/database";

// Regras do financeiro (Sprint 05) que a tela e o DAL usam, sem dependência de servidor (testadas
// em tests/unit/finance-domain.test.ts). O banco continua sendo a fonte: aqui só se calcula o que
// é derivado (vencida, saldo, competência) com as mesmas regras da migration
// supabase/migrations/20261223000100_finance.sql.

type Enums = Database["public"]["Enums"];
export type InvoiceStatus = Enums["invoice_status"];
export type DiscountKind = Enums["discount_kind"];
export type PaymentMethod = Enums["payment_method"];

/** Situação mostrada na tela: a do banco, ou "overdue" quando está em aberto e já venceu. */
export type InvoiceDisplayStatus = InvoiceStatus | "overdue";

/**
 * Filtro da lista de mensalidades:
 * - all: todas, inclusive as canceladas;
 * - pending: em aberto ou parcial (vencidas ou não), o que ainda falta receber;
 * - overdue: em aberto ou parcial com vencimento antes de hoje (fuso da academia);
 * - open / partial / paid / cancelled: a situação guardada no banco.
 */
export const INVOICE_FILTERS = [
  "all",
  "pending",
  "overdue",
  "open",
  "partial",
  "paid",
  "cancelled",
] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

export function isInvoiceFilter(value: unknown): value is InvoiceFilter {
  return typeof value === "string" && (INVOICE_FILTERS as readonly string[]).includes(value);
}

export const INVOICE_STATUS_LABELS: Record<InvoiceDisplayStatus, string> = {
  open: "Em aberto",
  partial: "Parcial",
  paid: "Paga",
  cancelled: "Cancelada",
  overdue: "Vencida",
};

export const INVOICE_FILTER_LABELS: Record<InvoiceFilter, string> = {
  all: "Todas",
  pending: "A receber",
  overdue: "Vencidas",
  open: "Em aberto",
  partial: "Parciais",
  paid: "Pagas",
  cancelled: "Canceladas",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: "Pix",
  cash: "Dinheiro",
  card: "Cartão",
  transfer: "Transferência",
  other: "Outra",
};

export const DISCOUNT_KIND_LABELS: Record<DiscountKind, string> = {
  none: "Sem desconto",
  percent: "Desconto percentual",
  fixed: "Desconto em reais",
  scholarship: "Bolsa",
};

/** Em aberto ou parcial (ainda falta receber). */
export function isPending(status: InvoiceStatus): boolean {
  return status === "open" || status === "partial";
}

/** Vencida: em aberto ou parcial com vencimento ANTES de hoje (hoje ainda não venceu). */
export function isOverdue(status: InvoiceStatus, dueOn: string, today: string): boolean {
  return isPending(status) && dueOn < today;
}

export function invoiceDisplayStatus(
  status: InvoiceStatus,
  dueOn: string,
  today: string,
): InvoiceDisplayStatus {
  return isOverdue(status, dueOn, today) ? "overdue" : status;
}

/** O que falta pagar (zero para paga e cancelada). */
export function balanceCents(status: InvoiceStatus, amountCents: number, paidCents: number) {
  return isPending(status) ? Math.max(0, amountCents - paidCents) : 0;
}

// ---------------------------------------------------------------- competência

/** "AAAA-MM-DD" → competência do mês ("AAAA-MM-01"). */
export function competenceOf(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

/** Competência deslocada em `months` meses ("2026-12-01", 1 → "2027-01-01"). */
export function addMonths(competence: string, months: number): string {
  const [y, m] = competence.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
}

/** Último dia da competência ("2027-02-01" → "2027-02-28"). */
export function lastDayOf(competence: string): string {
  const [y, m] = competence.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${competence.slice(0, 8)}${String(last).padStart(2, "0")}`;
}

/** Competência "AAAA-MM-01" → valor do campo de mês ("AAAA-MM"). */
export function competenceMonth(competence: string): string {
  return competence.slice(0, 7);
}

/** Competência válida para ler (o primeiro dia de um mês, a partir de 2000). */
export function isCompetence(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(value)) return false;
  return value >= "2000-01-01";
}

/**
 * Competência que generate_invoices aceita: de 2000-01 até o mês seguinte ao de hoje (fuso da
 * academia), como a RPC.
 */
export function canGenerateCompetence(competence: string, today: string): boolean {
  return isCompetence(competence) && competence <= addMonths(competenceOf(today), 1);
}

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** "2026-12-01" → "dezembro de 2026". */
export function formatCompetence(competence: string): string {
  const [y, m] = competence.split("-").map(Number) as [number, number];
  return `${MONTH_NAMES[m - 1] ?? ""} de ${y}`;
}

// ---------------------------------------------------------------- geração (espelho)

/** Assinatura como generate_invoices a enxerga (já com o plano e o aluno). */
export type GenerationCandidate = {
  subscriptionId: string;
  studentId: string;
  startsOn: string;
  endsOn: string | null;
  planAmountCents: number;
  discountKind: DiscountKind;
  discountValue: number | null;
  studentArchived: boolean;
};

/** Mensalidade que já existe na competência. */
export type ExistingInvoice = {
  subscriptionId: string;
  studentId: string;
  status: InvoiceStatus;
};

export type GenerationPreview = {
  /** Quantas mensalidades generate_invoices criaria agora. */
  toCreate: number;
  /** Alunos do mês que já têm a mensalidade (ou a da assinatura foi cancelada e não volta). */
  alreadyGenerated: number;
  /** Alunos do mês sem mensalidade por valor zero (bolsa ou desconto que zera). */
  zeroAmount: number;
};

/**
 * Espelho de generate_invoices (migration 20261223000200, H1): por aluno não arquivado, vale a
 * assinatura em vigor no mês que começou primeiro; não gera se o aluno já tem mensalidade não
 * cancelada no mês, se aquela assinatura já tem mensalidade no mês (mesmo cancelada: a chave única
 * assinatura + competência impede a segunda) ou se o valor com desconto é zero.
 */
export function previewGeneration(
  competence: string,
  candidates: readonly GenerationCandidate[],
  existing: readonly ExistingInvoice[],
): GenerationPreview {
  const last = lastDayOf(competence);
  const billedStudents = new Set(
    existing.filter((i) => i.status !== "cancelled").map((i) => i.studentId),
  );
  const usedSubscriptions = new Set(existing.map((i) => i.subscriptionId));
  const chosen = new Map<string, GenerationCandidate>();
  for (const c of candidates) {
    if (c.studentArchived) continue;
    if (c.startsOn > last || (c.endsOn !== null && c.endsOn < competence)) continue;
    const current = chosen.get(c.studentId);
    if (!current || c.startsOn < current.startsOn) chosen.set(c.studentId, c);
  }
  const preview: GenerationPreview = { toCreate: 0, alreadyGenerated: 0, zeroAmount: 0 };
  for (const c of chosen.values()) {
    const amount =
      c.planAmountCents - discountCents(c.planAmountCents, c.discountKind, c.discountValue);
    if (amount <= 0) preview.zeroAmount += 1;
    else if (billedStudents.has(c.studentId) || usedSubscriptions.has(c.subscriptionId)) {
      preview.alreadyGenerated += 1;
    } else preview.toCreate += 1;
  }
  return preview;
}
