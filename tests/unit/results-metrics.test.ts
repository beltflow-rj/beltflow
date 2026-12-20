import { describe, expect, it } from "vitest";

import {
  CAUSAL_NOTE,
  formatMetricDetail,
  formatMetricValue,
  formatMonthLabel,
  METRIC_INFO,
  type MetricResult,
  monthStart,
  RESULT_METRICS,
  type ResultMetric,
  resultRowTypeLabel,
} from "@/lib/actions/metrics";

// Sprint 08a — os textos dos indicadores (plano, tabela 3.7): todo número com definição, janela,
// denominador e fonte; "observação, não causa" em reengajamento e recebido após lembrete.

function result(metric: ResultMetric, over: Partial<MetricResult> = {}): MetricResult {
  return {
    metric,
    numerator: 12,
    denominator: 30,
    value: 40,
    windowStart: "2026-12-01",
    windowEnd: "2026-12-31",
    ...over,
  };
}

describe("METRIC_INFO", () => {
  it("as oito métricas do contrato, na ordem", () => {
    expect([...RESULT_METRICS]).toEqual([
      "attendance_rate",
      "delinquency_rate",
      "lead_conversion",
      "retention",
      "reengagement",
      "paid_after_reminder",
      "graduations",
      "new_enrollments",
    ]);
  });

  it.each(RESULT_METRICS)("%s tem rótulo, definição, janela e fonte", (metric) => {
    const info = METRIC_INFO[metric];
    expect(info.metric).toBe(metric);
    for (const text of [info.label, info.definition, info.window, info.source])
      expect(text.length).toBeGreaterThan(3);
    if (info.format !== "count") expect(info.denominatorLabel.length).toBeGreaterThan(3);
  });

  it("observação, não causa: só onde há ação antes do resultado", () => {
    const withNote = RESULT_METRICS.filter((m) => METRIC_INFO[m].causalNote);
    expect(withNote).toEqual(["reengagement", "paid_after_reminder"]);
    expect(CAUSAL_NOTE).toMatch(/não causa/);
    // Nenhum texto alega causa.
    for (const m of RESULT_METRICS)
      expect(METRIC_INFO[m].definition).not.toMatch(/gra[cç]as|causou|por causa/i);
  });

  it("os 14 dias do plano estão na definição do reengajamento e do recebido", () => {
    expect(METRIC_INFO.reengagement.definition).toContain("14 dias");
    expect(METRIC_INFO.paid_after_reminder.definition).toContain("14 dias");
  });
});

describe("formatMetricValue e formatMetricDetail", () => {
  it("percentual com 1 casa e o denominador", () => {
    expect(formatMetricValue(result("attendance_rate", { value: 62.5 }))).toBe("62,5%");
    expect(formatMetricDetail(result("attendance_rate"))).toBe(
      "12 presenças de 30 presenças e faltas",
    );
  });

  it("sem denominador: traço e a frase de nada no mês", () => {
    const empty = result("retention", { numerator: 0, denominator: 0, value: null });
    expect(formatMetricValue(empty)).toBe("—");
    expect(formatMetricDetail(empty)).toMatch(/^Nenhum registro/);
  });

  it("inadimplência em reais", () => {
    expect(
      formatMetricDetail(result("delinquency_rate", { numerator: 36000, denominator: 180000 })),
    ).toBe("R$ 360,00 em aberto de R$ 1.800,00 vencido no mês");
  });

  it("recebido após lembrete: o numerador em reais, o denominador em faturas", () => {
    const paid = result("paid_after_reminder", { numerator: 54000, denominator: 4, value: null });
    expect(formatMetricValue(paid)).toBe("R$ 540,00");
    expect(formatMetricDetail(paid)).toBe("4 mensalidades lembradas");
    expect(formatMetricDetail({ ...paid, denominator: 1 })).toBe("1 mensalidade lembrada");
  });

  it("avaliações: o total e quantas dentro dos critérios", () => {
    const g = result("graduations", { numerator: 5, denominator: 6, value: null });
    expect(formatMetricValue(g)).toBe("6");
    expect(formatMetricDetail(g)).toBe("5 dentro dos critérios");
  });

  it("novas matrículas: a contagem, sem denominador", () => {
    const n = result("new_enrollments", { numerator: 7, denominator: null, value: null });
    expect(formatMetricValue(n)).toBe("7");
    expect(formatMetricDetail(n)).toBeNull();
  });
});

describe("mês", () => {
  it("monthStart aceita AAAA-MM e qualquer dia; recusa o resto", () => {
    expect(monthStart("2026-12")).toBe("2026-12-01");
    expect(monthStart("2026-12-20")).toBe("2026-12-01");
    expect(monthStart("2026-13")).toBeNull();
    expect(monthStart("26-12")).toBeNull();
    expect(monthStart("2026-12-01'; drop")).toBeNull();
  });

  it("rótulo em português", () => {
    expect(formatMonthLabel("2026-03")).toBe("março de 2026");
  });

  it("tipo de registro desconhecido tem rótulo genérico", () => {
    expect(resultRowTypeLabel("attendance")).toBe("Presença ou falta");
    expect(resultRowTypeLabel("constructor")).toBe("Registro");
  });
});
