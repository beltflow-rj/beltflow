import { describe, expect, it } from "vitest";

import {
  CAUSAL_NOTE,
  formatCount,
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
    for (const text of [info.label, info.definition, info.window, info.source, info.emptyText])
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

  it("frequência: só a chamada fechada, como o banco conta", () => {
    // Na chamada aberta a falta ainda não nasceu: contada, puxaria o número para 100% (R1).
    expect(METRIC_INFO.attendance_rate.definition).toMatch(/com a chamada fechada\./);
    expect(METRIC_INFO.attendance_rate.definition).not.toMatch(/não canceladas/);
  });

  it("novas matrículas: a regra das datas em uma frase só", () => {
    const { definition, window } = METRIC_INFO.new_enrollments;
    // Quem já entra ativo (e a planilha importada) conta pela data de matrícula, não pelo dia do
    // lançamento; experimental e rematrícula contam no dia da mudança (migration 20270101000400).
    // Quem veio da planilha sem a data não conta (R8, migration 20270101000600).
    expect(definition).toMatch(/data de matrícula/);
    expect(definition).toMatch(/planilha sem essa data não conta/);
    expect(definition).toMatch(/experimental/);
    expect(definition).toMatch(/voltou depois de sair/);
    expect(definition.match(/\./g)).toHaveLength(1);
    expect(window).toMatch(/volta de afastamento não conta/);
  });
});

describe("formatMetricValue e formatMetricDetail", () => {
  it("percentual com 1 casa e o denominador", () => {
    expect(formatMetricValue(result("attendance_rate", { value: 62.5 }))).toBe("62,5%");
    expect(formatMetricDetail(result("attendance_rate"))).toBe(
      "12 presenças de 30 presenças e faltas",
    );
  });

  it.each([
    ["attendance_rate", "—", "Nenhuma presença ou falta em chamada fechada no mês."],
    ["delinquency_rate", "—", "Nenhuma mensalidade venceu no mês."],
    ["lead_conversion", "—", "Nenhum interessado chegou no mês."],
    ["retention", "—", "Nenhum aluno estava ativo no início do mês."],
    ["reengagement", "—", "Nenhum aviso com ação entrou na conta do mês."],
    ["paid_after_reminder", "R$ 0,00", "Nenhuma mensalidade lembrada entrou na conta do mês."],
    ["graduations", "0", "Nenhuma graduação aprovada no mês."],
    ["new_enrollments", "0", "Nenhuma matrícula nova no mês."],
  ] as const)("%s sem nada no mês: %s e a frase dele", (metric, value, detail) => {
    // Zero e nulo dizem a mesma coisa (academy_results manda nulo na métrica sem denominador).
    for (const denominator of [0, null]) {
      const empty = result(metric, { numerator: 0, denominator, value: null });
      expect(formatMetricDetail(empty)).toBe(detail);
    }
    expect(
      formatMetricValue(result(metric, { numerator: 0, denominator: 0, value: null })).replace(
        /\u00a0/g,
        " ",
      ),
    ).toBe(value);
    // O defeito que existia: "Nenhum registro de interessados do mês no mês.".
    expect(detail.match(/mês/g)).toHaveLength(1);
  });

  it("cobre as oito métricas: nenhuma fica sem frase de mês vazio", () => {
    const texts = RESULT_METRICS.map((m) =>
      formatMetricDetail(result(m, { numerator: 0, denominator: 0, value: null })),
    );
    expect(texts.every((t) => t !== null && /^Nenhuma? .*\.$/.test(t))).toBe(true);
    expect(new Set(texts).size).toBe(RESULT_METRICS.length);
  });

  it.each([
    ["attendance_rate", 1, 30, "1 presença de 30 presenças e faltas"],
    ["attendance_rate", 1, 1, "1 presença de 1 presença ou falta"],
    ["attendance_rate", 0, 1, "0 presenças de 1 presença ou falta"],
    ["lead_conversion", 3, 10, "3 viraram alunos de 10 interessados do mês"],
    ["lead_conversion", 1, 1, "1 virou aluno de 1 interessado do mês"],
    ["lead_conversion", 0, 1, "0 viraram alunos de 1 interessado do mês"],
    ["retention", 40, 42, "40 continuaram ativos de 42 ativos no início"],
    ["retention", 1, 1, "1 continuou ativo de 1 ativo no início"],
    ["reengagement", 2, 5, "2 voltaram a treinar de 5 avisos com ação"],
    ["reengagement", 1, 1, "1 voltou a treinar de 1 aviso com ação"],
    ["attendance_rate", 2600, 3250, "2.600 presenças de 3.250 presenças e faltas"],
  ] as const)("%s com %i de %i", (metric, numerator, denominator, text) => {
    expect(formatMetricDetail(result(metric, { numerator, denominator }))).toBe(text);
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

  it("contagem com separador de milhar", () => {
    expect(formatCount(12)).toBe("12");
    expect(formatCount(3250)).toBe("3.250");
  });

  it("rótulo em português", () => {
    expect(formatMonthLabel("2026-03")).toBe("março de 2026");
  });

  it("tipo de registro desconhecido tem rótulo genérico", () => {
    expect(resultRowTypeLabel("attendance")).toBe("Presença ou falta");
    expect(resultRowTypeLabel("constructor")).toBe("Registro");
  });
});
