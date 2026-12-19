import { describe, expect, it } from "vitest";

import {
  applicableExceptions,
  approverWarnings,
  criterionText,
  type EligibilityRow,
  groupByStudent,
  listCounts,
  reductionText,
  stepLabel,
  studentList,
} from "@/lib/graduation/domain";

// Graduação: o TypeScript só traduz, agrupa e escreve o que o banco calculou.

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
    degree: 0,
    beltSince: "2024-01-01",
    lastGraduatedOn: "2024-01-01",
    stepKind: "belt",
    targetLevelId: "l",
    targetBelt: "purple",
    targetDegree: 0,
    situation: "not_yet",
    withinOfficial: true,
    withinAcademy: true,
    criteria: [],
    reductions: [],
    warnings: [],
    yearAge: 30,
    ...partial,
  };
}

describe("studentList: a lista pelo melhor estado entre os passos", () => {
  it("passagem para o adulto vem antes de tudo", () => {
    expect(
      studentList([
        row({ situation: "ready" }),
        row({ stepKind: "adult_transition", situation: "ready" }),
      ]),
    ).toBe("adult_transition");
  });
  it("pronto antes de próximo antes de sem critério", () => {
    expect(studentList([row({ situation: "no_criterion" }), row({ situation: "ready" })])).toBe(
      "ready",
    );
    expect(studentList([row({ situation: "no_criterion" }), row({ situation: "near" })])).toBe(
      "near",
    );
    expect(studentList([row({ situation: "no_criterion" })])).toBe("no_criterion");
  });
  it("faixa a confirmar tem lista própria", () => {
    expect(studentList([row({ situation: "to_confirm", stepKind: null })])).toBe("to_confirm");
  });
  it("ainda não, só registro e fora das listas não entram em lista", () => {
    expect(studentList([row({ situation: "not_yet" })])).toBeNull();
    expect(studentList([row({ situation: "registration_only" })])).toBeNull();
    expect(studentList([row({ situation: "not_graduable" })])).toBeNull();
  });
});

describe("groupByStudent e listCounts: contagens são de alunos, não de passos", () => {
  it("dois passos prontos do mesmo aluno contam um", () => {
    const cards = groupByStudent([
      row({ studentId: "a", stepKind: "degree", situation: "ready" }),
      row({ studentId: "a", stepKind: "belt", situation: "ready" }),
      row({ studentId: "b", situation: "near" }),
      row({ studentId: "c", situation: "to_confirm", stepKind: null }),
    ]);
    expect(cards.map((c) => c.studentId)).toEqual(["a", "b", "c"]);
    expect(cards[0]?.steps).toHaveLength(2);
    expect(listCounts(cards)).toEqual({
      adult_transition: 0,
      ready: 1,
      near: 1,
      no_criterion: 0,
      to_confirm: 1,
    });
  });
});

describe("textos dos critérios, com a origem", () => {
  it("tempo na faixa da IBJJF", () => {
    expect(
      criterionText({
        key: "time_in_belt",
        source: "ibjjf",
        required: 24,
        achieved: 18,
        met: false,
        partial: false,
      }),
    ).toBe("Tempo nesta faixa: 18 de 24 meses (IBJJF)");
  });
  it("singular de mês", () => {
    expect(
      criterionText({
        key: "time_since_degree",
        source: "academy",
        required: 1,
        achieved: 0,
        met: false,
        partial: false,
      }),
    ).toBe("Tempo desde o último grau: 0 de 1 mês (academia)");
  });
  it("aulas com dados parciais e sem critério", () => {
    expect(
      criterionText({
        key: "classes_in_belt",
        source: "academy",
        required: 40,
        achieved: 9,
        met: null,
        partial: true,
      }),
    ).toBe("Aulas nesta faixa: 9, dados parciais");
    expect(
      criterionText({
        key: "classes_since_degree",
        source: "academy",
        required: null,
        achieved: 4,
        met: null,
        partial: false,
      }),
    ).toBe("Aulas desde o último grau: 4, sem critério");
    expect(
      criterionText({
        key: "classes_in_belt",
        source: "academy",
        required: 40,
        achieved: 31,
        met: false,
        partial: false,
      }),
    ).toBe("Aulas nesta faixa: 31 de 40 (academia)");
  });
  it("idade do ano", () => {
    expect(
      criterionText({
        key: "age",
        source: "ibjjf",
        required: 16,
        achieved: 17,
        met: true,
        partial: false,
      }),
    ).toBe("Idade no ano: 17, mínimo 16 (IBJJF)");
  });
  it("redução oficial pelo histórico do BeltFlow", () => {
    expect(reductionText({ item: "art_3_1_3_III_b", source: "history" })).toBe(
      "Redução oficial aplicada: art. 3.1.3 III b (azul juvenil), conforme o histórico do BeltFlow.",
    );
  });
});

describe("stepLabel", () => {
  it("grau, faixa e passagem", () => {
    expect(stepLabel({ stepKind: "degree", targetBelt: "blue", targetDegree: 3 })).toBe("3º grau");
    expect(stepLabel({ stepKind: "belt", targetBelt: "purple", targetDegree: 0 })).toBe(
      "Faixa roxa",
    );
    expect(stepLabel({ stepKind: "adult_transition", targetBelt: "blue", targetDegree: 0 })).toBe(
      "Passagem para o adulto: faixa azul",
    );
  });
});

describe("exceções oficiais que valem para o passo (espelho de approve_graduation)", () => {
  it("só passo de faixa no adulto", () => {
    expect(applicableExceptions("kids", "orange", "belt")).toEqual([]);
    expect(applicableExceptions("adults", "blue", "degree")).toEqual([]);
    expect(applicableExceptions("adults", "white", "belt")).toEqual([]);
  });
  it("azul, roxa e marrom", () => {
    expect(applicableExceptions("adults", "blue", "belt")).toEqual([
      "world_champion",
      "prior_kids_grey_yellow_orange",
      "prior_kids_green",
      "juvenile_blue",
    ]);
    expect(applicableExceptions("adults", "purple", "belt")).toContain("juvenile_purple");
    expect(applicableExceptions("adults", "brown", "belt")).toEqual(["world_champion"]);
  });
});

describe("avisos do aprovador (regra 15): não bloqueiam", () => {
  it("abaixo da preta", () => {
    expect(approverWarnings({ belt: "brown", degree: 4 }, "blue")).toEqual([
      "approver_below_black",
    ]);
  });
  it("promoção à preta com menos de 2 graus", () => {
    expect(approverWarnings({ belt: "black", degree: 1 }, "black")).toEqual([
      "black_needs_two_degrees",
    ]);
    expect(approverWarnings({ belt: "black", degree: 2 }, "black")).toEqual([]);
    expect(approverWarnings({ belt: "black", degree: 1 }, "brown")).toEqual([]);
  });
  it("coral conta como 7º, 8º e 9º graus", () => {
    expect(approverWarnings({ belt: "red_black", degree: null }, "black")).toEqual([]);
  });
});
