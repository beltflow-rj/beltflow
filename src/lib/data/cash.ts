import "server-only";

import { addDaysIso, todayIn } from "@/lib/classes/domain";
import { getPaymentPeople } from "@/lib/data/payment-people";
import {
  type Cash,
  cashByPerson,
  CASH_LIST_MAX,
  type CashListed,
  type CashPayment,
  type CashPeriod,
  type CashTotals,
  cashTotals,
  type CashView,
  groupCash,
  type LateDay,
  lateDays,
} from "@/lib/finance/cash";
import type { PaymentMethod } from "@/lib/finance/domain";
import { fetchAllAfter, PAGE_ROWS, type RowsPage } from "@/lib/paging";
import { createClient } from "@/lib/supabase/server";

// DAL do Caixa (Sprint 19a). Roda com a sessão do usuário: a RLS de payments (dono, admin e financeiro) decide, e a
// consulta filtra a academia além disso. O professor não chega aqui: quem chama confere can.seeFinance antes.

const CASH_ERROR = "Falha ao carregar o caixa.";

/** O que os totais e a ordem pedem: um ano de pagamentos vem em segundos. */
const TOTAL_COLUMNS = "id, amount_cents, paid_on, method, recorded_by, recorded_at, reversed_at";
const CASH_COLUMNS =
  "id, amount_cents, paid_on, method, recorded_by, recorded_at, reversed_by, reversed_at, invoices!inner(student_id, competence, students!inner(full_name, registration_number))";

type Days = Pick<CashPeriod, "from" | "to">;
type Client = Awaited<ReturnType<typeof createClient>>;
type People = Awaited<ReturnType<typeof getPaymentPeople>>;
type TotalRow = {
  id: string;
  amount_cents: number;
  paid_on: string;
  method: PaymentMethod;
  recorded_by: string;
  recorded_at: string;
  reversed_at: string | null;
};
type CashRow = TotalRow & {
  reversed_by: string | null;
  invoices: {
    student_id: string;
    competence: string;
    students: { full_name: string; registration_number: number };
  };
};

/**
 * Os pagamentos que entraram no período, estornados inclusive, e os de antes dele que foram estornados nele, do mais novo
 * ao mais antigo. Lê tudo, continuando do último lido (fetchAllAfter).
 */
async function readPeriod<Row extends TotalRow>(
  supabase: Client,
  academyId: string,
  { from, to }: Days,
  columns: typeof TOTAL_COLUMNS | typeof CASH_COLUMNS,
  { reversedLater: withLater = true }: { reversedLater?: boolean } = {},
): Promise<Row[]> {
  const next = (last: Row | null) => {
    const read = supabase
      .from("payments")
      .select(columns, last ? undefined : { count: "exact" })
      .eq("academy_id", academyId)
      .order("paid_on")
      .order("id")
      .limit(PAGE_ROWS);
    return last
      ? read.gte("paid_on", last.paid_on).or(`paid_on.gt.${last.paid_on},id.gt.${last.id}`)
      : read;
  };
  type Page = PromiseLike<RowsPage<Row>>;
  const [paid, reversedLater] = await Promise.all([
    fetchAllAfter<Row>(
      (last) => next(last).gte("paid_on", from).lte("paid_on", to) as unknown as Page,
      CASH_ERROR,
    ),
    // O estorno guarda o instante, em UTC: lê um dia a mais de cada lado, e groupCash fica com o dia da academia.
    withLater
      ? fetchAllAfter<Row>(
          (last) =>
            next(last)
              .lt("paid_on", from)
              .gte("reversed_at", `${addDaysIso(from, -1)}T00:00:00Z`)
              .lt("reversed_at", `${addDaysIso(to, 2)}T00:00:00Z`) as unknown as Page,
          CASH_ERROR,
        )
      : [],
  ]);
  return [...paid, ...reversedLater].toSorted(
    (a, b) => b.paid_on.localeCompare(a.paid_on) || b.recorded_at.localeCompare(a.recorded_at),
  );
}

/** As linhas com o aluno, o mês e quem registrou, na mesma ordem. */
function toPayments(rows: readonly CashRow[], people: People, timezone: string): CashPayment[] {
  const dayOf = (instant: string) => todayIn(timezone, new Date(instant));
  return rows.map((p) => ({
    id: p.id,
    studentId: p.invoices.student_id,
    studentName: p.invoices.students.full_name,
    registrationNumber: p.invoices.students.registration_number,
    competence: p.invoices.competence,
    amountCents: p.amount_cents,
    method: p.method,
    paidOn: p.paid_on,
    recordedBy: p.recorded_by,
    recordedByName: people.get(p.recorded_by)?.label ?? null,
    recordedOn: dayOf(p.recorded_at),
    reversal: p.reversed_at
      ? {
          on: dayOf(p.reversed_at),
          byName: p.reversed_by ? (people.get(p.reversed_by)?.label ?? null) : null,
        }
      : null,
  }));
}

/** Só os totais, os mesmos da tela do Caixa: "Sua semana". O estornado não soma, e os de antes nem são lidos. */
export async function getCashTotals(academyId: string, days: Days): Promise<CashTotals> {
  const rows = await readPeriod<TotalRow>(await createClient(), academyId, days, TOTAL_COLUMNS, {
    reversedLater: false,
  });
  return cashTotals(
    rows
      .filter((p) => p.reversed_at === null)
      .map((p) => ({ method: p.method, amountCents: p.amount_cents })),
  );
}

/**
 * O que foi registrado hoje com a data de outro dia, por dia: já soma no dia do pagamento, e quem só olha o Caixa de hoje não
 * o vê. O estornado não conta. Só o Caixa de hoje pede.
 */
export async function getRecordedLate(
  academyId: string,
  today: string,
  timezone: string,
): Promise<LateDay[]> {
  const supabase = await createClient();
  // O registro guarda o instante, em UTC: lê um dia a mais de cada lado, e fica com o dia da academia.
  const rows = await fetchAllAfter<
    Pick<TotalRow, "id" | "amount_cents" | "paid_on" | "recorded_at">
  >((last) => {
    const read = supabase
      .from("payments")
      .select("id, amount_cents, paid_on, recorded_at", last ? undefined : { count: "exact" })
      .eq("academy_id", academyId)
      .is("reversed_at", null)
      .lt("paid_on", today)
      .gte("recorded_at", `${addDaysIso(today, -1)}T00:00:00Z`)
      .lt("recorded_at", `${addDaysIso(today, 2)}T00:00:00Z`)
      .order("id")
      .limit(PAGE_ROWS);
    return last ? read.gt("id", last.id) : read;
  }, CASH_ERROR);
  return lateDays(
    rows
      .filter((p) => todayIn(timezone, new Date(p.recorded_at)) === today)
      .map((p) => ({ paidOn: p.paid_on, amountCents: p.amount_cents })),
  );
}

/** O período inteiro, linha por linha: a planilha. */
export async function getCash(academyId: string, days: Days, timezone: string): Promise<Cash> {
  const supabase = await createClient();
  const [rows, people] = await Promise.all([
    readPeriod<CashRow>(supabase, academyId, days, CASH_COLUMNS),
    getPaymentPeople(academyId),
  ]);
  return groupCash(toPayments(rows, people, timezone), days);
}

/** Ids por consulta: eles vão no endereço, que tem limite. */
const IDS_PER_READ = 100;

/**
 * O Caixa da tela: os totais do período inteiro, somados das colunas que contam, e as CASH_LIST_MAX linhas mais recentes
 * de cada lista. As linhas saem da mesma leitura dos totais: um pagamento gravado no meio não aparece fora da soma.
 */
export async function getCashView(
  academyId: string,
  days: Days,
  timezone: string,
): Promise<CashView> {
  const supabase = await createClient();
  const all = (await readPeriod<TotalRow>(supabase, academyId, days, TOTAL_COLUMNS)).map((p) => ({
    id: p.id,
    method: p.method,
    amountCents: p.amount_cents,
    paidOn: p.paid_on,
    recordedBy: p.recorded_by,
    reversal: p.reversed_at ? { on: todayIn(timezone, new Date(p.reversed_at)) } : null,
  }));
  const groups = groupCash(all, days);
  const listed = (group: readonly { id: string }[]) =>
    group.slice(0, CASH_LIST_MAX).map((p) => p.id);
  const ids = [groups.payments, groups.reversed, groups.reversedFromBefore].flatMap(listed);
  const team = getPaymentPeople(academyId);
  const reads = Promise.all(
    Array.from({ length: Math.ceil(ids.length / IDS_PER_READ) }, (_, i) =>
      supabase
        .from("payments")
        .select(CASH_COLUMNS)
        .eq("academy_id", academyId)
        .in("id", ids.slice(i * IDS_PER_READ, (i + 1) * IDS_PER_READ)),
    ),
  );
  const [people, pages] = await Promise.all([team, reads]);
  if (pages.some(({ error }) => error)) throw new Error(CASH_ERROR);
  const rows = pages.flatMap(({ data }) => data ?? []);
  const byId = new Map(toPayments(rows, people, timezone).map((p) => [p.id, p]));
  const list = (group: readonly { id: string }[]): CashListed => ({
    shown: listed(group).flatMap((id) => byId.get(id) ?? []),
    count: group.length,
  });
  return {
    totals: cashTotals(groups.payments),
    people: cashByPerson(groups.payments).map((person) => ({
      ...person,
      name: people.get(person.id)?.label ?? null,
    })),
    payments: list(groups.payments),
    reversed: list(groups.reversed),
    reversedFromBefore: list(groups.reversedFromBefore),
  };
}
