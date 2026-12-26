// Leitura de consultas longas do PostgREST em páginas. Sem dependência de servidor (testado em
// tests/unit/paging.test.ts): o DAL (src/lib/data/*) passa a consulta, este arquivo só pagina.

/** Linhas pedidas por página: o max_rows padrão do Supabase (supabase/config.jsonc). */
export const PAGE_ROWS = 1000;

/** Resposta de uma página. `count` é o total da consulta quando ela pede `{ count: "exact" }`. */
export type RowsPage<Row> = { data: Row[] | null; error: unknown; count?: number | null };

/**
 * Lê uma consulta inteira continuando do último registro lido, e não da posição: numa leitura longa, pular 10.000
 * linhas custa lê-las de novo, e uma gravada no meio empurraria as outras. `page` recebe o último (null na primeira) e
 * pede os PAGE_ROWS seguintes, sempre na mesma ordem, que termina numa chave única. Só a primeira conta o total
 * (`count: "exact"`): se ela não trouxe tudo, o tamanho dela é o da página do servidor, e uma menor é a última.
 */
export async function fetchAllAfter<Row>(
  page: (last: Row | null) => PromiseLike<RowsPage<Row>>,
  errorMessage: string,
): Promise<Row[]> {
  const rows: Row[] = [];
  let size: number | null = null;
  for (;;) {
    const { data, error, count } = await page(rows.at(-1) ?? null);
    if (error) throw new Error(errorMessage);
    const received = data ?? [];
    rows.push(...received);
    if (size === null) {
      if (received.length >= (count ?? Infinity)) return rows;
      size = received.length;
    } else if (received.length < size) return rows;
    if (received.length === 0) return rows;
  }
}

/**
 * Lê todas as páginas de uma consulta. O PostgREST corta cada resposta em max_rows sem avisar, e
 * um projeto pode ter max_rows MENOR que PAGE_ROWS: uma contagem de presença ou uma lista de
 * matrícula cortada pareceria dado real. Por isso `page` deve pedir `{ count: "exact" }`: com o
 * total, a leitura continua até ter todas as linhas, seja qual for o tamanho de página que o
 * servidor devolve (a próxima página começa onde a anterior terminou). Sem o total, vale a regra
 * antiga: uma página menor que PAGE_ROWS é a última. Uma página vazia sempre encerra (linhas
 * apagadas no meio da leitura não prendem o laço). `page` monta a MESMA consulta, com ordem
 * estável (chave única), para o intervalo pedido (inclusive nas duas pontas, como `.range`).
 */
export async function fetchAllRows<Row>(
  page: (from: number, to: number) => PromiseLike<RowsPage<Row>>,
  errorMessage: string,
): Promise<Row[]> {
  const rows: Row[] = [];
  let total: number | null = null;
  for (;;) {
    const from = rows.length;
    const { data, error, count } = await page(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(errorMessage);
    const received = data ?? [];
    if (total === null && typeof count === "number") total = count;
    rows.push(...received);
    if (received.length === 0) return rows;
    if (total !== null) {
      if (rows.length >= total) return rows;
    } else if (received.length < PAGE_ROWS) {
      return rows;
    }
  }
}
