import {
  formatCount,
  formatMetricDetail,
  formatMetricValue,
  formatMonthLabel,
  METRIC_INFO,
  type MetricResult,
  monthStart,
  type ResultMetric,
} from "@/lib/actions/metrics";
import { formatDateBR } from "@/lib/students/domain";

import type { ProofRow } from "./proof-list";

// Apresentação da página Resultados (Sprint 08a, plano 3.7): caminhos, navegação entre meses, a
// linha de base do piloto e as páginas da lista de prova. Os números, rótulos e definições vêm de
// src/lib/actions/metrics.ts (frente APP); as contas são do banco (academy_results). Sem dependência
// de servidor: testado em tests/unit/screens-actions.test.ts e tests/unit/results-proof-list.test.ts.

export const resultsMonthPath = (slug: string, month?: string) =>
  `/app/${slug}/results${month ? `?month=${month.slice(0, 7)}` : ""}`;

export const resultRowsPath = (slug: string, metric: ResultMetric, month: string, page = 1) =>
  `/app/${slug}/results/${metric}?month=${month.slice(0, 7)}${page > 1 ? `&page=${page}` : ""}`;

/** A folha dos números de antes (Sprint 12). */
export const baselinePath = (slug: string) => `/app/${slug}/results/before`;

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

/**
 * O indicador tem número num mês de antes do BeltFlow? O banco soma o vazio como zero, e "0" ou
 * "R$ 0,00" ali diria que a academia não matriculou, não avaliou e não recebeu ninguém, quando ela só
 * ainda não usava o app. A regra é por indicador: as matrículas que vieram da planilha com a data
 * continuam valendo ao lado de um "sem dados".
 */
export function hasValueBeforeStart(result: MetricResult): boolean {
  const empty = (result.numerator ?? 0) === 0 && (result.denominator ?? 0) === 0;
  return !empty && hasMetricValue(result);
}

/** "1 registro", "12 registros", "3.250 registros". */
export function countRows(n: number): string {
  return `${formatCount(n)} ${n === 1 ? "registro" : "registros"}`;
}

/**
 * A frase no alto da lista de prova: "Dezembro de 2026: 79,0%, 132 presenças de 167 presenças e
 * faltas." Sem nada a contar, vale a frase do indicador ("Dezembro de 2026: nenhum interessado
 * chegou no mês."), sem traço nem zero solto. `beforeStart`: o mês é de antes do BeltFlow, e o vazio
 * é falta de registro, não um fato da academia.
 */
export function monthSummary(
  month: string,
  result: (MetricResult & { dataPurged?: boolean }) | null,
  beforeStart = false,
): string {
  const title = monthTitle(month);
  if (!result) return `${title}: nenhum registro no mês.`;
  if (result.dataPurged) return `${title}: dados de avisos apagados após 13 meses.`;
  if (beforeStart && !hasValueBeforeStart(result))
    return `${title}: nada registrado no BeltFlow neste mês.`;
  const detail = formatMetricDetail(result);
  if (detail === METRIC_INFO[result.metric].emptyText)
    return `${title}: ${detail.charAt(0).toLocaleLowerCase("pt-BR")}${detail.slice(1)}`;
  return `${title}: ${formatMetricValue(result)}${detail ? `, ${detail}` : ""}.`;
}

/** Registros por página da lista de prova. Um mês de chamada passa de 3 mil: tudo junto dava 5 MB. */
export const PROOF_PAGE_SIZE = 50;

/** A página pedida na URL (`?page=N`). Ausente ou inválida: a primeira. */
export function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  return Math.max(1, Number.parseInt(raw ?? "1", 10) || 1);
}

/** Quantas páginas a lista tem (nunca menos de uma). */
export function proofPages(rowCount: number): number {
  return Math.max(1, Math.ceil(rowCount / PROOF_PAGE_SIZE));
}

/** Os registros de uma página da lista. */
export function proofPageRows<Row>(rows: readonly Row[], page: number): Row[] {
  return rows.slice((page - 1) * PROOF_PAGE_SIZE, page * PROOF_PAGE_SIZE);
}

/** O que a lista de prova soma. Sempre sobre TODOS os registros do mês, nunca só os da página. */
export type ProofTotals = {
  /** Registros que entram na conta: o denominador do cartão, em registros. */
  counted: number;
  /** Os que entram no numerador. */
  inNumerator: number;
  /** Ação com menos de 14 dias: aparece na lista, mas ainda não entra na conta. */
  observing: number;
  /** A soma dos pesos: registros nas contagens, centavos nos indicadores em dinheiro. */
  numerator: number;
  denominator: number;
  /** Algum registro tem uma segunda data diferente da dele (o pagamento, depois do lembrete)? */
  hasRelatedDate: boolean;
};

export function proofTotals(rows: readonly ProofRow[]): ProofTotals {
  const counted = rows.filter((r) => !r.observing);
  return {
    counted: counted.length,
    inNumerator: counted.filter((r) => r.inNumerator).length,
    observing: rows.length - counted.length,
    numerator: counted.reduce((sum, r) => sum + (r.numWeight ?? (r.inNumerator ? 1 : 0)), 0),
    denominator: counted.reduce((sum, r) => sum + (r.denWeight ?? 1), 0),
    hasRelatedDate: rows.some((r) => !!r.relatedOn && r.relatedOn !== r.occurredOn),
  };
}
