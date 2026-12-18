import { describe, expect, it } from "vitest";

import { fetchAllRows, PAGE_ROWS, type RowsPage } from "@/lib/paging";

// fetchAllRows contra um PostgREST de mentira: `maxRows` é o teto do servidor (max_rows), e
// `withCount` diz se a consulta pediu { count: "exact" }.
function server(total: number, opts: { maxRows: number; withCount: boolean }) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: [number, number][] = [];
  const page = async (from: number, to: number): Promise<RowsPage<{ id: number }>> => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + opts.maxRows, rows.length);
    return {
      data: rows.slice(from, end),
      error: null,
      count: opts.withCount ? rows.length : null,
    };
  };
  return { page, calls };
}

describe("fetchAllRows", () => {
  it("lê tudo quando o servidor corta abaixo de PAGE_ROWS (max_rows menor), com o total", async () => {
    const { page, calls } = server(1200, { maxRows: 500, withCount: true });
    const rows = await fetchAllRows(page, "falhou");
    expect(rows).toHaveLength(1200);
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 1200 }, (_, i) => i));
    // A próxima página começa onde a anterior terminou, não em múltiplos de PAGE_ROWS.
    expect(calls.map(([from]) => from)).toEqual([0, 500, 1000]);
  });

  it("uma página só quando tudo cabe nela (sem requisição a mais)", async () => {
    const { page, calls } = server(37, { maxRows: 1000, withCount: true });
    expect(await fetchAllRows(page, "falhou")).toHaveLength(37);
    expect(calls).toEqual([[0, PAGE_ROWS - 1]]);
  });

  it("exatamente PAGE_ROWS linhas: o total evita a página vazia de conferência", async () => {
    const { page, calls } = server(PAGE_ROWS, { maxRows: 1000, withCount: true });
    expect(await fetchAllRows(page, "falhou")).toHaveLength(PAGE_ROWS);
    expect(calls).toHaveLength(1);
  });

  it("várias páginas cheias", async () => {
    const { page, calls } = server(2500, { maxRows: 1000, withCount: true });
    expect(await fetchAllRows(page, "falhou")).toHaveLength(2500);
    expect(calls.map(([from]) => from)).toEqual([0, 1000, 2000]);
  });

  it("sem o total: página menor que PAGE_ROWS é a última (regra antiga)", async () => {
    const { page, calls } = server(1500, { maxRows: 1000, withCount: false });
    expect(await fetchAllRows(page, "falhou")).toHaveLength(1500);
    expect(calls).toHaveLength(2);
  });

  it("linhas apagadas no meio da leitura (total velho): a página vazia encerra", async () => {
    let first = true;
    const page = async (): Promise<RowsPage<number>> => {
      if (first) {
        first = false;
        return { data: Array.from({ length: 500 }, (_, i) => i), error: null, count: 900 };
      }
      return { data: [], error: null, count: 500 };
    };
    expect(await fetchAllRows(page, "falhou")).toHaveLength(500);
  });

  it("erro de qualquer página vira a mensagem do DAL (nunca o erro bruto)", async () => {
    const page = async (): Promise<RowsPage<number>> => ({
      data: null,
      error: { message: "permission denied for table attendance" },
      count: null,
    });
    await expect(fetchAllRows(page, "Falha ao carregar a chamada.")).rejects.toThrow(
      "Falha ao carregar a chamada.",
    );
  });
});
