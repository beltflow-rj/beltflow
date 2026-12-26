import { describe, expect, it } from "vitest";

import { buildCashCsv, cashFileName } from "@/lib/export/cash";
import {
  type CashPayment,
  cashPeriodText,
  cashTotals,
  groupCash,
  parseCashPeriod,
  reversalText,
} from "@/lib/finance/cash";
import { cashHref } from "@/lib/finance/paths";

// Sprint 19a: o Caixa. O período, os totais feitos à mão, o que o estorno muda e a planilha.

const payment = (over: Partial<CashPayment> = {}): CashPayment => ({
  id: "p",
  studentId: "s",
  studentName: "Ana Fictícia",
  registrationNumber: 7,
  competence: "2027-01-01",
  amountCents: 18000,
  method: "pix",
  paidOn: "2026-12-30",
  recordedBy: "bete",
  recordedByName: "Bete",
  recordedOn: "2026-12-30",
  reversal: null,
  ...over,
});

describe("período", () => {
  const at = (params: Record<string, string | string[]>, today = "2026-12-26") =>
    parseCashPeriod(params, today);

  it("sem nada, ou com um nome que não existe, é hoje", () => {
    const today = { key: "today", from: "2026-12-26", to: "2026-12-26", problem: null };
    expect(at({})).toEqual(today);
    expect(at({ period: "ano" })).toEqual(today);
  });

  it("a semana começa na segunda, também no domingo e na virada do ano", () => {
    expect(at({ period: "week" })).toMatchObject({ from: "2026-12-21", to: "2026-12-26" });
    expect(at({ period: "week" }, "2026-12-27").from).toBe("2026-12-21");
    expect(at({ period: "week" }, "2026-12-28").from).toBe("2026-12-28");
    expect(at({ period: "week" }, "2027-01-01")).toMatchObject({
      from: "2026-12-28",
      to: "2027-01-01",
    });
  });

  it("o mês vai do dia 1º até hoje", () => {
    expect(at({ period: "month" })).toMatchObject({ from: "2026-12-01", to: "2026-12-26" });
    expect(at({ period: "month" }, "2027-01-01")).toMatchObject({
      from: "2027-01-01",
      to: "2027-01-01",
    });
  });

  it("entre duas datas: até 366 dias, contando as duas", () => {
    const range = (from: string, to: string) => at({ period: "custom", from, to });
    expect(range("2026-12-01", "2026-12-26")).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-26",
      problem: null,
    });
    expect(range("2025-12-26", "2026-12-26").problem).toBeNull();
    expect(range("2025-12-25", "2026-12-26").problem).toBe("O período pode ter até 366 dias.");
  });

  it("data que não vale mostra hoje e diz por quê", () => {
    const range = (from: string, to: string) => at({ period: "custom", from, to });
    expect(range("2026-12-26", "2026-12-01")).toMatchObject({
      from: "2026-12-26",
      to: "2026-12-26",
      problem: "A primeira data tem de vir antes da segunda.",
    });
    expect(range("2026-02-30", "2026-12-01").problem).toBe("Escolha as duas datas.");
    expect(range("", "").problem).toBe("Escolha as duas datas.");
    expect(range("2026-12-01", "2026-12-27").problem).toBe("O período vai só até hoje.");
    expect(at({ period: "custom", from: ["2026-12-01", "x"], to: "2026-12-02" }).from).toBe(
      "2026-12-01",
    );
  });

  it("o endereço leva só o período", () => {
    const days = { from: "2026-12-01", to: "2026-12-26" };
    expect(cashHref("a", { key: "today", ...days })).toBe("/app/a/finance/cash");
    expect(cashHref("a", { key: "week", ...days })).toBe("/app/a/finance/cash?period=week");
    expect(cashHref("a", { key: "custom", ...days })).toBe(
      "/app/a/finance/cash?period=custom&from=2026-12-01&to=2026-12-26",
    );
    expect(cashPeriodText(days)).toBe("01/12/2026 a 26/12/2026");
  });
});

// O cenário da virada, com a conta feita à mão:
//   30/12  Ana, janeiro, R$ 180,00 Pix
//          Bruno, dezembro, parcial R$ 100,00 dinheiro
//          Caio, R$ 1.800,00 dinheiro, estornado no mesmo dia (era R$ 180,00)
//          Caio, R$ 180,00 dinheiro
//   31/12  Dora, R$ 120,00 cartão, estornado em 02/01
//   02/01  Bruno, dezembro, o que faltava, R$ 80,00 Pix
// 30/12: 180 + 100 + 180 = 460,00. 31/12: 0,00 (era 120,00). 02/01: 80,00. Os três juntos: 540,00.
const scenario = [
  payment({ id: "ana" }),
  payment({ id: "bruno-1", competence: "2026-12-01", amountCents: 10000, method: "cash" }),
  payment({
    id: "caio-errado",
    amountCents: 180000,
    method: "cash",
    reversal: { on: "2026-12-30", byName: "Bete" },
  }),
  payment({ id: "caio", method: "cash" }),
  payment({
    id: "dora",
    amountCents: 12000,
    method: "card",
    paidOn: "2026-12-31",
    recordedOn: "2026-12-31",
    reversal: { on: "2027-01-02", byName: null },
  }),
  payment({
    id: "bruno-2",
    competence: "2026-12-01",
    amountCents: 8000,
    paidOn: "2027-01-02",
    recordedOn: "2027-01-02",
  }),
];
const ids = (list: readonly CashPayment[]) => list.map((p) => p.id);
const day = (on: string) => groupCash(scenario, { from: on, to: on });

describe("totais", () => {
  it("cada dia soma o que entrou nele, sem o estornado, também quando o estorno veio depois", () => {
    expect(cashTotals(day("2026-12-30").payments)).toEqual({
      cents: 46000,
      count: 3,
      byMethod: [
        { method: "cash", cents: 28000, count: 2 },
        { method: "pix", cents: 18000, count: 1 },
        { method: "card", cents: 0, count: 0 },
        { method: "transfer", cents: 0, count: 0 },
        { method: "other", cents: 0, count: 0 },
      ],
    });
    expect(cashTotals(day("2026-12-31").payments).cents).toBe(0);
    expect(cashTotals(day("2027-01-02").payments).cents).toBe(8000);
    const all = groupCash(scenario, { from: "2026-12-30", to: "2027-01-02" });
    expect(cashTotals(all.payments).cents).toBe(54000);
    expect(ids(all.reversed)).toEqual(["caio-errado", "dora"]);
    expect(all.reversedFromBefore).toEqual([]);
  });

  it("o estorno de outro dia aparece nos dois dias, e só muda o total do dia do pagamento", () => {
    expect(ids(day("2026-12-31").reversed)).toEqual(["dora"]);
    const later = day("2027-01-02");
    expect(later.reversed).toEqual([]);
    expect(ids(later.reversedFromBefore)).toEqual(["dora"]);
    expect(reversalText(later.reversedFromBefore[0]!)).toBe(
      "O total de 31/12/2026 ficou R$ 120,00 menor. O de 02/01/2027, dia do estorno, não mudou.",
    );
    expect(reversalText(scenario[2]!)).toBe(
      "Estornado no mesmo dia: não entra no total de 30/12/2026.",
    );
    expect(reversalText(scenario[0]!)).toBe("");
    expect(ids(day("2026-12-30").reversedFromBefore)).toEqual([]);
  });
});

describe("planilha", () => {
  const rows = (csv: string) => csv.replace("\uFEFF", "").trimEnd().split("\r\n");

  it("abre no Excel daqui, e a coluna Valor soma o total da tela", () => {
    const csv = buildCashCsv(groupCash(scenario, { from: "2026-12-30", to: "2027-01-02" }));
    expect(csv.startsWith("\uFEFFDia do pagamento;Aluno;Matrícula;Mês da mensalidade;Forma;")).toBe(
      true,
    );
    const [, first, ...others] = rows(csv);
    expect(first).toBe('30/12/2026;Ana Fictícia;7;01/2027;Pix;"180,00";;Bete;30/12/2026;;;');
    const values = [first!, ...others].map((line) => /;"(\d+),(\d\d)";;/.exec(line));
    const cents = values.reduce((sum, m) => sum + (m ? Number(m[1]! + m[2]!) : 0), 0);
    expect(cents).toBe(54000);
    expect(others.at(-1)).toContain('Cartão;;"120,00";Bete;31/12/2026;conta removida;02/01/2027;');
  });

  it("nome que começa como fórmula vira texto", () => {
    const csv = buildCashCsv({
      payments: [
        payment({ studentName: '=HYPERLINK("http://x")', recordedByName: "+cmd|calc" }),
        payment({ studentName: "@soma", recordedByName: null }),
      ],
      reversed: [],
      reversedFromBefore: [],
    });
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(";'+cmd|calc;");
    expect(csv).toContain(";'@soma;");
    expect(csv).toContain(";conta removida;");
  });

  it("o nome do arquivo só tem o período", () => {
    expect(cashFileName({ from: "2026-12-26", to: "2026-12-26" })).toBe("caixa-2026-12-26.csv");
    expect(cashFileName({ from: "2026-12-01", to: "2026-12-26" })).toBe(
      "caixa-2026-12-01-a-2026-12-26.csv",
    );
  });
});
