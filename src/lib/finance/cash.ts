import { addDaysIso, isCalendarDate, weekdayOf } from "@/lib/classes/domain";
import { competenceOf, type PaymentMethod } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

// O Caixa (Sprint 19a): quanto dinheiro entrou, pelo dia em que entrou (payments.paid_on), e não pelo mês da
// mensalidade. Sem dependência de servidor (testado em tests/unit/finance-cash.test.ts). Sempre em centavos.

export const CASH_PERIODS = ["today", "week", "month", "custom"] as const;
export type CashPeriodKey = (typeof CASH_PERIODS)[number];

export const CASH_PERIOD_LABELS: Record<CashPeriodKey, string> = {
  today: "Hoje",
  week: "Esta semana",
  month: "Este mês",
  custom: "Entre duas datas",
};

/** O maior período entre duas datas, contando as duas: um ano bissexto inteiro. */
export const CASH_MAX_DAYS = 366;

export type CashPeriod = {
  key: CashPeriodKey;
  /** O primeiro e o último dia, os dois inclusive ("AAAA-MM-DD"). */
  from: string;
  to: string;
  /** As datas pedidas não valem: a tela diz por quê e mostra hoje. */
  problem: string | null;
  /** Com `problem`: as datas que a pessoa pediu, para os campos continuarem com elas. A que não é data fica vazia. */
  asked?: { from: string; to: string };
};

const one = (value: unknown): string => {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.trim() : "";
};

function customProblem(from: string, to: string, today: string): string | null {
  if (!isCalendarDate(from) || !isCalendarDate(to)) return "Escolha as duas datas.";
  if (from > to) return "A primeira data tem de vir antes da segunda.";
  if (to > today) return "O período vai só até hoje.";
  if (addDaysIso(from, CASH_MAX_DAYS - 1) < to)
    return `O período pode ter até ${CASH_MAX_DAYS} dias.`;
  return null;
}

/** ?period=, ?from= e ?to= → os dias do Caixa. `today` é o dia no fuso da academia. A semana começa na segunda. */
export function parseCashPeriod(
  params: Record<string, string | string[] | undefined>,
  today: string,
): CashPeriod {
  const key = one(params.period);
  if (key === "week") {
    const sinceMonday = (weekdayOf(today) + 6) % 7;
    return { key, from: addDaysIso(today, -sinceMonday), to: today, problem: null };
  }
  if (key === "month") return { key, from: competenceOf(today), to: today, problem: null };
  if (key === "custom") {
    const [from, to] = [one(params.from), one(params.to)];
    const problem = customProblem(from, to, today);
    if (!problem) return { key, from, to, problem };
    const kept = (day: string) => (isCalendarDate(day) ? day : "");
    return { key, from: today, to: today, problem, asked: { from: kept(from), to: kept(to) } };
  }
  return { key: "today", from: today, to: today, problem: null };
}

/** "26/12/2026", ou "21/12/2026 a 26/12/2026". */
export const cashPeriodText = ({ from, to }: Pick<CashPeriod, "from" | "to">): string =>
  from === to ? formatDateBR(from) : `${formatDateBR(from)} a ${formatDateBR(to)}`;

export type CashPayment = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: number;
  /** O mês da mensalidade ("AAAA-MM-01"). */
  competence: string;
  amountCents: number;
  method: PaymentMethod;
  /** O dia em que o dinheiro entrou. */
  paidOn: string;
  /** Quem registrou e em que dia, no fuso da academia. null: a pessoa não é mais visível (saiu da academia). */
  recordedByName: string | null;
  recordedBy: string;
  recordedOn: string;
  reversal: { on: string; byName: string | null } | null;
};

export type Cash<T = CashPayment> = {
  /** Os que somam, do dia mais novo ao mais antigo. */
  payments: T[];
  /** Entraram no período e foram estornados: não somam. */
  reversed: T[];
  /** Estornados neste período, de um dia antes dele: mudaram o total daquele dia, e não o deste período. */
  reversedFromBefore: T[];
};

/** Quantas linhas de cada lista a tela mostra. Os totais são do período inteiro, e a planilha traz todas. */
export const CASH_LIST_MAX = 200;

/** Uma lista da tela: as mais recentes, e quantas são ao todo. */
export type CashListed = { shown: CashPayment[]; count: number };

/** O Caixa da tela. */
export type CashView = {
  totals: CashTotals;
  /** O total de cada pessoa que registrou, do período inteiro. */
  people: (PersonTotal & { name: string | null })[];
  payments: CashListed;
  reversed: CashListed;
  reversedFromBefore: CashListed;
};

/** A ordem das formas na tela, no papel e na planilha. */
export const CASH_METHODS: readonly PaymentMethod[] = ["cash", "pix", "card", "transfer", "other"];

export type CashTotals = {
  cents: number;
  count: number;
  byMethod: { method: PaymentMethod; cents: number; count: number }[];
};

/** O total do período e o de cada forma, também as que não tiveram nada. */
export function cashTotals(
  payments: readonly Pick<CashPayment, "method" | "amountCents">[],
): CashTotals {
  const byMethod = CASH_METHODS.map((method) => {
    const own = payments.filter((p) => p.method === method);
    return { method, cents: own.reduce((sum, p) => sum + p.amountCents, 0), count: own.length };
  });
  return {
    cents: byMethod.reduce((sum, m) => sum + m.cents, 0),
    count: payments.length,
    byMethod,
  };
}

export type PersonTotal = CashTotals & { id: string };

/** O total de cada pessoa que registrou, para o acerto com ela (Sprint 19c): quem recebeu mais primeiro. */
export function cashByPerson(
  payments: readonly Pick<CashPayment, "method" | "amountCents" | "recordedBy">[],
): PersonTotal[] {
  return [...new Set(payments.map((p) => p.recordedBy))]
    .map((id) => ({ id, ...cashTotals(payments.filter((p) => p.recordedBy === id)) }))
    .sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));
}

/** Quanto foi registrado hoje com a data daquele dia. */
export type LateDay = { day: string; cents: number };

/** Por dia do pagamento, do mais novo ao mais antigo. */
export function lateDays(
  payments: readonly Pick<CashPayment, "paidOn" | "amountCents">[],
): LateDay[] {
  const cents = new Map<string, number>();
  for (const p of payments) cents.set(p.paidOn, (cents.get(p.paidOn) ?? 0) + p.amountCents);
  return [...cents]
    .map(([day, sum]) => ({ day, cents: sum }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

/** Separa os pagamentos lidos (os do período e os estornados nele) nos três grupos da tela. */
export function groupCash<T extends { paidOn: string; reversal: { on: string } | null }>(
  all: readonly T[],
  { from, to }: Pick<CashPeriod, "from" | "to">,
): Cash<T> {
  const inside = (day: string) => day >= from && day <= to;
  const paid = all.filter((p) => inside(p.paidOn));
  return {
    payments: paid.filter((p) => !p.reversal),
    reversed: paid.filter((p) => p.reversal),
    reversedFromBefore: all.filter((p) => p.paidOn < from && p.reversal && inside(p.reversal.on)),
  };
}

/** O que o estorno fez com os totais, dia por dia. */
export function reversalText(payment: CashPayment): string {
  if (!payment.reversal) return "";
  const amount = formatBRL(payment.amountCents);
  const paidOn = formatDateBR(payment.paidOn);
  const reversedOn = formatDateBR(payment.reversal.on);
  return payment.reversal.on === payment.paidOn
    ? `Estornado no mesmo dia: não entra no total de ${paidOn}.`
    : `O total de ${paidOn} ficou ${amount} menor. O de ${reversedOn}, dia do estorno, não mudou.`;
}
