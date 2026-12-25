import { addDaysIso } from "@/lib/classes/domain";
import { discountCents, dueDate } from "@/lib/finance/money";
import type { StudentStatus } from "@/lib/students/domain";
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
  studentName: string;
  studentStatus: StudentStatus;
  startsOn: string;
  endsOn: string | null;
  /** Dia de vencimento desta ligação; null = o padrão da academia. */
  dueDay: number | null;
  planAmountCents: number;
  discountKind: DiscountKind;
  discountValue: number | null;
  studentArchived: boolean;
  /** Ligação anulada (void_subscription): não existe para a geração. */
  voided: boolean;
};

/** Mensalidade que já existe na competência. */
export type ExistingInvoice = {
  id: string;
  subscriptionId: string;
  studentId: string;
  status: InvoiceStatus;
};

/** Aluno citado na prévia, com o link para a ficha. */
export type GenerationStudent = { id: string; name: string; status: StudentStatus };

/** O botão da ficha que para a cobrança: "Encerrar plano", "Corrigir último dia" ou "Anular ligação". */
export type PlanExit = "end" | "correct" | "void";

/**
 * O que tira `month` e os meses seguintes da conta, com o que o banco aceita (end_subscription e
 * void_subscription). O mês do último dia é cobrado inteiro, então o plano tem de acabar até a véspera de
 * `month`. O que começa em `month` ou depois não acaba antes do início: só anulando a ligação. O cartão do
 * Financeiro, a seção Mensalidades e Mudar status usam esta mesma regra.
 */
export function planExit(
  plan: { startsOn: string; endsOn: string | null },
  month: string,
): PlanExit {
  if (plan.startsOn >= month) return "void";
  return plan.endsOn === null ? "end" : "correct";
}

/** Uma ligação do aluno, só com o que diz de que meses ainda sai mensalidade. */
export type BillingLink = {
  startsOn: string;
  endsOn: string | null;
  /** Gera mensalidade: não é bolsa, e o desconto não zera. */
  charges: boolean;
  /** Os meses desta ligação com a mensalidade cancelada. */
  cancelled: readonly string[];
};

/** Um passo na ficha: o botão, no plano aberto ou em Planos anteriores, e até que dia ir. */
export type PlanStep = { exit: PlanExit; ended: boolean; until: string | null };

/**
 * Os passos que tiram `month` e os meses seguintes da conta, na ordem em que a ficha os aceita: da última
 * ligação para trás, porque o último dia de um plano só se corrige sem outro depois dele. `links`: as não
 * anuladas, da mais antiga à mais nova.
 */
export function planSteps(
  links: readonly { startsOn: string; endsOn: string | null }[],
  month: string,
): PlanStep[] {
  const steps: PlanStep[] = [];
  for (const link of links.toReversed()) {
    if (link.endsOn !== null && link.endsOn < month) break;
    const exit = planExit(link, month);
    const until = exit === "void" ? null : addDaysIso(month, -1);
    steps.push({ exit, ended: link.endsOn !== null, until });
    if (exit !== "void") break;
  }
  return steps;
}

/**
 * O primeiro mês, de `from` em diante, de que ainda sai mensalidade, pela regra de previewGeneration: cada
 * mês é da ligação que começou primeiro, e o que já saiu (`billed`) ou foi cancelado nela não sai de novo.
 * `links` como em planSteps. null: nenhum.
 */
export function nextDueMonth(
  links: readonly BillingLink[],
  billed: readonly string[],
  from: string,
): string | null {
  let month = from;
  for (const { startsOn, endsOn, charges, cancelled } of links) {
    const start = competenceOf(startsOn);
    const end = endsOn && competenceOf(endsOn);
    if (month < start) month = start;
    while (charges && (end === null || month <= end)) {
      if (!billed.includes(month) && !cancelled.includes(month)) return month;
      month = addMonths(month, 1);
    }
    if (end === null) return null;
    if (month <= end) month = addMonths(end, 1);
  }
  return null;
}

/**
 * Quem não está treinando e entra em `toCreate`. `endsOn` e `exit` são da última ligação dele, por onde a
 * ficha começa: numa troca de plano, o que cobra o mês só se corrige depois de anular o novo. "ahead": já
 * saiu a mensalidade de um mês depois, e o banco recusa o botão e a data que tirariam este.
 */
export type ChargedStudent = GenerationStudent & {
  endsOn: string | null;
  exit: PlanExit | "ahead";
};

/** Um dia de vencimento e quantas das mensalidades de `toCreate` vencem nele. */
export type GenerationDueDate = { dueOn: string; count: number };

export type GenerationPreview = {
  /** Quantas mensalidades generate_invoices criaria agora. */
  toCreate: number;
  /** A soma delas, em centavos, já com o desconto de cada aluno. */
  totalCents: number;
  /** Quando elas vencem (o dia que seria gravado, já com hoje + 7), do primeiro ao último. */
  dueDates: GenerationDueDate[];
  /** Quantas de `toCreate` venceriam hoje ou antes, e por isso vencem em `movedDueOn`. */
  moved: number;
  /** Hoje + 7 dias: o vencimento de quem não pode nascer vencido. */
  movedDueOn: string;
  /** Inativos e cancelados que entram em `toCreate`, por nome. */
  left: ChargedStudent[];
  /** Afastados que entram em `toCreate`, por nome: o plano não para com o afastamento (D-S15-2). */
  onLeave: ChargedStudent[];
  /**
   * Alunos que tiveram a mensalidade deste mês cancelada, por nome. Só voltam com todas as
   * `invoiceIds` (as canceladas) em p_cancelled_invoice_ids; `amountCents` e `dueOn`: o valor e o
   * vencimento da nova; `moved`: ela venceria hoje ou antes.
   */
  cancelled: (GenerationStudent & {
    amountCents: number;
    dueOn: string;
    moved: boolean;
    invoiceIds: string[];
  })[];
  /** Alunos do mês que já têm a mensalidade (não cancelada). */
  alreadyGenerated: number;
  /** Alunos do mês sem mensalidade por valor zero (bolsa ou desconto que zera). */
  zeroAmount: number;
  /** O primeiro mês, depois deste, em que um plano começa; null: nenhum plano ainda vai começar. */
  nextPlanMonth: string | null;
};

/** Quem saiu (inativo ou cancelado) e continua com plano aberto. */
export function hasLeft(status: StudentStatus): boolean {
  return status === "inactive" || status === "cancelled";
}

/** Quem parou de treinar, por um tempo ou de vez. O plano não para junto (D-S15-2). */
export const AWAY_STATUSES = ["on_leave", "inactive", "cancelled"] as const;

export function isAway(status: StudentStatus): boolean {
  return (AWAY_STATUSES as readonly StudentStatus[]).includes(status);
}

/** As quantidades somadas por dia, do primeiro ao último. */
function byDueDate(dates: readonly GenerationDueDate[]): GenerationDueDate[] {
  const counts = new Map<string, number>();
  for (const { dueOn, count } of dates) counts.set(dueOn, (counts.get(dueOn) ?? 0) + count);
  return [...counts]
    .map(([dueOn, count]) => ({ dueOn, count }))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/**
 * Espelho de generate_invoices (migration 20270101000700): por aluno não arquivado, vale a
 * assinatura não anulada em vigor no mês que começou primeiro; não gera se o valor com desconto é
 * zero, se o aluno já tem mensalidade não cancelada no mês ou se a desta assinatura foi cancelada (a
 * não ser que ela venha em p_cancelled_invoice_ids). Do mês de hoje em diante, a que venceria hoje ou
 * antes vale hoje + 7. `billedAhead`: os alunos com mensalidade não cancelada de um mês depois deste.
 */
export function previewGeneration(
  competence: string,
  candidates: readonly GenerationCandidate[],
  existing: readonly ExistingInvoice[],
  {
    today,
    defaultDueDay,
    billedAhead,
  }: { today: string; defaultDueDay: number; billedAhead: ReadonlySet<string> },
): GenerationPreview {
  const last = lastDayOf(competence);
  const movedDueOn = addDaysIso(today, 7);
  const billedStudents = new Set(
    existing.filter((i) => i.status !== "cancelled").map((i) => i.studentId),
  );
  const cancelledIds = (subscriptionId: string) =>
    existing
      .filter((i) => i.status === "cancelled" && i.subscriptionId === subscriptionId)
      .map((i) => i.id);
  /** O vencimento combinado, nunca antes do início do plano, e se ele passa para hoje + 7. */
  const dueOf = (c: GenerationCandidate) => {
    const agreed = dueDate(competence, c.dueDay ?? defaultDueDay);
    const dueOn = agreed > c.startsOn ? agreed : c.startsOn;
    // Venceria hoje ou antes. Mês que já passou mantém a data.
    const moved = dueOn <= today && competence >= competenceOf(today);
    return { dueOn: moved ? movedDueOn : dueOn, moved };
  };
  const chosen = new Map<string, GenerationCandidate>();
  const latest = new Map<string, GenerationCandidate>();
  let nextStart: string | null = null;
  for (const c of candidates) {
    if (c.studentArchived || c.voided) continue;
    const newest = latest.get(c.studentId);
    if (!newest || c.startsOn > newest.startsOn) latest.set(c.studentId, c);
    if (c.startsOn > last && (nextStart === null || c.startsOn < nextStart)) nextStart = c.startsOn;
    if (c.startsOn > last || (c.endsOn !== null && c.endsOn < competence)) continue;
    const current = chosen.get(c.studentId);
    if (!current || c.startsOn < current.startsOn) chosen.set(c.studentId, c);
  }
  const preview: GenerationPreview = {
    toCreate: 0,
    totalCents: 0,
    dueDates: [],
    moved: 0,
    movedDueOn,
    left: [],
    onLeave: [],
    cancelled: [],
    alreadyGenerated: 0,
    zeroAmount: 0,
    nextPlanMonth: nextStart && competenceOf(nextStart),
  };
  const dueDates: GenerationDueDate[] = [];
  for (const c of chosen.values()) {
    const amount =
      c.planAmountCents - discountCents(c.planAmountCents, c.discountKind, c.discountValue);
    const student = { id: c.studentId, name: c.studentName, status: c.studentStatus };
    const invoiceIds = cancelledIds(c.subscriptionId);
    const { dueOn, moved } = dueOf(c);
    if (amount <= 0) preview.zeroAmount += 1;
    else if (billedStudents.has(c.studentId)) preview.alreadyGenerated += 1;
    else if (invoiceIds.length > 0) {
      preview.cancelled.push({ ...student, amountCents: amount, dueOn, moved, invoiceIds });
    } else {
      preview.toCreate += 1;
      preview.totalCents += amount;
      dueDates.push({ dueOn, count: 1 });
      if (moved) preview.moved += 1;
      const plan = latest.get(c.studentId) ?? c;
      const exit = billedAhead.has(c.studentId) ? "ahead" : planExit(plan, competence);
      const charged: ChargedStudent = { ...student, endsOn: plan.endsOn, exit };
      if (hasLeft(c.studentStatus)) preview.left.push(charged);
      else if (c.studentStatus === "on_leave") preview.onLeave.push(charged);
    }
  }
  preview.dueDates = byDueDate(dueDates);
  const byName = (a: GenerationStudent, b: GenerationStudent) =>
    a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id);
  preview.left.sort(byName);
  preview.onLeave.sort(byName);
  preview.cancelled.sort(byName);
  return preview;
}

/** O que sai: quantas, quanto somam e quando vencem. */
export type GenerationTotal = { count: number; cents: number; dueDates: GenerationDueDate[] };

/** As do mês e, em "Gerar de novo", também as de quem teve a dele cancelada. */
export function generationTotal(preview: GenerationPreview, again: boolean): GenerationTotal {
  const cancelled = again ? preview.cancelled : [];
  return {
    count: preview.toCreate + cancelled.length,
    cents: cancelled.reduce((sum, s) => sum + s.amountCents, preview.totalCents),
    dueDates: byDueDate([
      ...preview.dueDates,
      ...cancelled.map(({ dueOn }) => ({ dueOn, count: 1 })),
    ]),
  };
}
