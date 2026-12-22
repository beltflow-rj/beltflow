import { describe, expect, it } from "vitest";

import { displayBelt } from "@/lib/graduation/display-belt";
import {
  ITEM_1_4,
  kidsSuggestionFor,
  suggestionText,
  usesItem14,
} from "@/lib/graduation/ibjjf-suggestions";
import { OFFICIAL_BELT_RULES } from "@/lib/graduation/official-rules";
import {
  applyKidsSuggestion,
  type BeltLevelInput,
  blackEquivalenceText,
  classesValueText,
  degreeLimit,
  degreesValueText,
  inactiveBeltText,
  isRegistrationOnly,
  levelsToRows,
  monthsValueText,
  officialDegreesText,
  officialMinAgeText,
  officialMinTimeText,
  officialRule,
  rowsToPayload,
  rulesFormSchema,
  serializeLevels,
} from "@/lib/graduation/rules-form";
import { beltSystemRulesSchema } from "@/lib/validations/graduation";

// Tela "Critérios de graduação" (Sprint 04): sugestões da IBJJF, linhas do formulário, o JSON de
// save_belt_system e os textos da regra oficial. E a faixa mostrada na lista de alunos.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function level(n: number, belt: BeltLevelInput["belt"], extra: Partial<BeltLevelInput> = {}) {
  return {
    id: uuid(n),
    belt,
    position: n,
    active: true,
    maxDegrees: 0,
    minMonthsInBelt: null,
    degreeMinMonths: null,
    beltMinClasses: null,
    degreeMinClasses: null,
    requireAllDegrees: false,
    ...extra,
  } satisfies BeltLevelInput;
}

const KIDS = OFFICIAL_BELT_RULES.filter((r) => r.track === "kids").map((r) =>
  level(r.position, r.belt),
);

describe("sugestões da IBJJF (trilha infantil)", () => {
  it("trimestral: 3 graus, 3 meses entre graus, 12 meses na faixa", () => {
    expect(kidsSuggestionFor("grey", "quarterly")).toEqual({
      maxDegrees: 3,
      degreeMinMonths: 3,
      minMonthsInBelt: 12,
      requireAllDegrees: true,
    });
  });

  it("quadrimestral: 2 graus, 4 meses entre graus, 12 meses na faixa", () => {
    expect(kidsSuggestionFor("green_black", "four_monthly")).toEqual({
      maxDegrees: 2,
      degreeMinMonths: 4,
      minMonthsInBelt: 12,
      requireAllDegrees: true,
    });
  });

  it("branca e cinza e branca seguem o item 1.4 nos dois sistemas (5 graus, 1 mês, 6 meses)", () => {
    for (const belt of ["white", "grey_white"] as const) {
      expect(usesItem14(belt)).toBe(true);
      expect(kidsSuggestionFor(belt, "quarterly")).toEqual(ITEM_1_4);
      expect(kidsSuggestionFor(belt, "four_monthly")).toEqual(ITEM_1_4);
    }
    expect(ITEM_1_4).toEqual({
      maxDegrees: 5,
      degreeMinMonths: 1,
      minMonthsInBelt: 6,
      requireAllDegrees: true,
    });
    expect(usesItem14("grey")).toBe(false);
  });

  it("texto da sugestão no singular e no plural", () => {
    expect(suggestionText(ITEM_1_4)).toBe("5 graus, 1 mês entre graus, 6 meses na faixa.");
    expect(suggestionText(kidsSuggestionFor("yellow", "quarterly"))).toBe(
      "3 graus, 3 meses entre graus, 12 meses na faixa.",
    );
  });

  it("aplicar a sugestão preenche graus, meses e 'exige todos', sem mexer em aulas nem em 'em uso'", () => {
    const rows = levelsToRows(KIDS).map((r, i) =>
      i === 2 ? { ...r, active: false, beltMinClasses: "40", degreeMinClasses: "10" } : r,
    );
    const filled = applyKidsSuggestion(rows, "quarterly");
    expect(filled[0]).toMatchObject({
      belt: "white",
      maxDegrees: "5",
      degreeMinMonths: "1",
      minMonthsInBelt: "6",
      requireAllDegrees: true,
    });
    expect(filled[1]).toMatchObject({ belt: "grey_white", maxDegrees: "5" });
    expect(filled[2]).toMatchObject({
      belt: "grey",
      active: false,
      maxDegrees: "3",
      degreeMinMonths: "3",
      minMonthsInBelt: "12",
      beltMinClasses: "40",
      degreeMinClasses: "10",
      requireAllDegrees: true,
    });
    const four = applyKidsSuggestion(rows, "four_monthly");
    expect(four[12]).toMatchObject({ belt: "green_black", maxDegrees: "2", degreeMinMonths: "4" });
    // Não muda a lista original (o formulário só troca quando a pessoa clica).
    expect(rows[2]!.maxDegrees).toBe("0");
  });

  it("o padrão do seed (trimestral + item 1.4) é o mesmo que o botão trimestral produz", () => {
    const filled = rowsToPayload(applyKidsSuggestion(levelsToRows(KIDS), "quarterly"));
    expect(filled.every((l) => l.require_all_degrees)).toBe(true);
    expect(filled.filter((l) => l.max_degrees === 5).length).toBe(2);
    expect(filled.filter((l) => l.max_degrees === 3).length).toBe(11);
  });
});

describe("linhas do formulário e JSON de save_belt_system", () => {
  it("levelsToRows ordena por posição e converte números em texto (nulo = vazio)", () => {
    const rows = levelsToRows([
      level(2, "blue", { maxDegrees: 4, minMonthsInBelt: 24, beltMinClasses: 0 }),
      level(1, "white"),
    ]);
    expect(rows.map((r) => r.belt)).toEqual(["white", "blue"]);
    expect(rows[1]).toMatchObject({
      levelId: uuid(2),
      maxDegrees: "4",
      minMonthsInBelt: "24",
      degreeMinMonths: "",
      beltMinClasses: "0",
    });
  });

  it("rowsToPayload manda exatamente as 8 chaves, vazio vira null e a primeira faixa fica em uso", () => {
    const rows = levelsToRows([level(1, "white"), level(2, "blue", { active: false })]).map(
      (r) => ({ ...r, active: false, minMonthsInBelt: " 12 ", beltMinClasses: "" }),
    );
    const payload = rowsToPayload(rows);
    expect(Object.keys(payload[0]!)).toEqual([
      "level_id",
      "active",
      "max_degrees",
      "min_months_in_belt",
      "degree_min_months",
      "belt_min_classes",
      "degree_min_classes",
      "require_all_degrees",
    ]);
    expect(payload[0]).toMatchObject({
      active: true,
      min_months_in_belt: 12,
      belt_min_classes: null,
    });
    expect(payload[1]!.active).toBe(false);
    // O mesmo JSON passa no schema da Server Action.
    expect(beltSystemRulesSchema.safeParse(JSON.parse(serializeLevels(rows))).success).toBe(true);
  });

  it("schema do formulário: limites do banco por campo, graus até o oficial", () => {
    const adults = rulesFormSchema("adults");
    const ok = levelsToRows([level(1, "white", { maxDegrees: 4 }), level(2, "blue")]);
    expect(adults.safeParse({ levels: ok }).success).toBe(true);

    const tooMany = ok.map((r, i) => (i === 1 ? { ...r, maxDegrees: "5" } : r));
    const r1 = adults.safeParse({ levels: tooMany });
    expect(r1.success).toBe(false);
    expect(r1.error?.issues[0]).toMatchObject({
      path: ["levels", 1, "maxDegrees"],
      message: "Use um número inteiro de 0 a 4.",
    });

    for (const bad of ["-1", "1.5", "abc", "241"]) {
      const res = adults.safeParse({
        levels: ok.map((r, i) => (i === 1 ? { ...r, minMonthsInBelt: bad } : r)),
      });
      expect(res.success, bad).toBe(false);
    }
    const classes = adults.safeParse({
      levels: ok.map((r, i) => (i === 1 ? { ...r, beltMinClasses: "2001" } : r)),
    });
    expect(classes.error?.issues[0]?.message).toBe("Use um número inteiro de 0 a 2000.");

    const emptyDegrees = adults.safeParse({
      levels: ok.map((r, i) => (i === 0 ? { ...r, maxDegrees: "" } : r)),
    });
    expect(emptyDegrees.success).toBe(false);

    const firstOff = adults.safeParse({
      levels: ok.map((r, i) => (i === 0 ? { ...r, active: false } : r)),
    });
    expect(firstOff.error?.issues[0]).toMatchObject({
      path: ["levels", 0, "active"],
      message: "A primeira faixa fica sempre em uso.",
    });
  });

  it("faixas depois da preta não têm graus a definir; infantil aceita até 10", () => {
    expect(degreeLimit("adults", "red")).toBe(0);
    expect(degreeLimit("adults", "black")).toBe(6);
    expect(degreeLimit("adults", "brown")).toBe(4);
    expect(degreeLimit("kids", "orange")).toBe(10);
    const res = rulesFormSchema("adults").safeParse({
      levels: levelsToRows([level(8, "red")]).map((r) => ({ ...r, maxDegrees: "1" })),
    });
    expect(res.error?.issues[0]?.message).toBe(
      "Equivale ao 9º e ao 10º graus da preta: não há graus a definir.",
    );
    expect(
      rulesFormSchema("kids").safeParse({
        levels: levelsToRows([level(3, "grey")]).map((r) => ({ ...r, maxDegrees: "10" })),
      }).success,
    ).toBe(true);
  });

  it("da preta em diante só registro; infantil nunca", () => {
    expect(isRegistrationOnly("adults", "brown")).toBe(false);
    expect(isRegistrationOnly("adults", "black")).toBe(true);
    expect(isRegistrationOnly("adults", "red")).toBe(true);
    expect(isRegistrationOnly("kids", "green_black")).toBe(false);
  });
});

describe("textos da regra oficial e dos valores", () => {
  const rule = (track: "kids" | "adults", belt: Parameters<typeof officialRule>[1]) =>
    officialRule(track, belt)!;

  it("idade mínima para receber a faixa", () => {
    expect(officialMinAgeText(rule("kids", "white"))).toBe("Sem idade mínima (até 15 anos)");
    expect(officialMinAgeText(rule("kids", "orange"))).toBe("10 anos (até 15)");
    expect(officialMinAgeText(rule("adults", "white"))).toBe(
      "Qualquer idade (a trilha adulta começa aos 16)",
    );
    expect(officialMinAgeText(rule("adults", "brown"))).toBe("18 anos");
    expect(officialMinAgeText(rule("adults", "black"))).toMatch(/^19 anos/);
  });

  it("tempo mínimo nesta faixa antes da próxima", () => {
    expect(officialMinTimeText(rule("kids", "yellow"))).toBe("Sem tempo mínimo oficial.");
    expect(officialMinTimeText(rule("adults", "blue"))).toContain("24 meses");
    expect(officialMinTimeText(rule("adults", "purple"))).toContain("18 meses");
    expect(officialMinTimeText(rule("adults", "brown"))).toMatch(/^12 meses/);
    expect(officialMinTimeText(rule("adults", "black"))).toContain("só como informação");
    // Toda faixa adulta tem texto próprio.
    for (const r of OFFICIAL_BELT_RULES.filter((x) => x.track === "adults")) {
      expect(officialMinTimeText(r)).not.toBe("");
    }
  });

  it("graus oficiais", () => {
    expect(officialDegreesText(rule("kids", "grey"))).toBe(
      "A academia escolhe o sistema de graus.",
    );
    expect(officialDegreesText(rule("adults", "blue"))).toBe("Até 4.");
    expect(officialDegreesText(rule("adults", "black"))).toBe("Até 6, só registro.");
    // Depois da preta, a faixa já é um grau dela (art. 4.1.2): "Sem graus" era falso.
    expect(officialDegreesText(rule("adults", "red_black"))).toBe("Equivale ao 7º grau da preta.");
    expect(officialDegreesText(rule("adults", "red_white"))).toBe("Equivale ao 8º grau da preta.");
    expect(officialDegreesText(rule("adults", "red"))).toBe(
      "Equivale ao 9º e ao 10º graus da preta.",
    );
    // O texto acompanha a regra oficial: só as faixas com zero grau próprio equivalem a graus da preta.
    for (const r of OFFICIAL_BELT_RULES)
      expect(blackEquivalenceText(r.belt) !== "", r.belt).toBe(r.officialMaxDegrees === 0);
  });

  it("faixa fora de uso: no adulto, pular leva o selo da IBJJF (art. 1.2)", () => {
    expect(inactiveBeltText("adults")).toBe(
      "o aluno pula esta faixa, e a graduação sai com o selo Fora da regra da IBJJF",
    );
    expect(inactiveBeltText("kids")).toBe("o aluno pula esta faixa na próxima graduação");
  });

  it("valores da academia: zero ou vazio é sem critério", () => {
    expect(degreesValueText(0)).toBe("Sem graus");
    expect(degreesValueText(1)).toBe("1 grau");
    expect(degreesValueText(3)).toBe("3 graus");
    expect(monthsValueText(null)).toBe("Sem critério");
    expect(monthsValueText(0)).toBe("Sem critério");
    expect(monthsValueText(1)).toBe("1 mês");
    expect(monthsValueText(12)).toBe("12 meses");
    expect(classesValueText(null)).toBe("Sem critério");
    expect(classesValueText(1)).toBe("1 aula");
    expect(classesValueText(40)).toBe("40 aulas");
  });
});

describe("displayBelt (lista de alunos)", () => {
  it("faixa confirmada vence a declarada, sem rótulo", () => {
    expect(displayBelt({ belt: "purple", degree: 1 }, "blue", 4)).toEqual({
      belt: "purple",
      degree: 1,
      declared: false,
    });
  });

  it("sem faixa confirmada: a declarada, com o rótulo 'declarada'", () => {
    expect(displayBelt(undefined, "blue", 2)).toEqual({ belt: "blue", degree: 2, declared: true });
  });

  it("sem nenhuma faixa: nada a rotular", () => {
    expect(displayBelt(undefined, null, null)).toEqual({
      belt: null,
      degree: null,
      declared: false,
    });
  });
});
