import "server-only";

import { todayIn } from "@/lib/classes/domain";
import { STUDENT_SEARCH_LIMIT, studentSearchTerm } from "@/lib/classes/search";
import { byPtName, isUuid } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import {
  addMonths,
  balanceCents,
  competenceOf,
  type DiscountKind,
  type GenerationPreview,
  type InvoiceDisplayStatus,
  invoiceDisplayStatus,
  type InvoiceFilter,
  type InvoiceStatus,
  isCompetence,
  isOverdue,
  lastDayOf,
  type PaymentMethod,
  previewGeneration,
} from "@/lib/finance/domain";
import { discountCents } from "@/lib/finance/money";
import { fetchAllRows, PAGE_ROWS } from "@/lib/paging";
import type { StudentStatus } from "@/lib/students/domain";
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
};

export type InvoiceListQuery = {
  /** Competência ("AAAA-MM-01"); nula = o mês de hoje. */
  competence?: string | null;
  /** Padrão "all" (inclusive canceladas). Ver INVOICE_FILTERS. */
  filter?: InvoiceFilter;
  /** Nome do aluno (sem acento) ou matrícula, como a busca de alunos. */
  q?: string;
};

export type InvoiceList = {
  competence: string;
  today: string;
  items: InvoiceListItem[];
};

const INVOICE_COLUMNS =
  "id, student_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status, cancel_reason, cancelled_at, students!inner(full_name, registration_number, status, archived_at), membership_plans!inner(name)";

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
  };
  membership_plans: { name: string };
};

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
  };
}

/**
 * Mensalidades de um mês, com filtro de situação (inclusive a calculada "overdue", no fuso da
 * academia) e busca por nome ou matrícula. Ordem: vencimento, depois nome do aluno. Lê todas as
 * páginas (fetchAllRows): uma academia tem algumas centenas por mês.
 */
export async function listInvoices(
  academyId: string,
  query: InvoiceListQuery = {},
): Promise<InvoiceList> {
  const { today, currentCompetence } = await getFinanceSettings(academyId);
  const competence = query.competence ?? currentCompetence;
  if (!isCompetence(competence)) return { competence, today, items: [] };
  const filter = query.filter ?? "all";
  const search = query.q ? studentSearchTerm(query.q) : null;
  // Busca de uma letra só (ou só símbolos) não filtra nada: devolve vazio em vez de tudo.
  if (query.q && query.q.trim() !== "" && !search) return { competence, today, items: [] };

  const supabase = await createClient();
  const rows = await fetchAllRows<InvoiceDbRow>((from, to) => {
    let q = supabase
      .from("invoices")
      .select(INVOICE_COLUMNS, { count: "exact" })
      .eq("academy_id", academyId)
      .eq("competence", competence);
    switch (filter) {
      case "pending":
        q = q.in("status", ["open", "partial"]);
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
    if (search) {
      q =
        search.registrationNumber !== null
          ? q.or(
              `search_name.ilike.%${search.term}%,registration_number.eq.${search.registrationNumber}`,
              { referencedTable: "students" },
            )
          : q.ilike("students.search_name", `%${search.term}%`);
    }
    return q.order("due_on").order("id").range(from, to) as unknown as PromiseLike<{
      data: InvoiceDbRow[] | null;
      error: unknown;
      count?: number | null;
    }>;
  }, INVOICES_ERROR);

  const items = rows
    .map((r) => mapInvoiceRow(r, today))
    .sort(
      (a, b) =>
        a.dueOn.localeCompare(b.dueOn) ||
        byPtName(a.studentName, b.studentName) ||
        a.registrationNumber - b.registrationNumber,
    );
  return { competence, today, items };
}

// ---------------------------------------------------------------- planos

export type MembershipPlan = {
  id: string;
  name: string;
  amountCents: number;
  description: string | null;
  archived: boolean;
  archivedAt: string | null;
  /** Assinaturas abertas (alunos ligados agora). Com alguma, o plano não pode ser arquivado. */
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
          .select("id, name, amount_cents, description, archived_at", { count: "exact" })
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
      .select("id, name, amount_cents, description, archived_at")
      .eq("academy_id", academyId)
      .eq("id", planId)
      .maybeSingle(),
    supabase
      .from("student_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academyId)
      .eq("plan_id", planId)
      .is("ends_on", null),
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
  "studentName" | "registrationNumber" | "studentStatus" | "studentArchived"
> & {
  /** Pagamentos, do mais recente ao mais antigo, estornados incluídos. */
  payments: StudentPayment[];
};

export type StudentFinance = {
  today: string;
  defaultDueDay: number;
  studentStatus: StudentStatus;
  studentArchived: boolean;
  /** Assinatura aberta (plano atual), ou null. */
  current: StudentSubscription | null;
  /** Assinaturas encerradas, da mais recente à mais antiga. */
  history: StudentSubscription[];
  /** As STUDENT_INVOICES_LIMIT mensalidades mais recentes (por competência), com os pagamentos. */
  invoices: StudentInvoice[];
  /** Soma do que falta pagar nas mensalidades em aberto e parciais do aluno (todas, não só as listadas). */
  pendingCents: number;
  /** Quanto disso já venceu. */
  overdueCents: number;
  /**
   * Aluno inativo, cancelado ou arquivado com assinatura aberta: a tela avisa e alguém decide
   * encerrar (regra 9; nada se encerra sozinho).
   */
  inactiveWithOpenSubscription: boolean;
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
  membership_plans: { name: string; amount_cents: number; archived_at: string | null };
};

/** Linha do banco → assinatura (exportada para os testes). */
export function mapSubscriptionRow(
  r: SubscriptionDbRow,
  defaultDueDay: number,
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
      .select("status, archived_at")
      .eq("academy_id", academyId)
      .eq("id", studentId)
      .maybeSingle(),
    getFinanceSettings(academyId),
  ]);
  if (student.error) throw new Error(STUDENT_ERROR);
  if (!student.data) return null;
  const { today, defaultDueDay } = settings;

  const [subs, invoices, pending] = await Promise.all([
    supabase
      .from("student_subscriptions")
      .select(
        "id, plan_id, starts_on, ends_on, discount_kind, discount_value, due_day, notes, created_at, membership_plans!inner(name, amount_cents, archived_at)",
      )
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .order("starts_on", { ascending: false })
      .order("id")
      .limit(PAGE_ROWS),
    supabase
      .from("invoices")
      .select(
        "id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status, cancel_reason, cancelled_at, membership_plans!inner(name), payments(id, amount_cents, paid_on, method, reference, recorded_by, recorded_at, reversed_by, reversed_at, reversal_reason)",
      )
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .order("competence", { ascending: false })
      .order("id")
      .limit(STUDENT_INVOICES_LIMIT),
    supabase
      .from("invoices")
      .select("amount_cents, paid_cents, due_on")
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .in("status", ["open", "partial"])
      .limit(PAGE_ROWS),
  ]);
  if (subs.error || invoices.error || pending.error) throw new Error(STUDENT_ERROR);

  const subscriptions = (subs.data ?? []).map((s) =>
    mapSubscriptionRow(s as unknown as SubscriptionDbRow, defaultDueDay),
  );
  const current = subscriptions.find((s) => s.endsOn === null) ?? null;
  const history = subscriptions.filter((s) => s.endsOn !== null);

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
    "student_id" | "students"
  > & { payments: PaymentDbRow[] | null })[];
  const names = await profileNames(
    invoiceRows.flatMap((i) => (i.payments ?? []).flatMap((p) => [p.recorded_by, p.reversed_by])),
  );

  let pendingCents = 0;
  let overdueCents = 0;
  for (const i of pending.data ?? []) {
    const left = Math.max(0, i.amount_cents - i.paid_cents);
    pendingCents += left;
    if (i.due_on < today) overdueCents += left;
  }

  const inactive =
    student.data.archived_at !== null ||
    student.data.status === "inactive" ||
    student.data.status === "cancelled";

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
    inactiveWithOpenSubscription: inactive && current !== null,
  };
}

/**
 * Nomes de quem registrou e estornou (payments.recorded_by/reversed_by não têm FK: o histórico
 * sobrevive à conta). O RLS de profiles só mostra quem divide academia com o usuário; quem saiu
 * fica sem nome (a tela mostra "conta removida" ou similar).
 */
async function profileNames(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null && isUuid(id)))];
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", unique)
    .limit(PAGE_ROWS);
  if (error) throw new Error(STUDENT_ERROR);
  return new Map((data ?? []).map((p) => [p.id, p.full_name]));
}

// ---------------------------------------------------------------- prévia da geração

export type InvoiceGenerationPreview = GenerationPreview & { competence: string };

/**
 * Quantas mensalidades "Gerar mensalidades de {mês}" criaria agora (a contagem antes de
 * confirmar). Lê as tabelas pelo RLS e aplica a mesma regra de generate_invoices
 * (previewGeneration: uma por aluno e mês). É uma prévia: entre a leitura e o clique alguém pode gerar ou mudar uma
 * assinatura; o número final é o que a RPC devolve.
 */
export async function previewInvoiceGeneration(
  academyId: string,
  competence: string,
): Promise<InvoiceGenerationPreview> {
  if (!isCompetence(competence)) throw new Error(PREVIEW_ERROR);
  const last = lastDayOf(competence);
  const supabase = await createClient();
  const [subs, invoices] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("student_subscriptions")
          .select(
            "id, student_id, starts_on, ends_on, discount_kind, discount_value, membership_plans!inner(amount_cents), students!inner(archived_at)",
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          .lte("starts_on", last)
          .or(`ends_on.is.null,ends_on.gte.${competence}`)
          .order("id")
          .range(from, to),
      PREVIEW_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("invoices")
          .select("id, subscription_id, student_id, status", { count: "exact" })
          .eq("academy_id", academyId)
          .eq("competence", competence)
          .order("id")
          .range(from, to),
      PREVIEW_ERROR,
    ),
  ]);
  const preview = previewGeneration(
    competence,
    subs.map((s) => ({
      subscriptionId: s.id,
      studentId: s.student_id,
      startsOn: s.starts_on,
      endsOn: s.ends_on,
      planAmountCents: s.membership_plans.amount_cents,
      discountKind: s.discount_kind,
      discountValue: s.discount_value,
      studentArchived: s.students.archived_at !== null,
    })),
    invoices.map((i) => ({
      subscriptionId: i.subscription_id,
      studentId: i.student_id,
      status: i.status,
    })),
  );
  return { ...preview, competence };
}

// ---------------------------------------------------------------- alunos sem plano

export type StudentWithoutPlan = { id: string; fullName: string; registrationNumber: number };

/**
 * Busca alunos não arquivados que podem receber plano (experimental, ativo ou trancado), por nome
 * ou matrícula, até STUDENT_SEARCH_LIMIT, marcando quem já tem plano aberto (`hasPlan`).
 */
export async function searchStudentsForPlan(
  academyId: string,
  query: string,
): Promise<(StudentWithoutPlan & { hasPlan: boolean })[]> {
  const search = studentSearchTerm(query);
  if (!search) return [];
  const supabase = await createClient();
  let q = supabase
    .from("students")
    .select("id, full_name, registration_number")
    .eq("academy_id", academyId)
    .is("archived_at", null)
    .in("status", ["experimental", "active", "on_leave"]);
  q =
    search.registrationNumber !== null
      ? q.or(
          `search_name.ilike.%${search.term}%,registration_number.eq.${search.registrationNumber}`,
        )
      : q.ilike("search_name", `%${search.term}%`);
  const { data, error } = await q
    .order("full_name")
    .order("registration_number")
    .limit(STUDENT_SEARCH_LIMIT);
  if (error) throw new Error("Falha ao buscar alunos.");
  const students = data ?? [];
  if (students.length === 0) return [];
  const { data: open, error: openError } = await supabase
    .from("student_subscriptions")
    .select("student_id")
    .eq("academy_id", academyId)
    .is("ends_on", null)
    .in(
      "student_id",
      students.map((s) => s.id),
    );
  if (openError) throw new Error("Falha ao buscar alunos.");
  const withPlan = new Set((open ?? []).map((s) => s.student_id));
  return students.map((s) => ({
    id: s.id,
    fullName: s.full_name,
    registrationNumber: s.registration_number,
    hasPlan: withPlan.has(s.id),
  }));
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

async function ownerStudent(
  table: "student_subscriptions" | "invoices",
  academyId: string,
  id: string,
): Promise<string | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .select("student_id")
    .eq("academy_id", academyId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data?.student_id ?? null;
}

/** Aluno da assinatura, se ela é desta academia; senão null. */
export const subscriptionStudentId = (academyId: string, subscriptionId: string) =>
  ownerStudent("student_subscriptions", academyId, subscriptionId);

/** Aluno da mensalidade, se ela é desta academia; senão null. */
export const invoiceStudentId = (academyId: string, invoiceId: string) =>
  ownerStudent("invoices", academyId, invoiceId);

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
