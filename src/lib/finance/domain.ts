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
 * - due_soon: em aberto ou parcial que vence de hoje a 7 dias, de qualquer mês (Sprint 19a);
 * - overdue: em aberto ou parcial com vencimento antes de hoje (fuso da academia);
 * - open / partial / paid / cancelled: a situação guardada no banco.
 */
export const INVOICE_FILTERS = [
  "all",
  "pending",
  "due_soon",
  "overdue",
  "open",
  "partial",
  "paid",
  "cancelled",
] as const;
/** Quantos dias à frente "Vence em breve" olha, além de hoje. */
export const DUE_SOON_DAYS = 7;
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
  due_soon: "Vence em breve",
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

/**
 * O vencimento da mensalidade de `competence` gerada hoje: o dia combinado, nunca antes do início do plano. Se ele
 * seria hoje ou antes, passa para daqui a 7 dias (`moved`); a de um mês que já passou mantém a data.
 */
export function generatedDueOn(
  { competence, dueDay, startsOn }: { competence: string; dueDay: number; startsOn: string },
  today: string,
): { dueOn: string; moved: boolean } {
  const agreed = dueDate(competence, dueDay);
  const dueOn = agreed > startsOn ? agreed : startsOn;
  const moved = dueOn <= today && competence >= competenceOf(today);
  return { dueOn: moved ? addDaysIso(today, 7) : dueOn, moved };
}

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
  generatedAt: string;
  /** Saiu com o aluno já parado (isAway), e não quando ele ainda treinava. */
  billedAway: boolean;
};

/** De quem não está treinando: uma mensalidade de outro mês, das ligações que ainda contam para este. */
export type NearbyInvoice = Omit<ExistingInvoice, "id" | "billedAway"> & { competence: string };

/** Aluno citado na prévia, com o link para a ficha. */
export type GenerationStudent = { id: string; name: string; status: StudentStatus };

/** Quem parou (afastado, inativo, cancelado ou arquivado) com a mensalidade do mês em aberto ou parcial. */
export type StoppedOwing = GenerationStudent & { archived: boolean; balanceCents: number };

/** Experimental sem plano: `days` conta da data de matrícula até hoje, no dia da academia. */
export type TrialStudent = GenerationStudent & { days: number };

/**
 * O filtro (PostgREST) da ligação que ainda conta no mês: aberta, ou que termina dele em diante. Com a ligação não
 * anulada, é a regra de "Ativos sem plano" (listWithoutPlan) e de "Alunos para completar" (listStudents).
 */
export const planCountsIn = (competence: string) => `ends_on.is.null,ends_on.gte.${competence}`;

/** Quem está sem plano: os ativos, por nome, e os experimentais, de quem entrou há mais tempo ao mais novo. */
export type StudentsWithoutPlan = { active: GenerationStudent[]; trial: TrialStudent[] };

/** O botão da ficha que para a cobrança: "Encerrar plano", "Corrigir último dia" ou "Anular ligação". */
export type PlanExit = "end" | "correct" | "void";

// Nas funções abaixo, `links` são as ligações não anuladas do aluno, da mais antiga à mais nova.

/** Uma ligação do aluno com um plano, só com o que decide de que meses sai mensalidade. */
export type BillingLink = {
  startsOn: string;
  endsOn: string | null;
  /** Gera mensalidade: não é bolsa, e o desconto não zera. */
  charges: boolean;
  /** Os meses em que uma mensalidade desta ligação vale, e os que têm alguma cancelada. */
  billed: readonly string[];
  cancelled: readonly string[];
};

/** De qual ligação é o mês: das que valem nele, a que começou primeiro. */
export function linkOfMonth<T extends Pick<BillingLink, "startsOn" | "endsOn">>(
  links: readonly T[],
  month: string,
): T | undefined {
  return links.find(
    (l) => competenceOf(l.startsOn) <= month && (l.endsOn === null || l.endsOn >= month),
  );
}

/**
 * A mensalidade do mês: "billed" já saiu; "due" sai se alguém gerar o mês; "cancelled" foi cancelada, e só sai
 * em "Gerar de novo". null: ninguém cobra o mês. É a regra de previewGeneration, para um aluno.
 */
export type MonthState = "billed" | "due" | "cancelled" | null;

export function monthState(links: readonly BillingLink[], month: string): MonthState {
  const link = linkOfMonth(links, month);
  if (link?.billed.includes(month)) return "billed";
  if (!link?.charges) return null;
  return link.cancelled.includes(month) ? "cancelled" : "due";
}

/** O primeiro mês que ainda sai se alguém o gerar, de `from` em diante ou desde o começo. null: nenhum. */
export function nextDueMonth(links: readonly BillingLink[], from = ""): string | null {
  for (const { startsOn, endsOn, charges } of links) {
    let month = competenceOf(startsOn) > from ? competenceOf(startsOn) : from;
    while (charges && (endsOn === null || month <= endsOn)) {
      if (monthState(links, month) === "due") return month;
      month = addMonths(month, 1);
    }
  }
  return null;
}

/** O último mês, passado ou à frente, que ainda sai se alguém o gerar. O plano aberto não tem último. null: nenhum. */
export function lastDueMonth(links: readonly BillingLink[]): string | null {
  for (const { startsOn, endsOn, charges } of links.toReversed()) {
    let month = charges && endsOn ? competenceOf(endsOn) : "";
    while (month >= competenceOf(startsOn)) {
      if (monthState(links, month) === "due") return month;
      month = addMonths(month, -1);
    }
  }
  return null;
}

/**
 * "Anular ligação" tira o mês da conta? É o único jeito antes de uma mensalidade que fica, porque o banco recusa um
 * último dia ali, e só serve se os planos que cobrariam o mês nunca foram cobrados.
 */
function voidFrees(links: readonly BillingLink[], month: string, today: string): boolean {
  const payer = linkOfMonth(links, month);
  if (!payer?.charges) return true;
  const rest = links.filter((link) => link !== payer);
  if (payer.billed.length > 0 || !voidFrees(rest, month, today)) return false;
  // Se ele acaba noutro mês, esse pode passar para o plano seguinte. Um que já passou e ainda sairia fica como
  // estava. O de hoje, ou um cancelado, voltaria a sair: aí só serve se esse outro plano também se anula.
  const end = competenceOf(payer.endsOn ?? month);
  const stays = end < competenceOf(today) && monthState(links, end) === "due";
  return end === month || stays || voidFrees(rest, end, today);
}

/**
 * O primeiro mês, de `month` em diante, que tem de sair da conta de quem para de pagar: o que ainda sai, o deste
 * mês, também cancelado, e o que vem, também com a mensalidade já gerada. `kept` é o mês da última mensalidade que
 * fica: até ele, só o que "Anular ligação" tira. null: nenhum.
 */
export function nextMonthToFree(
  links: readonly BillingLink[],
  month: string,
  today: string,
  kept = "",
): string | null {
  const thisMonth = competenceOf(today);
  const nextMonth = addMonths(thisMonth, 1);
  for (let m = month; m <= nextMonth; m = addMonths(m, 1)) {
    const state = monthState(links, m);
    const mustLeave =
      state === "due" || (state === "cancelled" && m === thisMonth) || (state && m === nextMonth);
    if (mustLeave && (m > kept || voidFrees(links, m, today))) return m;
  }
  return nextDueMonth(links, month > nextMonth ? month : addMonths(nextMonth, 1));
}

/** Um passo na ficha: o botão, a ligação dele e até que dia ir. */
export type PlanStep<T extends BillingLink> = {
  exit: PlanExit;
  link: T;
  until: string | null;
};

/**
 * Os passos que tiram `month` e os meses seguintes da conta, com o que o banco aceita (end_subscription e
 * void_subscription) e na ordem em que a ficha os aceita: da última ligação para trás, porque o último dia de um
 * plano só se corrige sem outro depois dele. O mês do último dia é cobrado inteiro, então o plano que cobra o
 * mês acaba até a véspera, ou até a véspera das canceladas dele logo antes, que saem junto. O que começa nesse
 * mês ou depois não acaba antes do início: só anulando. O que ainda não começou e não cobra nenhum mês antes
 * também se anula: encerrar só deixaria um plano que nunca valeu. Até `kept` (o de nextMonthToFree), só se anula. O
 * cartão do Financeiro, a ficha e Mudar status usam esta mesma regra.
 */
export function planSteps<T extends BillingLink>(
  links: readonly T[],
  month: string,
  today: string,
  kept = "",
): PlanStep<T>[] {
  const payer = linkOfMonth(links, month);
  if (!payer) return [];
  const isHis = (m: string) => linkOfMonth(links, m) === payer;
  /** O último mês que fica. */
  let before = addMonths(month, -1);
  while (isHis(before) && monthState(links, before) === "cancelled") before = addMonths(before, -1);
  const undo =
    month <= kept ||
    payer.startsOn > lastDayOf(before) ||
    (payer.startsOn > today && !isHis(before));
  if (undo) {
    // Sem este plano, o mês pode ser do seguinte.
    const others = links.filter((link) => link !== payer);
    const next = nextMonthToFree(others, month, today, kept);
    const steps = next ? planSteps(others, next, today, kept) : [];
    return [...steps, { exit: "void", link: payer, until: null }];
  }
  const later = links.slice(links.indexOf(payer) + 1).toReversed();
  return [
    ...later.map((link): PlanStep<T> => ({ exit: "void", link, until: null })),
    {
      exit: payer.endsOn === null ? "end" : "correct",
      link: payer,
      until: lastDayOf(before),
    },
  ];
}

/**
 * Falta cancelar: a mensalidade em aberto do mês que saiu com o aluno já parado e depois da de um mês à frente. É a
 * que a tela manda cancelar depois de gerar, e cancelada ou paga ela deixa de faltar. No mês de hoje, só com a de um
 * mês à frente já paga: em aberto, quem sai da conta primeiro é ela. `others`: as mensalidades dele.
 */
export function leftToCancel(
  {
    status,
    generatedAt,
    billedAway,
  }: Pick<ExistingInvoice, "status" | "generatedAt" | "billedAway">,
  month: string,
  others: readonly Pick<NearbyInvoice, "competence" | "status" | "generatedAt">[],
  today: string,
): boolean {
  const passed = month < competenceOf(today);
  return (
    status === "open" &&
    billedAway &&
    others.some(
      (i) =>
        i.competence > month &&
        i.generatedAt < generatedAt &&
        (passed || i.status === "paid" || i.status === "partial"),
    )
  );
}

/**
 * Quem não está treinando e entra em `toCreate`. `exit` é o passo da ficha (planSteps), quando é um só e o cartão
 * consegue dizê-lo para o grupo todo. "ahead": já saiu a mensalidade de um mês depois, e o banco recusa o botão e a
 * data que tirariam este. "notice": quem diz os passos, o plano ou o dia é o aviso da ficha. `endsOn` é o da última
 * ligação dele.
 */
export type ChargedStudent = GenerationStudent & {
  endsOn: string | null;
  exit: PlanExit | "ahead" | "notice";
};

/** Um dia de vencimento e quantas das mensalidades de `toCreate` vencem nele. */
export type GenerationDueDate = { dueOn: string; count: number };

export type GenerationPreview = {
  /** Quantas mensalidades generate_invoices criaria agora. */
  toCreate: number;
  /** De quem elas são, por nome. */
  students: GenerationStudent[];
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
  /** Quem parou, por nome, com a mensalidade deste mês já gerada e ainda por cancelar (leftToCancel). */
  toCancel: GenerationStudent[];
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

/** O valor da mensalidade pelo preço de hoje, já com o desconto. */
const amountOf = (c: GenerationCandidate) =>
  c.planAmountCents - discountCents(c.planAmountCents, c.discountKind, c.discountValue);

/** A saída que o cartão do mês diz (ChargedStudent). `nearby`: as mensalidades deste aluno. */
function cardExit(
  candidates: readonly GenerationCandidate[],
  nearby: readonly NearbyInvoice[],
  competence: string,
  today: string,
): ChargedStudent["exit"] {
  const isLive = (i: NearbyInvoice) => i.status !== "cancelled";
  const links = candidates.map((c) => {
    const own = nearby.filter((i) => i.subscriptionId === c.subscriptionId);
    return {
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      charges: amountOf(c) > 0,
      billed: own.filter(isLive).map((i) => i.competence),
      cancelled: own.filter((i) => !isLive(i)).map((i) => i.competence),
    };
  });
  // De um plano nunca cobrado, a ficha tem o botão.
  if (nearby.some((i) => isLive(i) && i.competence > competence))
    return voidFrees(links, competence, today) ? "notice" : "ahead";
  // A cancelada do mês anterior também tem de sair da conta: a ficha começa por ela.
  if (monthState(links, addMonths(competence, -1)) === "cancelled") return "notice";
  const [step, ...others] = planSteps(links, competence, today);
  // Mais de um passo, quem os diz é a ficha.
  if (others.length > 0) return "notice";
  const { exit, link, until } = step!;
  // O cartão fala com o grupo todo: o dia é a véspera do mês, e o "Anular ligação", o do plano aberto que começa
  // no mês ou depois. Outro dia, ou o botão de um dos Planos anteriores, quem diz é o aviso da ficha.
  const forAll =
    exit === "void"
      ? link.endsOn === null && link.startsOn >= competence
      : until === lastDayOf(addMonths(competence, -1));
  return forAll ? exit : "notice";
}

/**
 * Espelho de generate_invoices (migration 20270101000700): por aluno não arquivado, vale a
 * assinatura não anulada em vigor no mês que começou primeiro; não gera se o valor com desconto é
 * zero, se o aluno já tem mensalidade não cancelada no mês ou se a desta assinatura foi cancelada (a
 * não ser que ela venha em p_cancelled_invoice_ids). Do mês de hoje em diante, a que venceria hoje ou
 * antes vale hoje + 7. `nearby` só muda o que se diz de quem não está treinando.
 */
export function previewGeneration(
  competence: string,
  candidates: readonly GenerationCandidate[],
  existing: readonly ExistingInvoice[],
  {
    today,
    defaultDueDay,
    nearby,
  }: { today: string; defaultDueDay: number; nearby: readonly NearbyInvoice[] },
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
  const dueOf = (c: GenerationCandidate) =>
    generatedDueOn({ competence, dueDay: c.dueDay ?? defaultDueDay, startsOn: c.startsOn }, today);
  /** As ligações de cada aluno, da mais antiga à mais nova. */
  const students = new Map<string, GenerationCandidate[]>();
  let nextStart: string | null = null;
  for (const c of candidates.toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))) {
    if (c.studentArchived || c.voided) continue;
    if (c.startsOn > last) nextStart ??= c.startsOn;
    students.set(c.studentId, [...(students.get(c.studentId) ?? []), c]);
  }
  const preview: GenerationPreview = {
    toCreate: 0,
    students: [],
    totalCents: 0,
    dueDates: [],
    moved: 0,
    movedDueOn,
    left: [],
    onLeave: [],
    toCancel: [],
    cancelled: [],
    alreadyGenerated: 0,
    zeroAmount: 0,
    nextPlanMonth: nextStart && competenceOf(nextStart),
  };
  const dueDates: GenerationDueDate[] = [];
  for (const links of students.values()) {
    const c = linkOfMonth(links, competence);
    if (!c) continue;
    const amount = amountOf(c);
    const student = { id: c.studentId, name: c.studentName, status: c.studentStatus };
    const invoiceIds = cancelledIds(c.subscriptionId);
    const { dueOn, moved } = dueOf(c);
    const own = isAway(c.studentStatus) ? nearby.filter((i) => i.studentId === c.studentId) : [];
    if (
      existing.some((i) => i.studentId === c.studentId && leftToCancel(i, competence, own, today))
    )
      preview.toCancel.push(student);
    if (amount <= 0) preview.zeroAmount += 1;
    else if (billedStudents.has(c.studentId)) preview.alreadyGenerated += 1;
    else if (invoiceIds.length > 0) {
      preview.cancelled.push({ ...student, amountCents: amount, dueOn, moved, invoiceIds });
    } else {
      preview.toCreate += 1;
      preview.students.push(student);
      preview.totalCents += amount;
      dueDates.push({ dueOn, count: 1 });
      if (moved) preview.moved += 1;
      if (!isAway(c.studentStatus)) continue;
      const charged = { ...student, endsOn: links.at(-1)!.endsOn };
      const exit = cardExit(links, own, competence, today);
      preview[hasLeft(c.studentStatus) ? "left" : "onLeave"].push({ ...charged, exit });
    }
  }
  preview.dueDates = byDueDate(dueDates);
  const byName = (a: GenerationStudent, b: GenerationStudent) =>
    a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id);
  preview.students.sort(byName);
  preview.left.sort(byName);
  preview.onLeave.sort(byName);
  preview.toCancel.sort(byName);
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
