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
import { fetchAllRows, type RowsPage } from "@/lib/paging";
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
  data_purged: z.boolean().nullish(),
});

const proofRowSchema = z
  .object({
    row_type: z.string().min(1),
    row_id: dbUuid,
    label: z.string().nullish(),
    occurred_on: dbDate.nullish(),
    in_numerator: z.boolean(),
    num_weight: nullableNumber,
    den_weight: nullableNumber,
    related_on: dbDate.nullish(),
    observing: z.boolean().nullish(),
    // Sprint 08b (migration 20261229000200): o aluno do registro, para o nome virar link.
    student_id: dbUuid.nullish(),
  })
  .transform((r) => ({
    rowType: r.row_type,
    rowId: r.row_id,
    label: r.label ?? null,
    occurredOn: r.occurred_on ?? null,
    inNumerator: r.in_numerator,
    /**
     * O peso no numerador e no denominador (revisão da 08a, UX-3): contagem (1 ou 0) ou centavos
     * nos indicadores em dinheiro (inadimplência: saldo em aberto e valor da fatura; recebido após
     * lembrete: o que foi pago na janela). A soma da coluna é o número do cartão.
     */
    numWeight: r.num_weight,
    denWeight: r.den_weight,
    /**
     * A data que acompanha o valor: o vencimento (inadimplência) ou o último pagamento dentro da
     * janela (recebido após lembrete); null nos outros.
     */
    relatedOn: r.related_on ?? null,
    /**
     * "Em observação" (revisão da 08a, BD-M8): ação com menos de 14 dias, fora do denominador por
     * enquanto (pesos zero). Só no reengajamento e no recebido após lembrete.
     */
    observing: r.observing === true,
    /** O aluno do registro (presença, mensalidade, graduação…); null quando não há. */
    studentId: r.student_id ?? null,
  }));

/**
 * Um registro da lista de prova: exatamente os do denominador, marcando os do numerador, e os
 * "em observação" (fora do denominador até completar a janela de 14 dias).
 */
export type ResultProofRow = z.output<typeof proofRowSchema>;

/**
 * Um indicador do mês com o aviso da guarda (revisão da 08a, BD-B10): `dataPurged` = os avisos
 * desse mês já podem ter sido apagados (13 meses), em reengajamento e recebido após lembrete. A
 * tela mostra "Dados de avisos apagados após 13 meses" no lugar do número.
 */
export type MetricResultWithPurge = MetricResult & { dataPurged: boolean };

/**
 * Os indicadores do mês (`month`: "AAAA-MM" ou qualquer dia do mês), na ordem de RESULT_METRICS.
 * Métrica desconhecida que o banco mande (de uma versão futura) fica de fora. Mês inválido: lista
 * vazia sem ir ao banco.
 */
export async function getResults(
  academyId: string,
  month: string,
): Promise<MetricResultWithPurge[]> {
  const start = monthStart(month);
  if (!isUuid(academyId) || !start) return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("academy_results", {
    p_academy_id: academyId,
    p_month: start,
  });
  if (error) throw new Error(RESULTS_ERROR);
  const rows = parseRows(resultRowSchema, data, RESULTS_ERROR);
  const byMetric = new Map<ResultMetric, MetricResultWithPurge>();
  for (const row of rows) {
    if (!isResultMetric(row.metric)) continue;
    byMetric.set(row.metric, {
      metric: row.metric,
      numerator: row.numerator,
      denominator: row.denominator,
      value: row.value,
      windowStart: row.window_start,
      windowEnd: row.window_end,
      dataPurged: row.data_purged === true,
    });
  }
  return RESULT_METRICS.flatMap((m) => {
    const result = byMetric.get(m);
    return result ? [result] : [];
  });
}

/**
 * A lista de prova de um indicador no mês ("Ver os registros"), INTEIRA. Um mês de chamada passa de
 * 1.000 registros, e o PostgREST corta aí sem avisar: a leitura é em páginas (`fetchAllRows`), na
 * ordem fixa da função (data, nome, id). A tela mostra um pedaço por vez, mas soma tudo. Métrica ou
 * mês inválido: vazia, sem ir ao banco.
 */
export async function getResultRows(
  academyId: string,
  month: string,
  metric: string,
): Promise<ResultProofRow[]> {
  const start = monthStart(month);
  if (!isUuid(academyId) || !start || !isResultMetric(metric)) return [];
  const supabase = await createClient();
  const rows = await fetchAllRows<unknown>(
    (from, to) =>
      supabase
        .rpc(
          "academy_results_rows",
          { p_academy_id: academyId, p_month: start, p_metric: metric },
          { count: "exact" },
        )
        .range(from, to) as unknown as PromiseLike<RowsPage<unknown>>,
    RESULTS_ERROR,
  );
  return parseRows(proofRowSchema, rows, RESULTS_ERROR);
}
