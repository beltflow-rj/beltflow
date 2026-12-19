import { describe, expect, it } from "vitest";

import {
  amountInputValue,
  archiveBlockedText,
  formatActivePlanCount,
  formatDueDay,
  formatPlanStudents,
  newPlanPath,
  normalizeAmountInput,
  planEditPath,
  planFormDefaults,
} from "@/components/finance/plans/plan-view";
import { PLAN_FIELDS } from "@/lib/finance/form-data";
import { parseBRLToCents } from "@/lib/finance/money";
import { planSchema } from "@/lib/validations/finance";

describe("amountInputValue", () => {
  it("mostra centavos no formato do campo, sem o R$", () => {
    expect(amountInputValue(18000)).toBe("180,00");
    expect(amountInputValue(123456)).toBe("1.234,56");
    expect(amountInputValue(1)).toBe("0,01");
  });

  it("volta ao mesmo valor pela conversão da ação", () => {
    for (const cents of [1, 99, 18000, 123456, 10_000_000]) {
      expect(parseBRLToCents(amountInputValue(cents))).toBe(cents);
    }
  });
});

describe("normalizeAmountInput", () => {
  it("formata o que a pessoa digitou em reais", () => {
    expect(normalizeAmountInput("180")).toBe("180,00");
    expect(normalizeAmountInput("180,5")).toBe("180,50");
    expect(normalizeAmountInput("1234,5")).toBe("1.234,50");
    expect(normalizeAmountInput("R$ 1.234,56")).toBe("1.234,56");
  });

  it("deixa texto inválido como está, para a pessoa corrigir", () => {
    expect(normalizeAmountInput("")).toBe("");
    expect(normalizeAmountInput("abc")).toBe("abc");
    expect(normalizeAmountInput("180.5")).toBe("180.5");
    expect(normalizeAmountInput("-10")).toBe("-10");
  });
});

describe("planFormDefaults", () => {
  it("plano novo começa vazio", () => {
    expect(planFormDefaults(null)).toEqual({ name: "", amount: "", description: "" });
  });

  it("edição traz os valores gravados, aceitos pelo planSchema", () => {
    const values = planFormDefaults({
      name: "Mensal adulto",
      amountCents: 18000,
      description: null,
    });
    expect(values).toEqual({ name: "Mensal adulto", amount: "180,00", description: "" });
    const parsed = planSchema.safeParse(values);
    expect(parsed.success && parsed.data).toEqual({
      name: "Mensal adulto",
      amount: 18000,
      description: null,
    });
  });

  it("usa exatamente os campos que a ação lê", () => {
    expect(Object.keys(planFormDefaults(null)).sort()).toEqual([...PLAN_FIELDS].sort());
  });
});

describe("textos da lista", () => {
  it("conta alunos e planos no singular e no plural", () => {
    expect(formatPlanStudents(0)).toBe("Nenhum aluno neste plano");
    expect(formatPlanStudents(1)).toBe("1 aluno neste plano");
    expect(formatPlanStudents(12)).toBe("12 alunos neste plano");
    expect(formatActivePlanCount(0)).toBe("Nenhum plano ativo");
    expect(formatActivePlanCount(1)).toBe("1 plano ativo");
    expect(formatActivePlanCount(3)).toBe("3 planos ativos");
  });

  it("explica o que fazer antes de arquivar um plano com alunos", () => {
    expect(archiveBlockedText(1)).toContain("do aluno ligado");
    expect(archiveBlockedText(4)).toContain("dos 4 alunos ligados");
  });

  it("vencimento padrão em texto, lembrando o mês curto a partir do dia 29", () => {
    expect(formatDueDay(10)).toBe("Dia 10 de cada mês");
    expect(formatDueDay(28)).toBe("Dia 28 de cada mês");
    expect(formatDueDay(31)).toContain("último dia");
  });
});

describe("caminhos", () => {
  it("cadastro e edição ficam sob a lista de planos, só com o id do plano", () => {
    expect(newPlanPath("demo")).toBe("/app/demo/finance/plans/new");
    expect(planEditPath("demo", "00000000-0000-4000-8000-000000000001")).toBe(
      "/app/demo/finance/plans/00000000-0000-4000-8000-000000000001",
    );
  });
});
