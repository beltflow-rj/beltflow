import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 08a — o DAL da página Resultados (src/lib/data/results.ts): a academia da URL, o mês como
// o primeiro dia, a métrica conferida antes de ir ao banco, a ordem de RESULT_METRICS e a lista de
// prova validada.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const ROW = "44444444-0000-4000-8000-000000000001";

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: unknown }[],
  results: new Map<string, { data: unknown; error: { message: string } | null }>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      state.calls.push({ name, args });
      return state.results.get(name) ?? { data: [], error: null };
    },
  }),
}));

const dal = await import("@/lib/data/results");

const metricRow = (metric: string, extra: Record<string, unknown> = {}) => ({
  metric,
  numerator: 12,
  denominator: 30,
  value: "40.0",
  window_start: "2026-12-01",
  window_end: "2026-12-31",
  ...extra,
});

beforeEach(() => {
  state.calls = [];
  state.results = new Map();
});

describe("getResults", () => {
  it("chama academy_results com o primeiro dia do mês e ordena como o app", async () => {
    state.results.set("academy_results", {
      data: [
        metricRow("retention"),
        metricRow("futura_metrica"),
        metricRow("attendance_rate", { value: null, denominator: null }),
      ],
      error: null,
    });
    const results = await dal.getResults(ACADEMY, "2026-12-20");
    expect(state.calls).toEqual([
      { name: "academy_results", args: { p_academy_id: ACADEMY, p_month: "2026-12-01" } },
    ]);
    expect(results.map((r) => r.metric)).toEqual(["attendance_rate", "retention"]);
    expect(results[1]).toMatchObject({ value: 40, numerator: 12, denominator: 30 });
    expect(results[0]).toMatchObject({ value: null, denominator: null });
  });

  it("mês ou academia inválida: vazio, sem banco", async () => {
    expect(await dal.getResults(ACADEMY, "dezembro")).toEqual([]);
    expect(await dal.getResults("x", "2026-12")).toEqual([]);
    expect(state.calls).toEqual([]);
  });

  it("recusa do banco (papel sem acesso): erro genérico", async () => {
    state.results.set("academy_results", { data: null, error: { message: "forbidden" } });
    await expect(dal.getResults(ACADEMY, "2026-12")).rejects.toThrow(
      "Falha ao carregar os resultados.",
    );
  });
});

describe("getResultRows", () => {
  it("a lista de prova da métrica", async () => {
    state.results.set("academy_results_rows", {
      data: [
        {
          row_type: "attendance",
          row_id: ROW,
          label: "Adulto noite",
          occurred_on: "2026-12-03",
          in_numerator: true,
          num_weight: 1,
          den_weight: "1",
          related_on: null,
          observing: false,
          student_id: ACADEMY,
        },
        {
          row_type: "attendance",
          row_id: ROW.replace("1", "2"),
          label: null,
          occurred_on: null,
          in_numerator: false,
        },
      ],
      error: null,
    });
    const rows = await dal.getResultRows(ACADEMY, "2026-12", "attendance_rate");
    expect(state.calls[0]).toEqual({
      name: "academy_results_rows",
      args: { p_academy_id: ACADEMY, p_month: "2026-12-01", p_metric: "attendance_rate" },
    });
    expect(rows[0]).toEqual({
      rowType: "attendance",
      rowId: ROW,
      label: "Adulto noite",
      occurredOn: "2026-12-03",
      inNumerator: true,
      numWeight: 1,
      denWeight: 1,
      relatedOn: null,
      observing: false,
      // Sprint 08b: o aluno do registro (o nome vira link para a ficha).
      studentId: ACADEMY,
    });
    // Sem os campos novos (banco antigo): pesos nulos, fora de observação, sem aluno.
    expect(rows[1]).toMatchObject({
      inNumerator: false,
      numWeight: null,
      observing: false,
      studentId: null,
    });
  });

  it("valores em centavos, a data do vencimento ou do pagamento e a observação", async () => {
    state.results.set("academy_results_rows", {
      data: [
        {
          row_type: "alert",
          row_id: ROW,
          label: "Aluno",
          occurred_on: "2026-12-03",
          in_numerator: false,
          num_weight: 0,
          den_weight: 0,
          related_on: null,
          observing: true,
        },
        {
          row_type: "invoice",
          row_id: ROW.replace("1", "2"),
          label: "Aluna",
          occurred_on: "2026-12-10",
          in_numerator: true,
          num_weight: "10000",
          den_weight: "15000",
          related_on: "2026-12-10",
          observing: false,
        },
      ],
      error: null,
    });
    const rows = await dal.getResultRows(ACADEMY, "2026-12", "paid_after_reminder");
    expect(rows[0]).toMatchObject({ observing: true, numWeight: 0, denWeight: 0 });
    expect(rows[1]).toMatchObject({ numWeight: 10000, denWeight: 15000, relatedOn: "2026-12-10" });
  });

  it("métrica desconhecida: vazio, sem banco", async () => {
    expect(await dal.getResultRows(ACADEMY, "2026-12", "drop_table")).toEqual([]);
    expect(await dal.getResultRows(ACADEMY, "2026-12", "constructor")).toEqual([]);
    expect(state.calls).toEqual([]);
  });

  it("formato estranho: erro genérico", async () => {
    state.results.set("academy_results_rows", {
      data: [{ row_type: "attendance", row_id: "x", in_numerator: "sim" }],
      error: null,
    });
    await expect(dal.getResultRows(ACADEMY, "2026-12", "retention")).rejects.toThrow();
  });
});
