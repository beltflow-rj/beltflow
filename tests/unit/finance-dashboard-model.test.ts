import { describe, expect, it } from "vitest";

import {
  attendanceCardView,
  attendanceRate,
  dashboardCardsFor,
  financeCardView,
  formatPercent,
  formatPeriod,
  hasDashboard,
  studentsCardView,
} from "@/components/finance/dashboard/model";

// Painel da academia no início (Sprint 05): o que cada papel vê e os textos de cada número.

describe("cards do painel por papel", () => {
  it("dono e admin veem mensalidades, alunos e frequência", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(dashboardCardsFor(role)).toEqual({ finance: true, students: true, attendance: true });
      expect(hasDashboard(role)).toBe(true);
    }
  });
  it("financeiro vê dinheiro, alunos e o percentual de frequência (D-S3-10: sem contagens)", () => {
    expect(dashboardCardsFor("financial")).toEqual({
      finance: true,
      students: true,
      attendance: true,
    });
    expect(hasDashboard("financial")).toBe(true);
  });
  it("professor não tem painel: nenhum dinheiro, início de antes", () => {
    expect(dashboardCardsFor("instructor")).toEqual({
      finance: false,
      students: false,
      attendance: false,
    });
    expect(hasDashboard("instructor")).toBe(false);
  });
});

describe("frequência (D-S3-3)", () => {
  it("presenças ÷ (presenças + faltas), arredondada para o inteiro mais próximo", () => {
    expect(attendanceRate(3, 1)).toBe(75);
    expect(attendanceRate(2, 1)).toBe(67);
    expect(attendanceRate(1, 2)).toBe(33);
    expect(attendanceRate(1, 7)).toBe(13); // 12,5 sobe, como o round do Postgres
    expect(attendanceRate(5, 0)).toBe(100);
    expect(attendanceRate(0, 4)).toBe(0);
  });
  it("sem presença nem falta não há percentual", () => {
    expect(attendanceRate(0, 0)).toBeNull();
  });
  it("card mostra o período e diz quando não há registro", () => {
    const empty = attendanceCardView({
      from: "2026-11-20",
      to: "2026-12-19",
      present: 0,
      absent: 0,
      rate: null,
    });
    expect(empty.value).toBeNull();
    expect(empty.period).toBe("Últimos 30 dias, de 20/11/2026 a 19/12/2026");
    expect(empty.text).toBe("Nenhuma presença ou falta em chamada fechada neste período.");
    const full = attendanceCardView({
      from: "2026-11-20",
      to: "2026-12-19",
      present: 1,
      absent: 1,
      rate: 50,
    });
    expect(full.value).toBe("50%");
    expect(full.text).toBe(
      "1 presença e 1 falta nas chamadas fechadas. Falta justificada não conta.",
    );
    const financial = attendanceCardView({
      from: "2026-11-20",
      to: "2026-12-19",
      present: null,
      absent: null,
      rate: 75,
    });
    expect(financial.value).toBe("75%");
    expect(financial.text).toBe(
      "Presenças ÷ (presenças + faltas) nas chamadas fechadas. Falta justificada não conta.",
    );
  });
});

describe("formatos", () => {
  it("percentual em pt-BR com até 1 casa", () => {
    expect(formatPercent(12.5)).toBe("12,5%");
    expect(formatPercent(0)).toBe("0%");
    expect(formatPercent(100)).toBe("100%");
  });
  it("período com as duas datas", () => {
    expect(formatPeriod("2026-12-01", "2026-12-31")).toBe("de 01/12/2026 a 31/12/2026");
  });
});

describe("card Mensalidades", () => {
  const base = {
    competence: "2026-12-01",
    expectedCents: 54000,
    receivedCents: 18000,
    openCents: 36000,
    overdueCents: 18000,
    invoicesCount: 3,
    cancelledCount: 0,
    overdueCount: 1,
    delinquencyRate: 50,
  };
  it("diz o mês e mostra os valores em reais", () => {
    const view = financeCardView(base);
    expect(view.period).toBe("dezembro de 2026");
    expect(view.empty).toBe(false);
    expect(view.lines.map((l) => [l.label, l.value])).toEqual([
      ["Previsto", "R$ 540,00"],
      ["Recebido", "R$ 180,00"],
      ["A receber", "R$ 360,00"],
      ["Vencido", "R$ 180,00"],
    ]);
    expect(view.lines[0]?.hint).toBe("3 mensalidades, sem as canceladas");
    expect(view.lines[3]?.hint).toBe("1 mensalidade vencida");
    expect(view.delinquency.value).toBe("50%");
    expect(view.delinquency.text).toMatch(/Valor vencido em aberto ÷ valor vencido/);
  });
  it("sem mensalidade gerada: diz isso, sem zeros como se fossem resultado", () => {
    const view = financeCardView({
      ...base,
      expectedCents: 0,
      receivedCents: 0,
      openCents: 0,
      overdueCents: 0,
      invoicesCount: 0,
      overdueCount: 0,
      delinquencyRate: null,
    });
    expect(view.empty).toBe(true);
    expect(view.emptyText).toBe("Nenhuma mensalidade gerada para dezembro de 2026.");
  });
  it("todas canceladas: não diz que nenhuma foi gerada", () => {
    const view = financeCardView({ ...base, invoicesCount: 0, cancelledCount: 3 });
    expect(view.empty).toBe(true);
    expect(view.emptyText).toBe("As mensalidades de dezembro de 2026 foram canceladas.");
  });
  it("nada venceu ainda: sem percentual inventado", () => {
    const view = financeCardView({
      ...base,
      overdueCents: 0,
      overdueCount: 0,
      delinquencyRate: null,
    });
    expect(view.delinquency.value).toBe("Sem vencidas");
    expect(view.delinquency.text).toBe("Nenhuma mensalidade de dezembro de 2026 venceu até hoje.");
    expect(view.lines[3]?.hint).toBeUndefined();
  });
  it("inadimplência com casa decimal", () => {
    expect(financeCardView({ ...base, delinquencyRate: 33.3 }).delinquency.value).toBe("33,3%");
  });
});

describe("card Alunos", () => {
  it("ativos, experimentais e matrículas do mês", () => {
    const view = studentsCardView({
      active: 12,
      experimental: 2,
      newThisMonth: 3,
      competence: "2026-12-01",
    });
    expect(view.active).toBe("12");
    expect(view.activeText).toBe("alunos ativos hoje");
    expect(view.experimentalText).toBe("2 em período experimental");
    expect(view.newText).toBe("3 matrículas com data em dezembro de 2026.");
  });
  it("singular e zero", () => {
    const view = studentsCardView({
      active: 1,
      experimental: 0,
      newThisMonth: 0,
      competence: "2027-01-01",
    });
    expect(view.activeText).toBe("aluno ativo hoje");
    expect(view.experimentalText).toBe("Nenhum em período experimental");
    expect(view.newText).toBe("Nenhuma matrícula com data em janeiro de 2027.");
    expect(
      studentsCardView({ active: 0, experimental: 0, newThisMonth: 1, competence: "2027-01-01" })
        .newText,
    ).toBe("1 matrícula com data em janeiro de 2027.");
  });
});
