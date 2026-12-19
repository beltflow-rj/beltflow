import { describe, expect, it } from "vitest";

import {
  beltLockText,
  durationText,
  exactDegreeValue,
  fullMonthsBetween,
  latestActiveGraduation,
} from "@/lib/graduation/student-view";

// Ficha do aluno e edição (Sprint 04): exibição do histórico e da faixa travada.

describe("latestActiveGraduation: a que pode ser anulada", () => {
  it("a primeira ativa do histórico (que já chega do mais recente ao mais antigo)", () => {
    const history = [
      { id: "c", voidedAt: "2026-12-10T10:00:00Z" },
      { id: "b", voidedAt: null },
      { id: "a", voidedAt: null },
    ];
    expect(latestActiveGraduation(history)?.id).toBe("b");
  });

  it("tudo anulado ou vazio: nenhuma", () => {
    expect(latestActiveGraduation([{ id: "a", voidedAt: "2026-01-01T00:00:00Z" }])).toBeNull();
    expect(latestActiveGraduation([])).toBeNull();
  });
});

describe("tempo na faixa (da preta em diante, só informação)", () => {
  it("meses completos, como age() do Postgres", () => {
    expect(fullMonthsBetween("2024-03-15", "2026-12-18")).toBe(33);
    expect(fullMonthsBetween("2024-03-20", "2024-04-19")).toBe(0);
    expect(fullMonthsBetween("2024-03-20", "2024-04-20")).toBe(1);
    expect(fullMonthsBetween("2026-12-20", "2026-12-18")).toBe(0);
  });

  it("anos e meses por extenso", () => {
    expect(durationText(0)).toBe("menos de 1 mês");
    expect(durationText(1)).toBe("1 mês");
    expect(durationText(5)).toBe("5 meses");
    expect(durationText(12)).toBe("1 ano");
    expect(durationText(26)).toBe("2 anos e 2 meses");
    expect(durationText(37)).toBe("3 anos e 1 mês");
  });
});

describe("edição do aluno com histórico: a faixa declarada trava", () => {
  it("com faixa atual confirmada", () => {
    expect(beltLockText({ belt: "blue", degree: 2 }, { belt: "white", degree: null })).toBe(
      "Faixa atual: Azul, 2º grau. Muda só por graduação aprovada.",
    );
  });

  it("histórico todo anulado: volta a confirmar, e a declarada continua travada", () => {
    expect(beltLockText(null, { belt: "purple", degree: 1 })).toBe(
      "Faixa a confirmar (declarada: Roxa, 1º grau). A faixa declarada não muda mais depois da primeira confirmação.",
    );
    expect(beltLockText(null, { belt: null, degree: null })).toContain("declarada: não informada");
  });

  it("o grau vai exatamente como gravado: 0 não vira vazio (o banco veria mudança)", () => {
    expect(exactDegreeValue(0)).toBe("0");
    expect(exactDegreeValue(3)).toBe("3");
    expect(exactDegreeValue(null)).toBe("");
  });
});
