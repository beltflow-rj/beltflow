import "server-only";

import { z } from "zod";

import { dbDate, dbNumeric, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import {
  isResultMetric,
  type MetricResult,
  monthStart,
  RESULT_METRICS,
  type ResultMetric,
} from "@/lib/actions/metrics";
import { isUuid } from "@/lib/data/classes";
import { createClient } from "@/lib/supabase/server";

// Sprint 08a — o DAL da página Resultados (contrato, seção 2). Só dono e admin (can.seeResults):
// o banco confere o papel em academy_results e academy_results_rows. Cada número sai de UMA função
// SQL testada com relógio fixo; aqui só se valida o formato e se ordena como RESULT_METRICS.

const RESULTS_ERROR = "Falha ao carregar os resultados.";

const nullableNumber = dbNumeric.nullish().transform((v) => v ?? null);

const resultRowSchema = z.object({
  metric: z.string(),
  numerator: nullableNumber,
  denominator: nullableNumber,
  value: nullableNumber,
  window_start: dbDate,
  window_end: dbDate,
});

const proofRowSchema = z
  .object({
    row_type: z.string().min(1),
    row_id: dbUuid,
    label: z.string().nullish(),
    occurred_on: dbDate.nullish(),
    in_numerator: z.boolean(),
  })
  .transform((r) => ({
    rowType: r.row_type,
    rowId: r.row_id,
    label: r.label ?? null,
    occurredOn: r.occurred_on ?? null,
    inNumerator: r.in_numerator,
  }));

/** Um registro da lista de prova: exatamente os do denominador, marcando os do numerador. */
export type ResultProofRow = z.output<typeof proofRowSchema>;

/**
 * Os indicadores do mês (`month`: "AAAA-MM" ou qualquer dia do mês), na ordem de RESULT_METRICS.
 * Métrica desconhecida que o banco mande (de uma versão futura) fica de fora. Mês inválido: lista
 * vazia sem ir ao banco.
 */
export async function getResults(academyId: string, month: string): Promise<MetricResult[]> {
  const start = monthStart(month);
  if (!isUuid(academyId) || !start) return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("academy_results", {
    p_academy_id: academyId,
    p_month: start,
  });
  if (error) throw new Error(RESULTS_ERROR);
  const rows = parseRows(resultRowSchema, data, RESULTS_ERROR);
  const byMetric = new Map<ResultMetric, MetricResult>();
  for (const row of rows) {
    if (!isResultMetric(row.metric)) continue;
    byMetric.set(row.metric, {
      metric: row.metric,
      numerator: row.numerator,
      denominator: row.denominator,
      value: row.value,
      windowStart: row.window_start,
      windowEnd: row.window_end,
    });
  }
  return RESULT_METRICS.flatMap((m) => {
    const result = byMetric.get(m);
    return result ? [result] : [];
  });
}

/** A lista de prova de um indicador no mês ("Ver os registros"). Métrica ou mês inválido: vazia. */
export async function getResultRows(
  academyId: string,
  month: string,
  metric: string,
): Promise<ResultProofRow[]> {
  const start = monthStart(month);
  if (!isUuid(academyId) || !start || !isResultMetric(metric)) return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("academy_results_rows", {
    p_academy_id: academyId,
    p_month: start,
    p_metric: metric,
  });
  if (error) throw new Error(RESULTS_ERROR);
  return parseRows(proofRowSchema, data, RESULTS_ERROR);
}
