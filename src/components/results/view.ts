import {
  formatMetricValue,
  formatMonthLabel,
  type MetricResult,
  monthStart,
  type ResultMetric,
} from "@/lib/actions/metrics";
import { formatDateBR } from "@/lib/students/domain";

// Apresentação da página Resultados (Sprint 08a, plano 3.7): caminhos, navegação entre meses e a
// linha de base do piloto. Os números, rótulos e definições vêm de src/lib/actions/metrics.ts
// (frente APP); as contas são do banco (academy_results). Sem dependência de servidor: testado em
// tests/unit/screens-actions.test.ts.

export const resultsMonthPath = (slug: string, month?: string) =>
  `/app/${slug}/results${month ? `?month=${month.slice(0, 7)}` : ""}`;

export const resultRowsPath = (slug: string, metric: ResultMetric, month: string) =>
  `/app/${slug}/results/${metric}?month=${month.slice(0, 7)}`;

/** O primeiro dia do mês de uma data AAAA-MM-DD ("2026-12-20" → "2026-12-01"). */
export function monthOf(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

/** Soma meses a um "AAAA-MM-01" (negativo volta). */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y! * 12 + (m! - 1) + delta;
  const year = Math.floor(index / 12);
  const mm = String((index % 12) + 1).padStart(2, "0");
  return `${year}-${mm}-01`;
}

/**
 * O mês pedido na URL (`?month=AAAA-MM`), limitado ao mês de hoje (futuro não tem número) e a
 * cinco anos para trás. Inválido ou ausente: o mês de hoje.
 */
export function parseMonth(value: string | string[] | undefined, today: string): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const current = monthOf(today);
  const start = raw ? monthStart(raw) : null;
  if (!start || start > current) return current;
  const oldest = addMonths(current, -60);
  return start < oldest ? oldest : start;
}

/** "dezembro de 2026" com a primeira letra maiúscula, para títulos. */
export function monthTitle(month: string): string {
  const label = formatMonthLabel(month);
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1);
}

export type Baseline =
  /** Sem a data de quando a academia começou a usar o BeltFlow: a página convida o dono a marcar. */
  | { kind: "none" }
  /** O mês escolhido é antes do BeltFlow: ele mesmo é parte da linha de base. */
  | { kind: "before"; pilotMonth: string }
  /** Mês do início do uso ou depois: compara com o mês anterior ao início (a linha de base). */
  | { kind: "compare"; pilotMonth: string; baselineMonth: string };

/**
 * A linha de base (plano 3.7): o mês anterior ao começo do uso do BeltFlow, informado pelo dono. Os números
 * de antes e de depois ficam lado a lado; nada de comparar com academias de fora.
 */
export function baselineFor(pilotStartedOn: string | null, month: string): Baseline {
  if (!pilotStartedOn) return { kind: "none" };
  const pilotMonth = monthOf(pilotStartedOn);
  if (month < pilotMonth) return { kind: "before", pilotMonth };
  return { kind: "compare", pilotMonth, baselineMonth: addMonths(pilotMonth, -1) };
}

/** "De 01/12/2026 a 31/12/2026" (a janela que o banco usou). */
export function windowText(start: string, end: string): string {
  return start === end
    ? `Em ${formatDateBR(start)}`
    : `De ${formatDateBR(start)} a ${formatDateBR(end)}`;
}

/** O indicador tem número no mês? (Sem denominador, a tela diz "Sem dados", não um traço.) */
export function hasMetricValue(result: MetricResult): boolean {
  return formatMetricValue(result) !== "—";
}

/** "1 registro", "12 registros". */
export function countRows(n: number): string {
  return `${n} ${n === 1 ? "registro" : "registros"}`;
}
