import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  FinanceSummaryView,
  HighlightAmount,
  summaryHighlight,
} from "@/components/finance/invoices/finance-summary";
import { ringArcs } from "@/components/finance/invoices/received-ring";
import type { FinanceSummary } from "@/lib/data/finance";

// Design v2 do Financeiro: a frase e a pose do destaque e os trechos do anel, sempre a partir dos
// números da RPC finance_summary.

const base: FinanceSummary = {
  competence: "2026-12-01",
  today: "2026-12-19",
  expectedCents: 40000,
  receivedCents: 10000,
  openCents: 30000,
  overdueCents: 20000,
  invoicesCount: 4,
  paidCount: 1,
  partialCount: 0,
  openCount: 3,
  overdueCount: 2,
  cancelledCount: 0,
  delinquencyRate: 66.7,
};

describe("destaque do resumo do mês", () => {
  it("com vencidas: chama para cobrar (Guarda) e mostra o valor vencido", () => {
    const h = summaryHighlight(base);
    expect(h.pose).toBe("guarda");
    expect(h.overdue).toBe(true);
    expect(h.text).toContain("R$\u00a0200,00 vencidos em 2 mensalidades");
  });
  it("sem vencidas, mas com o que receber: em dia (Piscada)", () => {
    const h = summaryHighlight({ ...base, overdueCents: 0, overdueCount: 0 });
    expect(h.pose).toBe("piscada");
    expect(h.overdue).toBe(false);
    // Só fala do mês escolhido: pode haver vencidas de outros meses.
    expect(h.text).toBe(
      "Faltam R$\u00a0300,00 a receber. Nenhuma mensalidade deste mês venceu até hoje.",
    );
  });
  it("tudo pago: Oss", () => {
    const h = summaryHighlight({ ...base, openCents: 0, overdueCents: 0, overdueCount: 0 });
    expect(h.pose).toBe("oss");
    expect(h.text).toBe("Todas as mensalidades do mês estão pagas.");
  });
  it("todas canceladas: diz isso, sem comemorar", () => {
    const h = summaryHighlight({
      ...base,
      expectedCents: 0,
      receivedCents: 0,
      openCents: 0,
      overdueCents: 0,
      invoicesCount: 0,
      paidCount: 0,
      openCount: 0,
      overdueCount: 0,
      cancelledCount: 3,
      delinquencyRate: null,
    });
    expect(h).toEqual({
      pose: "duvida",
      text: "As mensalidades deste mês foram canceladas.",
      overdue: false,
    });
  });
});

describe("junto do Recebido", () => {
  const view = (over: Partial<FinanceSummary> = {}) =>
    renderToStaticMarkup(
      createElement(FinanceSummaryView, {
        summary: { ...base, ...over },
        monthLabel: "janeiro de 2027",
        overdueHref: "/x",
        cashHref: "/c",
      }),
    );
  const LINE = "Conta pelo mês da mensalidade, e não pelo dia em que o dinheiro entrou.";
  it("diz uma vez que conta o mês da mensalidade; sem mensalidade no mês, não há o que explicar", () => {
    expect(view().split(LINE)).toHaveLength(2);
    expect(view({ invoicesCount: 0, cancelledCount: 0 })).not.toContain(LINE);
  });
});

describe("valor do destaque", () => {
  it("fica numa linha só e diminui para caber, conforme o tamanho do valor", () => {
    const html = renderToStaticMarkup(HighlightAmount({ cents: 10_241_648 }));
    expect(html).toMatch(/whitespace-nowrap[^>]*>R\$ 102\.416,48</);
    expect(html).toContain("font-size:clamp(1.125rem, calc(100cqi / 6.89), 1em)");
  });
});

describe("trechos do anel", () => {
  const seg = (key: string, cents: number) => ({ key, cents, className: "" });
  it("dividem o anel na proporção do previsto, um depois do outro", () => {
    const [a, b, c] = ringArcs([seg("r", 10000), seg("o", 10000), seg("v", 20000)], 40000);
    const full = a!.length + b!.length + c!.length;
    expect(a!.length / full).toBeCloseTo(0.25);
    expect(b!.start).toBeCloseTo(a!.length);
    expect(c!.start).toBeCloseTo(a!.length + b!.length);
  });
  it("nunca passam de uma volta e ignoram valores negativos ou previsto zero", () => {
    const arcs = ringArcs([seg("r", 50000), seg("o", 10000)], 40000);
    expect(arcs[1]!.length).toBe(0);
    expect(ringArcs([seg("r", -5)], 100)[0]!.length).toBe(0);
    expect(ringArcs([seg("r", 100)], 0)[0]!.length).toBe(0);
  });
});
