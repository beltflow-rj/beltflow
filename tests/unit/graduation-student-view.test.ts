import { describe, expect, it } from "vitest";

import type { BeltColor } from "@/lib/graduation/official-rules";
import {
  beltBefore,
  beltLockText,
  durationText,
  exactDegreeValue,
  fullMonthsBetween,
  historyLines,
  latestActiveGraduation,
  SEAL_EXPLANATION,
  sealsSentence,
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

describe("beltBefore: a faixa que o aluno tinha na aprovação", () => {
  const entry = (belt: BeltColor, approvedAt: string, voidedAt: string | null = null) => ({
    belt,
    approvedAt,
    voidedAt,
  });
  const purple = entry("purple", "2026-01-10T12:00:00Z");

  it("a do registro que valia, e nenhuma na primeira confirmação", () => {
    const brown = entry("brown", "2026-12-10T12:00:00Z");
    expect(beltBefore(brown, [brown, purple])).toBe("purple");
    expect(beltBefore(purple, [brown, purple])).toBeNull();
  });

  it("registro anulado só conta se ainda valia no dia", () => {
    const wrong = entry("brown", "2026-02-01T12:00:00Z", "2026-02-02T12:00:00Z");
    // Anulado antes da nova aprovação: vale o de antes dele.
    const again = entry("brown", "2026-02-03T12:00:00Z");
    expect(beltBefore(again, [again, wrong, purple])).toBe("purple");
    // Anulado depois: naquele dia a faixa era a dele.
    const black = entry("black", "2026-02-01T18:00:00Z", "2026-02-02T11:00:00Z");
    expect(beltBefore(black, [black, wrong, purple])).toBe("brown");
  });

  it("a anulada de data maior, aprovada depois, não passa na frente", () => {
    const later = entry("black", "2026-03-01T12:00:00Z", "2026-03-02T12:00:00Z");
    const brown = entry("brown", "2026-02-01T12:00:00Z");
    expect(beltBefore(brown, [later, brown, purple])).toBe("purple");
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

describe("histórico: ponto de partida, autoria e selos", () => {
  const base = {
    approvedAt: "2026-12-19T15:00:00Z",
    approverName: "Ana",
    approverBelt: "black" as const,
    approverDegree: 2,
  };
  it("ponto de partida: faixa desde, último grau e quem confirmou", () => {
    expect(
      historyLines(
        {
          ...base,
          kind: "starting_point",
          degree: 2,
          graduatedOn: "2026-08-21",
          beltSince: "2025-04-28",
        },
        "America/Sao_Paulo",
      ),
    ).toEqual([
      "Na faixa desde 28/04/2025.",
      "Último grau em 21/08/2026.",
      "Confirmada em 19/12/2026 por Ana (Preta, 2º grau).",
    ]);
    // Sem grau, não há "último grau".
    expect(
      historyLines(
        {
          ...base,
          kind: "starting_point",
          degree: 0,
          graduatedOn: "2025-04-28",
          beltSince: "2025-04-28",
        },
        "America/Sao_Paulo",
      ),
    ).toEqual(["Na faixa desde 28/04/2025.", "Confirmada em 19/12/2026 por Ana (Preta, 2º grau)."]);
  });
  it("graduação: quem aprovou e quando foi registrada (no fuso da academia)", () => {
    expect(
      historyLines(
        {
          ...base,
          approvedAt: "2026-12-20T01:30:00Z",
          kind: "promotion",
          degree: 0,
          graduatedOn: "2026-12-10",
          beltSince: null,
        },
        "America/Sao_Paulo",
      ),
    ).toEqual(["Aprovada por Ana (Preta, 2º grau), registrada em 19/12/2026."]);
  });
  it("selos: frase da confirmação e explicação de cada um", () => {
    expect(sealsSentence({ official: true, academy: false })).toBe(
      "Sai com o selo: Fora da regra da IBJJF.",
    );
    expect(sealsSentence({ official: true, academy: true })).toBe(
      "Sai com os selos: Fora da regra da IBJJF e Fora do critério da academia.",
    );
    expect(sealsSentence({ official: false, academy: false })).toBe("");
    expect(SEAL_EXPLANATION.official).toBe(
      "Fora da regra da IBJJF: idade, tempo ou ordem oficial não cumpridos.",
    );
    expect(SEAL_EXPLANATION.academy).toBe(
      "Fora do critério da academia: o critério definido pelo dono não estava cumprido.",
    );
  });
});
