import { describe, expect, it } from "vitest";

import type { BeltSystem } from "@/lib/data/graduation";
import {
  classSummaryItems,
  confirmJustificationReasons,
  confirmSeals,
  confirmSentence,
  defaultDestinationFor,
  degreeChoices,
  destinationOptions,
  isKidsOnlyBelt,
  promotionSentence,
  sealPreview,
  skippedBeltSeals,
  stepInfos,
  suggestedTrack,
  yearAge,
} from "@/lib/graduation/approval";
import type { EligibilityRow } from "@/lib/graduation/domain";
import type { BeltColor, BeltTrack } from "@/lib/graduation/official-rules";

// Telas "Aprovar graduação" e "Confirmar faixa atual": só montam opções e textos a partir do que o
// banco calculou. Nenhuma destas funções decide se o passo está dentro da regra.

function level(id: string, belt: BeltColor, position: number, maxDegrees = 4, active = true) {
  return {
    id,
    belt,
    position,
    active,
    maxDegrees,
    minMonthsInBelt: null,
    degreeMinMonths: null,
    beltMinClasses: null,
    degreeMinClasses: null,
    requireAllDegrees: false,
  };
}

const SYSTEMS: BeltSystem[] = [
  {
    id: "sys-adults",
    track: "adults",
    templateVersion: "ibjjf-3.3-2026-06",
    reviewedAt: null,
    levels: [
      level("a-white", "white", 1),
      level("a-blue", "blue", 2),
      level("a-purple", "purple", 3),
      level("a-brown", "brown", 4, 4, false),
      level("a-black", "black", 5, 6),
    ],
  },
  {
    id: "sys-kids",
    track: "kids",
    templateVersion: "ibjjf-3.3-2026-06",
    reviewedAt: null,
    levels: [level("k-white", "white", 1, 5), level("k-green", "green", 12, 3)],
  },
];

function row(partial: Partial<EligibilityRow>): EligibilityRow {
  return {
    studentId: "s1",
    fullName: "Aluno",
    status: "active",
    birthDate: "1990-01-01",
    declaredBelt: null,
    declaredDegree: null,
    track: "adults",
    belt: "blue",
    degree: 3,
    beltSince: "2024-01-01",
    lastGraduatedOn: "2025-01-01",
    stepKind: "degree",
    targetLevelId: "a-blue",
    targetBelt: "blue",
    targetDegree: 4,
    situation: "no_criterion",
    withinOfficial: true,
    withinAcademy: true,
    criteria: [],
    reductions: [],
    warnings: [],
    yearAge: 36,
    ...partial,
  };
}

const BLUE_3 = { track: "adults" as BeltTrack, belt: "blue" as BeltColor, degree: 3 };

describe("destinationOptions: passos calculados primeiro, depois outro passo à frente", () => {
  const rows = [
    row({}),
    row({
      stepKind: "belt",
      targetLevelId: "a-purple",
      targetBelt: "purple",
      targetDegree: 0,
      situation: "ready",
    }),
  ];
  const options = destinationOptions(rows, SYSTEMS, BLUE_3);

  it("calculados na ordem do banco, com a situação no rótulo", () => {
    expect(options.slice(0, 2).map((o) => [o.key, o.label, o.computed])).toEqual([
      ["s0", "4º grau na azul (sem critério definido)", true],
      ["s1", "Faixa roxa (pronto para avaliação)", true],
    ]);
  });

  it("na faixa atual, o grau só vai acima do atual; nas outras, de 0 ao máximo", () => {
    expect(degreeChoices(options[0]!)).toEqual([4]);
    expect(degreeChoices(options[1]!)).toEqual([0, 1, 2, 3, 4]);
  });

  it("outro passo à frente: faixas ativas seguintes da trilha, sem repetir as calculadas nem as desligadas", () => {
    const others = options.filter((o) => !o.computed);
    expect(others.map((o) => [o.levelId, o.label, o.stepKind])).toEqual([
      ["a-black", "Faixa preta", "belt"],
    ]);
    expect(degreeChoices(others[0]!)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("sem passo calculado (da preta em diante), oferece mais graus na faixa atual", () => {
    const black = destinationOptions([], SYSTEMS, { track: "adults", belt: "black", degree: 1 });
    expect(black.map((o) => [o.key, o.label, o.minDegree, o.maxDegree])).toEqual([
      ["o:a-black", "Outro grau na faixa preta", 2, 6],
    ]);
  });

  it("passagem do grupo verde: azul e roxa do adulto, grau 0 editável", () => {
    const transition = destinationOptions(
      [
        row({
          track: "kids",
          belt: "green",
          degree: 3,
          stepKind: "adult_transition",
          targetLevelId: "a-blue",
          targetBelt: "blue",
          targetDegree: 0,
          situation: "ready",
        }),
        row({
          track: "kids",
          belt: "green",
          degree: 3,
          stepKind: "adult_transition",
          targetLevelId: "a-purple",
          targetBelt: "purple",
          targetDegree: 0,
          situation: "ready",
        }),
      ],
      SYSTEMS,
      { track: "kids", belt: "green", degree: 3 },
    );
    const computed = transition.filter((o) => o.computed);
    expect(computed.map((o) => [o.track, o.belt, o.degree, o.stepKind])).toEqual([
      ["adults", "blue", 0, "adult_transition"],
      ["adults", "purple", 0, "adult_transition"],
    ]);
    expect(degreeChoices(computed[0]!)).toEqual([0, 1, 2, 3, 4]);
    // Regra 5: com a passagem calculada, ela é o único passo (nada de faixa infantil à frente).
    expect(transition.filter((o) => !o.computed)).toEqual([]);
  });

  it("destino inicial: o primeiro passo pronto; sem pronto, o primeiro calculado", () => {
    expect(defaultDestinationFor(options, stepInfos(rows))).toBe("s1");
    expect(defaultDestinationFor(options, stepInfos([row({})]))).toBe("s0");
    expect(defaultDestinationFor([], [])).toBe("");
  });
});

describe("stepInfos e sealPreview: a prévia do selo vem da linha do banco", () => {
  const steps = stepInfos([
    row({ withinOfficial: true, withinAcademy: true }),
    row({
      stepKind: "belt",
      targetLevelId: "a-purple",
      targetBelt: "purple",
      targetDegree: 0,
      withinOfficial: false,
      withinAcademy: true,
      warnings: ["official_reduction", "on_leave"],
    }),
    row({ stepKind: "registration_only", targetLevelId: null, targetBelt: null }),
  ]);

  it("ignora a linha sem destino e guarda só os avisos que não repetem a redução", () => {
    expect(steps).toHaveLength(2);
    expect(steps[1]!.warnings).toEqual(["official_reduction", "on_leave"]);
    expect(steps[1]!.criteria).toEqual([]);
  });

  it("dentro, fora (com os selos) e fora da ordem calculada", () => {
    expect(sealPreview({ levelId: "a-blue" }, 4, steps)).toEqual({ kind: "within" });
    expect(sealPreview({ levelId: "a-purple" }, 0, steps)).toEqual({
      kind: "outside",
      skip: false,
      official: true,
      academy: false,
    });
    expect(sealPreview({ levelId: "a-purple" }, 2, steps)).toEqual({ kind: "unplanned" });
    expect(sealPreview({ levelId: "a-black" }, 0, steps)).toEqual({ kind: "unplanned" });
  });
});

describe("faixa pulada (regra 8): o selo sai mesmo sem a linha do banco", () => {
  it("no adulto, fora da regra da IBJJF; no infantil, fora do critério da academia", () => {
    expect(skippedBeltSeals({ computed: false, stepKind: "belt", track: "adults" })).toEqual({
      official: true,
      academy: false,
    });
    expect(skippedBeltSeals({ computed: false, stepKind: "belt", track: "kids" })).toEqual({
      official: false,
      academy: true,
    });
    expect(skippedBeltSeals({ computed: true, stepKind: "belt", track: "adults" })).toBeNull();
    // Outro grau na faixa atual não é faixa pulada: o banco decide (prévia "unplanned").
    expect(skippedBeltSeals({ computed: false, stepKind: "degree", track: "adults" })).toBeNull();
    expect(
      sealPreview(
        { levelId: "a-black", computed: false, stepKind: "belt", track: "adults" },
        0,
        [],
      ),
    ).toEqual({ kind: "outside", skip: true, official: true, academy: false });
    expect(
      sealPreview(
        { levelId: "a-blue", computed: false, stepKind: "degree", track: "adults" },
        4,
        [],
      ),
    ).toEqual({ kind: "unplanned" });
  });

  it("selos da confirmação da faixa atual, pelos motivos", () => {
    expect(confirmSeals(["age"])).toEqual({ official: true, academy: false });
    expect(confirmSeals(["above_declared", "reconfirmation"])).toEqual({
      official: false,
      academy: true,
    });
    expect(confirmSeals([])).toEqual({ official: false, academy: false });
  });
});

describe("resumo da aprovação: aulas sem repetir o rótulo", () => {
  it("uma vez cada contagem, com o valor só em número (ou dados parciais)", () => {
    const items = classSummaryItems([
      row({
        criteria: [
          {
            key: "classes_since_degree",
            source: "academy",
            required: null,
            achieved: 4,
            met: null,
            partial: false,
          },
        ],
      }),
      row({
        criteria: [
          {
            key: "classes_in_belt",
            source: "academy",
            required: 40,
            achieved: 9,
            met: null,
            partial: true,
          },
          {
            key: "classes_since_degree",
            source: "academy",
            required: null,
            achieved: 99,
            met: null,
            partial: false,
          },
        ],
      }),
    ]);
    expect(items).toEqual([
      { label: "Aulas desde o último grau", value: "4" },
      { label: "Aulas nesta faixa", value: "9, dados parciais" },
    ]);
  });
});

describe("frases da confirmação", () => {
  it("passa de Azul, 4º grau, para Roxa", () => {
    expect(
      promotionSentence(
        "Ana",
        { track: "adults", belt: "blue", degree: 4 },
        { track: "adults", belt: "purple", degree: 0 },
        "2026-12-18",
      ),
    ).toBe("Ana passa de Azul, 4º grau, para Roxa em 18/12/2026.");
  });

  it("sem grau, sem vírgula; a trilha aparece só quando muda", () => {
    expect(
      promotionSentence(
        "Bia",
        { track: "adults", belt: "blue", degree: 0 },
        { track: "adults", belt: "blue", degree: 1 },
        "2026-01-05",
      ),
    ).toBe("Bia passa de Azul para Azul, 1º grau em 05/01/2026.");
    expect(
      promotionSentence(
        "Caio",
        { track: "kids", belt: "white", degree: 2 },
        { track: "adults", belt: "white", degree: 0 },
        "2026-12-18",
      ),
    ).toBe("Caio passa de Branca (infantil), 2º grau, para Branca (adulto) em 18/12/2026.");
  });

  it("confirmação da faixa atual", () => {
    expect(confirmSentence("Ana", "blue", 2, "2024-03-01")).toBe(
      "Ana: faixa atual Azul, 2º grau, desde 01/03/2024.",
    );
    expect(confirmSentence("Ana", "white", 0, "2024-03-01")).toBe(
      "Ana: faixa atual Branca desde 01/03/2024.",
    );
  });
});

describe("confirmar faixa: trilha sugerida e prévia da justificativa", () => {
  it("idade do ano e faixas só do infantil", () => {
    expect(yearAge("2010-12-31", "2026-01-01")).toBe(16);
    expect(isKidsOnlyBelt("grey")).toBe(true);
    expect(isKidsOnlyBelt("white")).toBe(false);
    expect(isKidsOnlyBelt("blue")).toBe(false);
  });

  it("trilha pela faixa declarada; branca ou sem faixa, pela idade do ano", () => {
    expect(suggestedTrack("orange", 16)).toBe("kids");
    expect(suggestedTrack("blue", 15)).toBe("adults");
    expect(suggestedTrack("white", 15)).toBe("kids");
    expect(suggestedTrack("white", 16)).toBe("adults");
    expect(suggestedTrack(null, 30)).toBe("adults");
  });

  const base = {
    track: "adults" as BeltTrack,
    belt: "blue" as BeltColor,
    degree: 2,
    declaredBelt: "blue" as BeltColor,
    declaredDegree: 2,
    hasHistory: false,
    age: 30,
  };

  it("igual à declarada, adulto: sem justificativa", () => {
    expect(confirmJustificationReasons(base)).toEqual([]);
  });

  it("acima da declarada (faixa ou grau), reconfirmação e idade abaixo da mínima", () => {
    expect(confirmJustificationReasons({ ...base, degree: 3 })).toEqual(["above_declared"]);
    expect(confirmJustificationReasons({ ...base, belt: "purple", degree: 0 })).toEqual([
      "above_declared",
    ]);
    expect(confirmJustificationReasons({ ...base, hasHistory: true })).toEqual(["reconfirmation"]);
    expect(confirmJustificationReasons({ ...base, age: 15 })).toEqual(["age"]);
    expect(
      confirmJustificationReasons({
        ...base,
        track: "kids",
        belt: "orange",
        degree: 0,
        declaredBelt: "orange",
        declaredDegree: 0,
        age: 8,
      }),
    ).toEqual(["age"]);
  });

  it("declarada de outra trilha: não compara; sem declarada, só a branca sem grau fica dentro", () => {
    expect(
      confirmJustificationReasons({ ...base, declaredBelt: "green", declaredDegree: 1 }),
    ).toEqual([]);
    expect(
      confirmJustificationReasons({
        ...base,
        belt: "white",
        degree: 0,
        declaredBelt: null,
        declaredDegree: null,
      }),
    ).toEqual([]);
    expect(
      confirmJustificationReasons({
        ...base,
        belt: "white",
        degree: 1,
        declaredBelt: null,
        declaredDegree: null,
      }),
    ).toEqual(["above_declared"]);
  });
});
