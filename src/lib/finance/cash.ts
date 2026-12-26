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
    return { key, ...(problem ? { from: today, to: today } : { from, to }), problem };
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

export type Cash = {
  /** Os que somam, do dia mais novo ao mais antigo. */
  payments: CashPayment[];
  /** Entraram no período e foram estornados: não somam. */
  reversed: CashPayment[];
  /** Estornados neste período, de um dia antes dele: mudaram o total daquele dia, e não o deste período. */
  reversedFromBefore: CashPayment[];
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

export type PersonTotal = CashTotals & { id: string; name: string | null };

/** O total de cada pessoa que registrou, para o acerto com ela (Sprint 19c): quem recebeu mais primeiro. */
export function cashByPerson(payments: readonly CashPayment[]): PersonTotal[] {
  return [...new Map(payments.map((p) => [p.recordedBy, p.recordedByName]))]
    .map(([id, name]) => ({
      id,
      name,
      ...cashTotals(payments.filter((p) => p.recordedBy === id)),
    }))
    .sort((a, b) => b.cents - a.cents || (a.name ?? "").localeCompare(b.name ?? "", "pt-BR"));
}

/** Separa os pagamentos lidos (os do período e os estornados nele) nos três grupos da tela. */
export function groupCash(
  all: readonly CashPayment[],
  { from, to }: Pick<CashPeriod, "from" | "to">,
): Cash {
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
