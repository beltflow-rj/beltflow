import "server-only";

import type { AlertContact } from "@/lib/actions/domain";
import { daysBetween } from "@/lib/billing/domain";
import { addDaysIso, todayIn } from "@/lib/classes/domain";
import { statusOn } from "@/lib/classes/roll";
import { studentSearchTerm } from "@/lib/classes/search";
import { byPtName, isUuid } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import {
  type DayPayment,
  type LostBatch,
  type PendingInvoice,
  repeatedNames,
  payerMatcher,
} from "@/lib/finance/batch-payments";
import {
  addMonths,
  AWAY_STATUSES,
  balanceCents,
  competenceOf,
  type DiscountKind,
  DUE_SOON_DAYS,
  type GenerationPreview,
  type InvoiceDisplayStatus,
  invoiceDisplayStatus,
  type InvoiceFilter,
  type InvoiceStatus,
  isAway,
  isCompetence,
  isOverdue,
  type PaymentMethod,
  previewGeneration,
  planCountsIn,
  type StoppedOwing,
  type StudentsWithoutPlan,
} from "@/lib/finance/domain";
import { discountCents } from "@/lib/finance/money";
import {
  CONTACT_COLUMNS,
  contactFor,
  type ContactStudent,
  type Receipt,
} from "@/lib/finance/reminders";
import { fetchAllRows, PAGE_ROWS } from "@/lib/paging";
import { nameKey, type StudentStatus } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// DAL do financeiro (Sprint 05). Tudo roda com a sessão do usuário: o RLS (só SELECT, dono, admin
// e financeiro) e o require_role das RPCs decidem o que cada papel vê, e as consultas filtram
// academy_id além disso. O professor não vê dinheiro: NÃO chame estas funções para ele (o banco
// devolveria vazio ou `forbidden`); a página confere can.seeFinance antes. "Hoje" e a competência
// são sempre no fuso da academia (academy_settings.timezone). Dinheiro sempre em centavos.

const SUMMARY_ERROR = "Falha ao carregar o resumo do financeiro.";
const INVOICES_ERROR = "Falha ao carregar as mensalidades.";
const PLANS_ERROR = "Falha ao carregar os planos.";
const STUDENT_ERROR = "Falha ao carregar o financeiro do aluno.";
const SETTINGS_ERROR = "Falha ao carregar as configurações do financeiro.";
const PREVIEW_ERROR = "Falha ao conferir as mensalidades a gerar.";
const WITHOUT_PLAN_ERROR = "Falha ao conferir os alunos sem plano.";

/** Vencimento usado quando a academia não tem configuração (o default da coluna). */
export const FALLBACK_DUE_DAY = 10;
/** Quantas mensalidades recentes a ficha do aluno mostra. */
export const STUDENT_INVOICES_LIMIT = 12;

// ---------------------------------------------------------------- configurações

export type FinanceSettings = {
  /** Dia de vencimento padrão da academia (1 a 31; 31 vira o último dia em mês curto). */
  defaultDueDay: number;
  timezone: string;
  /** Hoje no fuso da academia ("AAAA-MM-DD"). */
  today: string;
  /** Competência do mês de hoje ("AAAA-MM-01"). */
  currentCompetence: string;
  /** Última competência que generate_invoices aceita: o mês seguinte ao de hoje. */
  maxCompetence: string;
};

/**
 * Vencimento padrão (D-S5-4), fuso, hoje e as competências de referência. Todo membro da
 * academia lê academy_settings; a tela de configurações só deixa dono e financeiro mudarem.
 */
export async function getFinanceSettings(academyId: string): Promise<FinanceSettings> {
  const supabase = await createClient();
  const [{ data, error }, { timezone }] = await Promise.all([
    supabase
      .from("academy_settings")
      .select("default_due_day")
      .eq("academy_id", academyId)
      .maybeSingle(),
    getAcademySettings(academyId),
  ]);
  if (error) throw new Error(SETTINGS_ERROR);
  const today = todayIn(timezone);
  const currentCompetence = competenceOf(today);
  return {
    defaultDueDay: data?.default_due_day ?? FALLBACK_DUE_DAY,
    timezone,
    today,
    currentCompetence,
    maxCompetence: addMonths(currentCompetence, 1),
  };
}

// ---------------------------------------------------------------- resumo do mês

export type FinanceSummary = {
  /** Competência resumida ("AAAA-MM-01") e o dia usado para "vencida" (fuso da academia). */
  competence: string;
  today: string;
  /** Previsto: soma das mensalidades não canceladas do mês. */
  expectedCents: number;
  /** Recebido: soma do que já foi pago nelas (pagamentos ativos; estornos não contam). */
  receivedCents: number;
  /** Em aberto: o que falta receber das em aberto e parciais (vencidas ou não). */
  openCents: number;
  /** Vencido: o que falta receber das em aberto e parciais com vencimento antes de hoje. */
  overdueCents: number;
  /** Mensalidades não canceladas. */
  invoicesCount: number;
  paidCount: number;
  partialCount: number;
  /** Só as "open" (sem pagamento); as parciais estão em partialCount. */
  openCount: number;
  overdueCount: number;
  cancelledCount: number;
  /**
   * Inadimplência em % com 1 casa (OUTCOMES): valor vencido em aberto ÷ valor vencido, das
   * mensalidades do mês com vencimento antes de hoje. null quando nada do mês venceu ainda.
   */
  delinquencyRate: number | null;
};

/**
 * Números do mês para a tela Financeiro e o painel (RPC finance_summary; dono, admin e
 * financeiro). `competence` = primeiro dia do mês ("AAAA-MM-01"); nulo = o mês de hoje.
 */
export async function getFinanceSummary(
  academyId: string,
  competence: string | null = null,
): Promise<FinanceSummary> {
  const { today, currentCompetence } = await getFinanceSettings(academyId);
  const month = competence ?? currentCompetence;
  if (!isCompetence(month)) throw new Error(SUMMARY_ERROR);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("finance_summary", {
    p_academy_id: academyId,
    p_competence: month,
  });
  if (error) throw new Error(SUMMARY_ERROR);
  const r = data?.[0];
  return {
    competence: month,
    today,
    expectedCents: Number(r?.expected_cents ?? 0),
    receivedCents: Number(r?.received_cents ?? 0),
    openCents: Number(r?.open_cents ?? 0),
    overdueCents: Number(r?.overdue_cents ?? 0),
    invoicesCount: r?.invoices_count ?? 0,
    paidCount: r?.paid_count ?? 0,
    partialCount: r?.partial_count ?? 0,
    openCount: r?.open_count ?? 0,
    overdueCount: r?.overdue_count ?? 0,
    cancelledCount: r?.cancelled_count ?? 0,
    delinquencyRate:
      r?.delinquency_rate === null || r?.delinquency_rate === undefined
        ? null
        : Number(r.delinquency_rate),
  };
}

// ---------------------------------------------------------------- mensalidades do mês

export type InvoiceListItem = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: number;
  studentStatus: StudentStatus;
  studentArchived: boolean;
  planId: string;
  /** Nome ATUAL do plano (o valor da mensalidade é o copiado na geração). */
  planName: string;
  competence: string;
  dueOn: string;
  /** Valor do plano na geração, desconto e valor final (todos em centavos, imutáveis). */
  baseAmountCents: number;
  discountCents: number;
  amountCents: number;
  /** Soma dos pagamentos ativos. */
  paidCents: number;
  /** O que falta pagar (zero para paga e cancelada): o valor sugerido em "Registrar pagamento". */
  balanceCents: number;
  status: InvoiceStatus;
  /** A situação para a tela: a do banco, ou "overdue" (em aberto ou parcial e já venceu). */
  displayStatus: InvoiceDisplayStatus;
  overdue: boolean;
  cancelReason: string | null;
  cancelledAt: string | null;
  /** Dia do último pagamento não estornado; null sem nenhum. */
  lastPaidOn: string | null;
  /** Só quando a busca achou pelo responsável, e não pelo aluno: os dele, o legal primeiro. */
  foundByGuardians?: string[];
  /** Só em "Vence em breve": com quem falar. Tem telefone: fica no servidor. */
  contact?: AlertContact;
};

export type InvoiceListQuery = {
  /** Competência ("AAAA-MM-01"); nula = o mês de hoje. "Vence em breve" não olha o mês. */
  competence?: string | null;
  /** Padrão "all" (inclusive canceladas). Ver INVOICE_FILTERS. */
  filter?: InvoiceFilter;
  /** Nome do aluno ou do responsável (sem acento) ou matrícula (payerMatcher). */
  q?: string;
};

export type InvoiceList = {
  competence: string;
  today: string;
  items: InvoiceListItem[];
  /** Quem parou e ainda deve no mês (stoppedOwing), sem depender da busca; null se a lista não leu todos (listReadsStopped). */
  stopped: StoppedOwing[] | null;
};

const INVOICE_COLUMNS =
  "id, student_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status, cancel_reason, cancelled_at, students!inner(full_name, registration_number, status, archived_at), membership_plans!inner(name), payments(paid_on)";

/** Com os responsáveis, só para a busca: sem ela, a lista não os mostra nem os lê. */
const SEARCHED_INVOICE_COLUMNS = INVOICE_COLUMNS.replace(
  "archived_at)",
  "archived_at, student_guardians(is_legal_guardian, guardians(full_name)))",
) as typeof INVOICE_COLUMNS;

/** Com o contato e os responsáveis, para "Vence em breve". */
const DUE_SOON_COLUMNS = INVOICE_COLUMNS.replace(
  "archived_at)",
  `archived_at, ${CONTACT_COLUMNS})`,
) as typeof INVOICE_COLUMNS;

type InvoiceDbRow = {
  id: string;
  student_id: string;
  plan_id: string;
  competence: string;
  due_on: string;
  base_amount_cents: number;
  discount_cents: number;
  amount_cents: number;
  paid_cents: number;
  status: InvoiceStatus;
  cancel_reason: string | null;
  cancelled_at: string | null;
  students: {
    full_name: string;
    registration_number: number;
    status: StudentStatus;
    archived_at: string | null;
    student_guardians?: GuardianRow[];
  };
  membership_plans: { name: string };
  /** Só os não estornados. */
  payments: { paid_on: string }[];
};

type GuardianRow = { is_legal_guardian: boolean; guardians: { full_name: string } };
/** Os nomes dos responsáveis, o legal primeiro. */
const legalFirst = (rows: readonly GuardianRow[]): string[] =>
  rows
    .map((g) => ({ legal: g.is_legal_guardian, name: g.guardians.full_name }))
    .sort((a, b) => Number(b.legal) - Number(a.legal) || byPtName(a.name, b.name))
    .map((g) => g.name);

/** Linha do banco → item da lista (exportada para os testes). */
export function mapInvoiceRow(r: InvoiceDbRow, today: string): InvoiceListItem {
  return {
    id: r.id,
    studentId: r.student_id,
    studentName: r.students.full_name,
    registrationNumber: r.students.registration_number,
    studentStatus: r.students.status,
    studentArchived: r.students.archived_at !== null,
    planId: r.plan_id,
    planName: r.membership_plans.name,
    competence: r.competence,
    dueOn: r.due_on,
    baseAmountCents: r.base_amount_cents,
    discountCents: r.discount_cents,
    amountCents: r.amount_cents,
    paidCents: r.paid_cents,
    balanceCents: balanceCents(r.status, r.amount_cents, r.paid_cents),
    status: r.status,
    displayStatus: invoiceDisplayStatus(r.status, r.due_on, today),
    overdue: isOverdue(r.status, r.due_on, today),
    cancelReason: r.cancel_reason,
    cancelledAt: r.cancelled_at,
    lastPaidOn: r.payments.reduce<string | null>(
      (last, p) => (last !== null && last > p.paid_on ? last : p.paid_on),
      null,
    ),
  };
}

/**
 * Mensalidades de um mês, com filtro de situação (inclusive a calculada "overdue", no fuso da
 * academia) e busca pelo aluno, pelo responsável ou pela matrícula. Ordem: vencimento, depois nome do aluno. Lê todas as
 * páginas (fetchAllRows): uma academia tem algumas centenas por mês. Por isso a busca é aqui, nas linhas que vieram:
 * cruzar aluno e responsável no banco pediria uma função nova, ou os ids no endereço, que não cabem.
 */
export async function listInvoices(
  academyId: string,
  query: InvoiceListQuery = {},
): Promise<InvoiceList> {
  const { today, currentCompetence } = await getFinanceSettings(academyId);
  const competence = query.competence ?? currentCompetence;
  if (!isCompetence(competence)) return { competence, today, items: [], stopped: null };
  const filter = query.filter ?? "all";
  const dueSoon = filter === "due_soon";
  const search = query.q ? payerMatcher(query.q) : null;
  // Busca de uma letra só (ou só símbolos) não filtra nada: devolve vazio em vez de tudo.
  if (tooShort(query.q)) return { competence, today, items: [], stopped: null };

  const supabase = await createClient();
  const rows = await fetchAllRows<InvoiceDbRow>((from, to) => {
    let q = supabase
      .from("invoices")
      .select(dueSoon ? DUE_SOON_COLUMNS : search ? SEARCHED_INVOICE_COLUMNS : INVOICE_COLUMNS, {
        count: "exact",
      })
      .eq("academy_id", academyId)
      .is("payments.reversed_at", null);
    if (!dueSoon) q = q.eq("competence", competence);
    switch (filter) {
      case "pending":
        q = q.in("status", ["open", "partial"]);
        break;
      case "due_soon":
        q = q
          .in("status", ["open", "partial"])
          .gte("due_on", today)
          .lte("due_on", addDaysIso(today, DUE_SOON_DAYS));
        break;
      case "overdue":
        q = q.in("status", ["open", "partial"]).lt("due_on", today);
        break;
      case "open":
      case "partial":
      case "paid":
      case "cancelled":
        q = q.eq("status", filter);
        break;
      default:
        break;
    }
    return q.order("due_on").order("id").range(from, to) as unknown as PromiseLike<{
      data: InvoiceDbRow[] | null;
      error: unknown;
      count?: number | null;
    }>;
  }, INVOICES_ERROR);

  const all = rows.map((r) => {
    const item = mapInvoiceRow(r, today);
    if (!dueSoon) return { r, item };
    return {
      r,
      item: { ...item, contact: contactFor(r.students as unknown as ContactStudent, today) },
    };
  });
  const items = all
    .flatMap(({ r, item }): InvoiceListItem[] => {
      if (!search) return [item];
      const guardians = legalFirst(r.students.student_guardians ?? []);
      const found = search({
        registrationNumber: item.registrationNumber,
        student: nameKey(item.studentName),
        guardians: guardians.map(nameKey),
      });
      if (!found) return [];
      return [found === "guardian" ? { ...item, foundByGuardians: guardians } : item];
    })
    .sort(
      (a, b) =>
        a.dueOn.localeCompare(b.dueOn) ||
        byPtName(a.studentName, b.studentName) ||
        a.registrationNumber - b.registrationNumber,
    );
  const stopped = listReadsStopped(query) ? stoppedOwing(all.map(({ item }) => item)) : null;
  return { competence, today, items, stopped };
}

/** Quantas vencem de hoje a 7 dias, de qualquer mês: o número do filtro. */
export async function countDueSoon(academyId: string, today: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("academy_id", academyId)
    .in("status", ["open", "partial"])
    .gte("due_on", today)
    .lte("due_on", addDaysIso(today, DUE_SOON_DAYS));
  if (error) throw new Error(INVOICES_ERROR);
  return count ?? 0;
}

/** Uma letra só, ou só símbolos: a busca não consulta nada. */
const tooShort = (q: string | undefined) => Boolean(q?.trim()) && !studentSearchTerm(q!);

/** A leitura da lista já traz quem parou e ainda deve? Num filtro mais estreito, ou na busca curta, não. */
export const listReadsStopped = ({ filter = "all", q }: Pick<InvoiceListQuery, "filter" | "q">) =>
  (filter === "all" || filter === "pending") && !tooShort(q);

/**
 * Quem parou e ainda deve no mês, quando a lista não os leu (listReadsStopped): só as mensalidades deles, e só o que o
 * cartão mostra. É a mesma regra de stoppedOwing, com o corte no banco. Como a lista, só para quem vê o financeiro.
 */
export async function listStoppedOwing(
  academyId: string,
  competence: string,
): Promise<StoppedOwing[]> {
  if (!isCompetence(competence)) return [];
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("invoices")
        .select(
          "id, status, amount_cents, paid_cents, students!inner(id, full_name, status, archived_at)",
          { count: "exact" },
        )
        .eq("academy_id", academyId)
        .eq("competence", competence)
        .in("status", ["open", "partial"])
        .or(`status.in.(${AWAY_STATUSES.join(",")}),archived_at.not.is.null`, {
          referencedTable: "students",
        })
        .order("id")
        .range(from, to),
    INVOICES_ERROR,
  );
  return stoppedOwing(
    rows.map((r) => ({
      studentId: r.students.id,
      studentName: r.students.full_name,
      studentStatus: r.students.status,
      studentArchived: r.students.archived_at !== null,
      balanceCents: balanceCents(r.status, r.amount_cents, r.paid_cents),
    })),
  );
}

/**
 * Quem parou (afastado, inativo, cancelado ou arquivado) e ainda deve a mensalidade do mês, por nome, das linhas que a
 * lista já leu, antes da busca. Outra leitura da lista ao mesmo tempo levava segundos numa academia recém-importada.
 */
export function stoppedOwing(
  items: readonly Pick<
    InvoiceListItem,
    "studentId" | "studentName" | "studentStatus" | "studentArchived" | "balanceCents"
  >[],
): StoppedOwing[] {
  return items
    .filter((i) => i.balanceCents > 0 && (i.studentArchived || isAway(i.studentStatus)))
    .map((i) => ({
      id: i.studentId,
      name: i.studentName,
      status: i.studentStatus,
      archived: i.studentArchived,
      balanceCents: i.balanceCents,
    }))
    .sort((a, b) => byPtName(a.name, b.name) || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- vários pagamentos de uma vez

/** Os pagamentos não estornados de um dia ao outro, por aluno, com o número do envio de cada um. */
export async function paymentsBetween(
  academyId: string,
  from: string,
  to: string,
): Promise<Map<string, (DayPayment & { requestId: string | null })[]>> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (first, last) =>
      supabase
        .from("payments")
        .select("id, paid_on, amount_cents, method, request_id, invoices!inner(student_id)", {
          count: "exact",
        })
        .eq("academy_id", academyId)
        .is("reversed_at", null)
        .gte("paid_on", from)
        .lte("paid_on", to)
        .order("id")
        .range(first, last),
    "Falha ao conferir o registro.",
  );
  const byStudent = new Map<string, (DayPayment & { requestId: string | null })[]>();
  for (const p of rows) {
    const { student_id } = p.invoices;
    const payments = byStudent.get(student_id) ?? [];
    payments.push({
      ...{ id: p.id, paidOn: p.paid_on, amountCents: p.amount_cents, method: p.method },
      requestId: p.request_id,
    });
    byStudent.set(student_id, payments);
  }
  return byStudent;
}

/**
 * Até onde a tela conhece os pagamentos: uns quatro meses, que numa academia de 200 alunos vêm numa página só, ao mesmo
 * tempo que a lista. Lê-los por dentro dela custava 2 segundos. Data mais velha, quem confere é a ação.
 */
const PAYMENTS_BACK_DAYS = 120;

const recentPayments = (academyId: string) =>
  paymentsBetween(
    academyId,
    new Date(Date.now() - PAYMENTS_BACK_DAYS * 86_400_000).toISOString().slice(0, 10),
    "9999-12-31",
  );

const PENDING_COLUMNS =
  "id, student_id, competence, due_on, status, amount_cents, paid_cents, updated_at, students!inner(full_name, registration_number, student_guardians(is_legal_guardian, guardians(full_name)))";

type PendingDbRow = {
  id: string;
  student_id: string;
  competence: string;
  due_on: string;
  status: InvoiceStatus;
  amount_cents: number;
  paid_cents: number;
  updated_at: string;
  students: {
    full_name: string;
    registration_number: number;
    student_guardians: { is_legal_guardian: boolean; guardians: { full_name: string } }[];
  };
};

/** Os nomes que dois alunos da academia têm, devendo ou não, arquivados também. */
async function repeatedStudentNames(academyId: string): Promise<ReadonlySet<string>> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("students")
        .select("full_name", { count: "exact" })
        .eq("academy_id", academyId)
        .order("id")
        .range(from, to),
    INVOICES_ERROR,
  );
  return repeatedNames(rows.map((r) => r.full_name));
}

/** Linhas do banco → a lista da tela: por nome e, no mesmo aluno, da mais antiga para a mais nova. */
function mapPendingRows(
  rows: readonly PendingDbRow[],
  repeated: ReadonlySet<string>,
  payments: Awaited<ReturnType<typeof paymentsBetween>>,
  requestId?: string,
): PendingInvoice[] {
  // Um vetor só por aluno: quem deve três meses não manda os mesmos pagamentos três vezes ao navegador.
  const paid = new Map<string, DayPayment[]>();
  for (const { student_id } of rows)
    if (!paid.has(student_id))
      paid.set(
        student_id,
        (payments.get(student_id) ?? [])
          .filter((p) => !requestId || p.requestId !== requestId)
          .map(({ id, paidOn, amountCents, method }) => ({ id, paidOn, amountCents, method })),
      );
  return rows
    .map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentName: r.students.full_name,
      registrationNumber: r.students.registration_number,
      homonym: repeated.has(nameKey(r.students.full_name)),
      guardians: legalFirst(r.students.student_guardians),
      competence: r.competence,
      dueOn: r.due_on,
      balanceCents: balanceCents(r.status, r.amount_cents, r.paid_cents),
      version: r.updated_at,
      payments: paid.get(r.student_id)!,
    }))
    .sort(
      (a, b) =>
        byPtName(a.studentName, b.studentName) ||
        a.registrationNumber - b.registrationNumber ||
        a.competence.localeCompare(b.competence) ||
        a.dueOn.localeCompare(b.dueOn) ||
        a.id.localeCompare(b.id),
    );
}

/**
 * As mensalidades que faltam receber, em aberto e parciais, de todos os meses, também de quem se afastou,
 * saiu ou foi arquivado: a dívida continua. Lê todas as páginas (fetchAllRows). Só para quem registra (dono e
 * financeiro).
 */
export async function listPendingInvoices(academyId: string): Promise<PendingInvoice[]> {
  const supabase = await createClient();
  const [rows, repeated, payments] = await Promise.all([
    fetchAllRows<PendingDbRow>(
      (from, to) =>
        supabase
          .from("invoices")
          .select(PENDING_COLUMNS, { count: "exact" })
          .eq("academy_id", academyId)
          .in("status", ["open", "partial"])
          .order("id")
          .range(from, to),
      INVOICES_ERROR,
    ),
    repeatedStudentNames(academyId),
    recentPayments(academyId),
  ]);
  return mapPendingRows(rows, repeated, payments);
}

/**
 * As mensalidades de um envio que ficou sem resposta, para a tela que recarregou mostrá-las de novo, também as que já
 * entraram e saíram da lista. O valor é o que este envio gravou. Sem gravação, o que falta; se a mensalidade mudou
 * depois da marca, também com `stale`, e a ação a deixa de fora.
 */
export async function lostBatchInvoices(
  academyId: string,
  { requestId, items }: LostBatch,
): Promise<PendingInvoice[]> {
  const supabase = await createClient();
  const [{ data, error }, repeated, payments] = await Promise.all([
    supabase
      .from("invoices")
      .select(`${PENDING_COLUMNS}, payments(amount_cents)`)
      .eq("academy_id", academyId)
      .in(
        "id",
        items.map((i) => i.invoiceId),
      )
      .eq("payments.request_id", requestId),
    repeatedStudentNames(academyId),
    recentPayments(academyId),
  ]);
  if (error) throw new Error(INVOICES_ERROR);
  const rows = new Map(data.map((r) => [r.id, r]));
  const versions = new Map(items.map((i) => [i.invoiceId, i.version]));
  return mapPendingRows(data, repeated, payments, requestId).map((i) => {
    const row = rows.get(i.id)!;
    const sent = row.payments[0];
    if (sent) return { ...i, balanceCents: sent.amount_cents };
    if (versions.get(i.id) === i.version) return i;
    // Paga ou cancelada por outra pessoa não falta nada, e a tela mostra o valor dela.
    return { ...i, balanceCents: i.balanceCents || row.amount_cents, stale: true };
  });
}

export type BatchInvoice = {
  id: string;
  studentId: string;
  status: InvoiceStatus;
  balanceCents: number;
  /** O pagamento que já entrou com o número deste envio, se há um. */
  sent: {
    amountCents: number;
    paidOn: string;
    method: PaymentMethod;
    reversed: boolean;
  } | null;
};

/** As mensalidades de um envio que são desta academia, com o que ele já tinha gravado em cada uma. */
export async function invoicesForBatch(
  academyId: string,
  invoiceIds: readonly string[],
  requestId: string,
): Promise<Map<string, BatchInvoice>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select(
      "id, student_id, status, amount_cents, paid_cents, payments(amount_cents, paid_on, method, reversed_at)",
    )
    .eq("academy_id", academyId)
    .in("id", [...invoiceIds])
    .eq("payments.request_id", requestId);
  if (error) throw new Error("Falha ao conferir o registro.");
  return new Map(
    data.map((i) => {
      const sent = i.payments[0];
      return [
        i.id,
        {
          id: i.id,
          studentId: i.student_id,
          status: i.status,
          balanceCents: balanceCents(i.status, i.amount_cents, i.paid_cents),
          sent: sent
            ? {
                amountCents: sent.amount_cents,
                paidOn: sent.paid_on,
                method: sent.method,
                reversed: sent.reversed_at !== null,
              }
            : null,
        },
      ];
    }),
  );
}

// ---------------------------------------------------------------- planos

export type MembershipPlan = {
  id: string;
  name: string;
  amountCents: number;
  description: string | null;
  archived: boolean;
  archivedAt: string | null;
  /** A última mudança, como o banco a escreve: a edição recusa salvar por cima de outra. */
  updatedAt: string;
  /** Ligações abertas e não anuladas (alunos ligados agora). Com alguma, o plano não arquiva. */
  activeSubscriptions: number;
};

export type PlanLists = { active: MembershipPlan[]; archived: MembershipPlan[] };

/** Planos da academia, ativos e arquivados, por nome, com quantos alunos estão em cada um. */
export async function listPlans(academyId: string): Promise<PlanLists> {
  const supabase = await createClient();
  const [plans, subs] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("membership_plans")
          .select("id, name, amount_cents, description, archived_at, updated_at", {
            count: "exact",
          })
          .eq("academy_id", academyId)
          .order("name")
          .order("id")
          .range(from, to),
      PLANS_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("student_subscriptions")
          .select("id, plan_id", { count: "exact" })
          .eq("academy_id", academyId)
          .is("ends_on", null)
          .is("voided_at", null)
          .order("id")
          .range(from, to),
      PLANS_ERROR,
    ),
  ]);
  const counts = new Map<string, number>();
  for (const s of subs) counts.set(s.plan_id, (counts.get(s.plan_id) ?? 0) + 1);
  const all = plans
    .map((p) => ({
      id: p.id,
      name: p.name,
      amountCents: p.amount_cents,
      description: p.description,
      archived: p.archived_at !== null,
      archivedAt: p.archived_at,
      updatedAt: p.updated_at,
      activeSubscriptions: counts.get(p.id) ?? 0,
    }))
    .sort((a, b) => byPtName(a.name, b.name));
  return { active: all.filter((p) => !p.archived), archived: all.filter((p) => p.archived) };
}

/** Um plano desta academia (formulário de edição), ou null. */
export async function getPlan(academyId: string, planId: string): Promise<MembershipPlan | null> {
  if (!isUuid(planId)) return null;
  const supabase = await createClient();
  const [{ data, error }, subs] = await Promise.all([
    supabase
      .from("membership_plans")
      .select("id, name, amount_cents, description, archived_at, updated_at")
      .eq("academy_id", academyId)
      .eq("id", planId)
      .maybeSingle(),
    supabase
      .from("student_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academyId)
      .eq("plan_id", planId)
      .is("ends_on", null)
      .is("voided_at", null),
  ]);
  if (error || subs.error) throw new Error(PLANS_ERROR);
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    amountCents: data.amount_cents,
    description: data.description,
    archived: data.archived_at !== null,
    archivedAt: data.archived_at,
    updatedAt: data.updated_at,
    activeSubscriptions: subs.count ?? 0,
  };
}

// ---------------------------------------------------------------- financeiro do aluno

export type StudentSubscription = {
  id: string;
  planId: string;
  planName: string;
  /** Valor ATUAL do plano. */
  planAmountCents: number;
  planArchived: boolean;
  startsOn: string;
  /** Último dia (inclusive); null = aberta. */
  endsOn: string | null;
  discountKind: DiscountKind;
  /** Percentual (1 a 99) ou centavos (fixo); null para none e bolsa. */
  discountValue: number | null;
  /** Desconto e valor que a PRÓXIMA mensalidade teria com o valor atual do plano. */
  discountCents: number;
  expectedAmountCents: number;
  /** Dia escolhido para o aluno; null = o padrão da academia. */
  dueDay: number | null;
  /** O dia que vale de fato (o do aluno ou o padrão da academia). */
  effectiveDueDay: number;
  notes: string | null;
  createdAt: string;
  /** Anulada (void_subscription): não vale para nada, só fica no histórico. null = não anulada. */
  voidedAt: string | null;
  voidReason: string | null;
  /** Nome de quem anulou; null se a pessoa não é mais visível (saiu da academia). */
  voidedByName: string | null;
  /**
   * Competências com mensalidade não cancelada desta ligação, da mais antiga à mais recente. Com
   * alguma, o banco recusa anular (subscription_void_has_invoices).
   */
  billedCompetences: string[];
  /** Competências com mensalidade cancelada desta ligação: só voltam em "Gerar de novo". */
  cancelledCompetences: string[];
};

export type StudentPayment = {
  id: string;
  amountCents: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedAt: string;
  /** Nome de quem registrou; null se a pessoa não é mais visível (saiu da academia). */
  recordedByName: string | null;
  reversed: boolean;
  reversedAt: string | null;
  reversalReason: string | null;
  reversedByName: string | null;
};

export type StudentInvoice = Omit<
  InvoiceListItem,
  "studentName" | "registrationNumber" | "studentStatus" | "studentArchived" | "lastPaidOn"
> & {
  /** A ligação com o plano que gerou a mensalidade. */
  subscriptionId: string;
  generatedAt: string;
  /** Saiu com o aluno já parado (isAway), e não quando ele ainda treinava. */
  billedAway: boolean;
  /** Pagamentos, do mais recente ao mais antigo, estornados incluídos. */
  payments: StudentPayment[];
};

export type StudentFinance = {
  today: string;
  defaultDueDay: number;
  studentStatus: StudentStatus;
  studentArchived: boolean;
  /** Assinatura aberta e não anulada (plano atual), ou null. */
  current: StudentSubscription | null;
  /** Assinaturas encerradas e anuladas, da mais recente à mais antiga. */
  history: StudentSubscription[];
  /** As STUDENT_INVOICES_LIMIT mensalidades mais recentes (por competência), com os pagamentos. */
  invoices: StudentInvoice[];
  /** Soma do que falta pagar nas mensalidades em aberto e parciais do aluno (todas, não só as listadas). */
  pendingCents: number;
  /** Quanto disso já venceu. */
  overdueCents: number;
};

type SubscriptionDbRow = {
  id: string;
  plan_id: string;
  starts_on: string;
  ends_on: string | null;
  discount_kind: DiscountKind;
  discount_value: number | null;
  due_day: number | null;
  notes: string | null;
  created_at: string;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  membership_plans: { name: string; amount_cents: number; archived_at: string | null };
};

/** O aluno com as mudanças de status dele: é o que diz se ele treinava quando a mensalidade saiu. */
type StatusHistory = {
  status: StudentStatus;
  student_status_events: { from_status: StudentStatus | null; changed_at: string }[];
};
const STATUS_HISTORY = "status, student_status_events(from_status, changed_at)";

/** O aluno já estava parado nesse instante? */
function wasAway({ status, student_status_events }: StatusHistory, at: string): boolean {
  const changes = student_status_events
    .map((e) => ({ from: e.from_status, changedAt: e.changed_at }))
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt));
  return isAway(statusOn(status, changes, at));
}

/**
 * Linha do banco → assinatura (exportada para os testes). `names`: nome por conta (quem anulou);
 * `billed` e `cancelled`: as competências das mensalidades não canceladas e das canceladas por
 * assinatura, em ordem.
 */
export function mapSubscriptionRow(
  r: SubscriptionDbRow,
  defaultDueDay: number,
  names: ReadonlyMap<string, string> = new Map(),
  billed: ReadonlyMap<string, string[]> = new Map(),
  cancelled: ReadonlyMap<string, string[]> = new Map(),
): StudentSubscription {
  const plan = r.membership_plans;
  const discount = discountCents(plan.amount_cents, r.discount_kind, r.discount_value);
  return {
    id: r.id,
    planId: r.plan_id,
    planName: plan.name,
    planAmountCents: plan.amount_cents,
    planArchived: plan.archived_at !== null,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    discountKind: r.discount_kind,
    discountValue: r.discount_value,
    discountCents: discount,
    expectedAmountCents: plan.amount_cents - discount,
    dueDay: r.due_day,
    effectiveDueDay: r.due_day ?? defaultDueDay,
    notes: r.notes,
    createdAt: r.created_at,
    voidedAt: r.voided_at,
    voidReason: r.void_reason,
    voidedByName: r.voided_by ? (names.get(r.voided_by) ?? null) : null,
    billedCompetences: billed.get(r.id) ?? [],
    cancelledCompetences: cancelled.get(r.id) ?? [],
  };
}

/**
 * Seção "Mensalidades" da ficha do aluno (dono, admin e financeiro): plano atual com o desconto,
 * histórico de planos, mensalidades recentes com pagamentos e estornos, e o saldo devedor. null
 * quando o aluno não existe nesta academia.
 */
export async function getStudentFinance(
  academyId: string,
  studentId: string,
): Promise<StudentFinance | null> {
  if (!isUuid(studentId)) return null;
  const supabase = await createClient();
  const [student, settings] = await Promise.all([
    supabase
      .from("students")
      .select(`archived_at, ${STATUS_HISTORY}`)
      .eq("academy_id", academyId)
      .eq("id", studentId)
      .maybeSingle(),
    getFinanceSettings(academyId),
  ]);
  if (student.error) throw new Error(STUDENT_ERROR);
  if (!student.data) return null;
  const statuses: StatusHistory = student.data;
  const { today, defaultDueDay } = settings;

  const [subs, invoices, all] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("student_subscriptions")
          .select(
            "id, plan_id, starts_on, ends_on, discount_kind, discount_value, due_day, notes, created_at, voided_at, voided_by, void_reason, membership_plans!inner(name, amount_cents, archived_at)",
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          .eq("student_id", studentId)
          .order("starts_on", { ascending: false })
          // A anulada e a que entrou no lugar dela começam no mesmo dia: a mais nova primeiro.
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      STUDENT_ERROR,
    ),
    supabase
      .from("invoices")
      .select(
        "id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status, cancel_reason, cancelled_at, generated_at, membership_plans!inner(name), payments(id, amount_cents, paid_on, method, reference, recorded_by, recorded_at, reversed_by, reversed_at, reversal_reason)",
      )
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .order("competence", { ascending: false })
      .order("id")
      .limit(STUDENT_INVOICES_LIMIT),
    // Todas, em todas as páginas: os totais "A receber" e "Vencido" nunca saem cortados (revisão SEC,
    // L1), e cada ligação sabe os meses que a impedem de ser anulada e os que não saem de novo sozinhos.
    fetchAllRows(
      (from, to) =>
        supabase
          .from("invoices")
          .select("id, subscription_id, competence, status, amount_cents, paid_cents, due_on", {
            count: "exact",
          })
          .eq("academy_id", academyId)
          .eq("student_id", studentId)
          .order("competence")
          .order("id")
          .range(from, to),
      STUDENT_ERROR,
    ),
  ]);
  if (invoices.error) throw new Error(STUDENT_ERROR);

  type PaymentDbRow = {
    id: string;
    amount_cents: number;
    paid_on: string;
    method: PaymentMethod;
    reference: string | null;
    recorded_by: string;
    recorded_at: string;
    reversed_by: string | null;
    reversed_at: string | null;
    reversal_reason: string | null;
  };
  const invoiceRows = (invoices.data ?? []) as unknown as (Omit<
    InvoiceDbRow,
    "student_id" | "students" | "payments"
  > & { subscription_id: string; generated_at: string; payments: PaymentDbRow[] | null })[];
  const names = await profileNames([
    ...subs.map((s) => s.voided_by),
    ...invoiceRows.flatMap((i) =>
      (i.payments ?? []).flatMap((p) => [p.recorded_by, p.reversed_by]),
    ),
  ]);

  let pendingCents = 0;
  let overdueCents = 0;
  const billed = new Map<string, string[]>();
  const cancelled = new Map<string, string[]>();
  for (const i of all) {
    const left = balanceCents(i.status, i.amount_cents, i.paid_cents);
    pendingCents += left;
    if (isOverdue(i.status, i.due_on, today)) overdueCents += left;
    const months = i.status === "cancelled" ? cancelled : billed;
    months.set(i.subscription_id, [...(months.get(i.subscription_id) ?? []), i.competence]);
  }

  const subscriptions = subs.map((s) =>
    mapSubscriptionRow(s as unknown as SubscriptionDbRow, defaultDueDay, names, billed, cancelled),
  );
  const isCurrent = (s: StudentSubscription) => s.endsOn === null && s.voidedAt === null;
  const current = subscriptions.find(isCurrent) ?? null;
  const history = subscriptions.filter((s) => !isCurrent(s));

  return {
    today,
    defaultDueDay,
    studentStatus: student.data.status,
    studentArchived: student.data.archived_at !== null,
    current,
    history,
    invoices: invoiceRows.map((i) => ({
      id: i.id,
      studentId,
      subscriptionId: i.subscription_id,
      generatedAt: i.generated_at,
      billedAway: wasAway(statuses, i.generated_at),
      planId: i.plan_id,
      planName: i.membership_plans.name,
      competence: i.competence,
      dueOn: i.due_on,
      baseAmountCents: i.base_amount_cents,
      discountCents: i.discount_cents,
      amountCents: i.amount_cents,
      paidCents: i.paid_cents,
      balanceCents: balanceCents(i.status, i.amount_cents, i.paid_cents),
      status: i.status,
      displayStatus: invoiceDisplayStatus(i.status, i.due_on, today),
      overdue: isOverdue(i.status, i.due_on, today),
      cancelReason: i.cancel_reason,
      cancelledAt: i.cancelled_at,
      payments: [...(i.payments ?? [])]
        .sort(
          (a, b) =>
            b.paid_on.localeCompare(a.paid_on) || b.recorded_at.localeCompare(a.recorded_at),
        )
        .map((p) => ({
          id: p.id,
          amountCents: p.amount_cents,
          paidOn: p.paid_on,
          method: p.method,
          reference: p.reference,
          recordedAt: p.recorded_at,
          recordedByName: names.get(p.recorded_by) ?? null,
          reversed: p.reversed_at !== null,
          reversedAt: p.reversed_at,
          reversalReason: p.reversal_reason,
          reversedByName: p.reversed_by ? (names.get(p.reversed_by) ?? null) : null,
        })),
    })),
    pendingCents,
    overdueCents,
  };
}

/**
 * Nomes de quem registrou e estornou (payments.recorded_by/reversed_by não têm FK: o histórico
 * sobrevive à conta) e de quem anulou a ligação (voided_by, nulo se a conta for apagada). O RLS de
 * profiles só mostra quem divide academia com o usuário; quem saiu fica fora do mapa (a tela
 * mostra "conta removida" ou similar). Conta que ainda não tem nome não é conta removida.
 */
export async function profileNames(
  ids: readonly (string | null)[],
  unnamed = "Pessoa sem nome",
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null && isUuid(id)))];
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", unique)
    .limit(PAGE_ROWS);
  if (error) throw new Error(STUDENT_ERROR);
  return new Map((data ?? []).map((p) => [p.id, p.full_name || unnamed]));
}

// ---------------------------------------------------------------- prévia da geração

export type InvoiceGenerationPreview = GenerationPreview & { competence: string };

/**
 * O que "Gerar mensalidades de {mês}" faria agora, antes de confirmar: quantas cria, quantas vencem
 * depois do dia combinado, quem já saiu e quem teve a do mês cancelada. Lê as tabelas pelo RLS e
 * aplica a mesma regra de generate_invoices (previewGeneration). É uma prévia: entre a leitura e o
 * clique alguém pode gerar ou mudar uma assinatura; o número final é o que a RPC devolve. As que só
 * começam depois do mês, e as que acabaram no mês anterior, também vêm: não cobram nele, mas mudam a saída que a
 * ficha oferece (planSteps). De quem não está treinando vêm também as mensalidades dessas ligações em todos os outros
 * meses: é por elas que se sabe se o plano já foi cobrado alguma vez, e se a deste mês falta cancelar.
 */
export async function previewInvoiceGeneration(
  academyId: string,
  competence: string,
): Promise<InvoiceGenerationPreview> {
  if (!isCompetence(competence)) throw new Error(PREVIEW_ERROR);
  const supabase = await createClient();
  const previous = addMonths(competence, -1);
  const [{ today, defaultDueDay }, subs, invoices, nearby] = await Promise.all([
    getFinanceSettings(academyId),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("student_subscriptions")
          .select(
            "id, student_id, starts_on, ends_on, due_day, discount_kind, discount_value, voided_at, membership_plans!inner(amount_cents), students!inner(full_name, status, archived_at)",
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          .or(`ends_on.is.null,ends_on.gte.${previous}`)
          .order("id")
          .range(from, to),
      PREVIEW_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("invoices")
          .select("id, subscription_id, student_id, status, generated_at", { count: "exact" })
          .eq("academy_id", academyId)
          .eq("competence", competence)
          .order("id")
          .range(from, to),
      PREVIEW_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("invoices")
          .select(
            `student_id, subscription_id, competence, status, generated_at, students!inner(${STATUS_HISTORY}), student_subscriptions!inner(ends_on)`,
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          .neq("competence", competence)
          .in("students.status", AWAY_STATUSES)
          .or(`ends_on.is.null,ends_on.gte.${previous}`, {
            referencedTable: "student_subscriptions",
          })
          .order("id")
          .range(from, to),
      PREVIEW_ERROR,
    ),
  ]);
  const away = new Map(nearby.map((i) => [i.student_id, i.students]));
  const preview = previewGeneration(
    competence,
    subs.map((s) => ({
      subscriptionId: s.id,
      studentId: s.student_id,
      studentName: s.students.full_name,
      studentStatus: s.students.status,
      startsOn: s.starts_on,
      endsOn: s.ends_on,
      dueDay: s.due_day,
      planAmountCents: s.membership_plans.amount_cents,
      discountKind: s.discount_kind,
      discountValue: s.discount_value,
      studentArchived: s.students.archived_at !== null,
      voided: s.voided_at !== null,
    })),
    invoices.map((i) => ({
      id: i.id,
      subscriptionId: i.subscription_id,
      studentId: i.student_id,
      status: i.status,
      generatedAt: i.generated_at,
      billedAway: away.has(i.student_id) && wasAway(away.get(i.student_id)!, i.generated_at),
    })),
    {
      today,
      defaultDueDay,
      nearby: nearby.map((i) => ({
        subscriptionId: i.subscription_id,
        studentId: i.student_id,
        competence: i.competence,
        status: i.status,
        generatedAt: i.generated_at,
      })),
    },
  );
  return { ...preview, competence };
}

/**
 * Alunos não arquivados que ficam sem mensalidade porque ninguém ligou um plano, ativos e experimentais:
 * nenhuma ligação não anulada está aberta ou termina de `competence` em diante. Plano que ainda vai começar
 * conta, e bolsa também é plano. Quem separa é o banco (recurso embutido vazio): não vêm nem os alunos
 * com plano nem as ligações deles. `today` é o dia da academia: os experimentais trazem há quantos dias
 * entraram, pela data de matrícula. Só para quem gera (dono e financeiro): a quem não lê as ligações, o
 * RLS as esconde, e todos pareceriam sem plano. Presença e observação o financeiro não lê, e por isso não
 * entram aqui.
 */
export async function listWithoutPlan(
  academyId: string,
  competence: string,
  today: string,
): Promise<StudentsWithoutPlan> {
  if (!isCompetence(competence)) throw new Error(WITHOUT_PLAN_ERROR);
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("students")
        .select("id, full_name, status, enrolled_on, student_subscriptions()", { count: "exact" })
        .eq("academy_id", academyId)
        .in("status", ["active", "experimental"])
        .is("archived_at", null)
        .is("student_subscriptions.voided_at", null)
        .or(planCountsIn(competence), { referencedTable: "student_subscriptions" })
        .is("student_subscriptions", null)
        .order("id")
        .range(from, to),
    WITHOUT_PLAN_ERROR,
  );
  const students = rows
    .map((s) => ({
      student: { id: s.id, name: s.full_name, status: s.status },
      days: Math.max(0, daysBetween(s.enrolled_on, today)),
    }))
    .sort(
      (a, b) =>
        byPtName(a.student.name, b.student.name) || a.student.id.localeCompare(b.student.id),
    );
  return {
    active: students.filter((s) => s.student.status === "active").map((s) => s.student),
    trial: students
      .filter((s) => s.student.status === "experimental")
      .map(({ student, days }) => ({ ...student, days }))
      .sort((a, b) => b.days - a.days),
  };
}

// ---------------------------------------------------------------- escopo (Server Actions)

// Ids que vêm do cliente são conferidos contra a academia da URL ANTES da RPC (como em turmas e
// graduação): a RPC autoriza na academia do próprio registro, e sem esta conferência quem é de
// duas academias mexeria na B pela URL da A. As funções abaixo devolvem o aluno dono do registro,
// que a ação também usa para revalidar a ficha certa; null = fora desta academia ou inexistente.

/** O plano é desta academia (arquivado ou não)? */
export async function planInAcademy(academyId: string, planId: string): Promise<boolean> {
  if (!isUuid(planId)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("membership_plans")
    .select("id")
    .eq("academy_id", academyId)
    .eq("id", planId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data !== null;
}

/** Aluno e último dia (null: aberta) da assinatura, se ela é desta academia; senão null. */
export async function subscriptionInAcademy(
  academyId: string,
  subscriptionId: string,
): Promise<{ studentId: string; endsOn: string | null } | null> {
  if (!isUuid(subscriptionId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_subscriptions")
    .select("student_id, ends_on")
    .eq("academy_id", academyId)
    .eq("id", subscriptionId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data && { studentId: data.student_id, endsOn: data.ends_on };
}

/** Aluno da mensalidade, se ela é desta academia; senão null. */
export async function invoiceStudentId(
  academyId: string,
  invoiceId: string,
): Promise<string | null> {
  if (!isUuid(invoiceId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("student_id")
    .eq("academy_id", academyId)
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data?.student_id ?? null;
}

/** Quem parou (afastado, inativo, cancelado ou arquivado) continua com um plano aberto? */
export async function stoppedWithOpenPlan(academyId: string, studentId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select("status, archived_at, student_subscriptions(id)")
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .is("student_subscriptions.ends_on", null)
    .is("student_subscriptions.voided_at", null)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  if (!data || !(isAway(data.status) || data.archived_at !== null)) return false;
  return data.student_subscriptions.length > 0;
}

/**
 * Aluno e pagamentos (estornados incluídos) da mensalidade, se ela é desta academia; senão null. Com
 * os pagamentos de antes, a ação sabe se a RPC gravou agora ou devolveu o de um envio anterior.
 */
export async function invoiceForPayment(
  academyId: string,
  invoiceId: string,
): Promise<{ studentId: string; paymentIds: string[] } | null> {
  if (!isUuid(invoiceId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("student_id, payments(id)")
    .eq("academy_id", academyId)
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data && { studentId: data.student_id, paymentIds: data.payments.map((p) => p.id) };
}

/** Aluno da mensalidade do pagamento, se ele é desta academia; senão null. */
export async function paymentStudentId(
  academyId: string,
  paymentId: string,
): Promise<string | null> {
  if (!isUuid(paymentId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select("invoices!inner(student_id)")
    .eq("academy_id", academyId)
    .eq("id", paymentId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data?.invoices.student_id ?? null;
}

/**
 * O recibo de um pagamento, se ele é desta academia, e com quem falar. "reversed": foi estornado, e estornado não tem
 * recibo. O que falta é o de agora, e não o do dia do pagamento.
 */
export async function getPaymentReceipt(
  academyId: string,
  paymentId: string,
): Promise<{ receipt: Omit<Receipt, "academyName">; contact: AlertContact } | "reversed" | null> {
  if (!isUuid(paymentId)) return null;
  const supabase = await createClient();
  const [{ data, error }, { timezone }] = await Promise.all([
    supabase
      .from("payments")
      .select(
        `amount_cents, paid_on, method, recorded_by, reversed_at, invoices!inner(competence, status, amount_cents, paid_cents, students!inner(full_name, ${CONTACT_COLUMNS}))`,
      )
      .eq("academy_id", academyId)
      .eq("id", paymentId)
      .maybeSingle(),
    getAcademySettings(academyId),
  ]);
  if (error) throw new Error("Falha ao preparar o recibo.");
  if (!data) return null;
  if (data.reversed_at !== null) return "reversed";
  const invoice = data.invoices;
  const names = await profileNames([data.recorded_by], "");
  return {
    receipt: {
      studentName: invoice.students.full_name,
      competence: invoice.competence,
      amountCents: data.amount_cents,
      method: data.method,
      paidOn: data.paid_on,
      balanceCents: balanceCents(invoice.status, invoice.amount_cents, invoice.paid_cents),
      receivedBy: names.get(data.recorded_by) || null,
    },
    contact: contactFor(invoice.students, todayIn(timezone)),
  };
}
