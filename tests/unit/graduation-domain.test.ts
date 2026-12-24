import { describe, expect, it } from "vitest";

import {
  applicableExceptions,
  approverWarnings,
  criterionText,
  declarableDegrees,
  type EligibilityRow,
  exceptionLabel,
  groupByStudent,
  hasPartialData,
  listCounts,
  noStepText,
  OFFICIAL_EXCEPTION_LABELS,
  reductionText,
  representedDegrees,
  SITUATION_LABELS,
  stepLabel,
  studentList,
  stepWarnings,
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
      row({ studentId: "d", situation: "no_step", stepKind: null }),
    ]);
    expect(cards.map((c) => c.studentId)).toEqual(["a", "b", "c", "d"]);
    expect(cards[0]?.steps).toHaveLength(2);
    expect(listCounts(cards)).toEqual({
      adult_transition: 0,
      ready: 1,
      near: 1,
      no_criterion: 0,
      to_confirm: 1,
      no_step: 1,
    });
  });
  it("sem passo à frente tem lista própria; no infantil, diz em que ano abre a passagem", () => {
    expect(studentList([row({ stepKind: null, situation: "no_step" })])).toBe("no_step");
    expect(noStepText("kids", "2011-04-04")).toBe(
      "Não há mais passo na trilha infantil. A passagem para o adulto abre em 2027, o ano em que o aluno faz 16.",
    );
    expect(noStepText("adults", "1990-04-04")).toBe(
      "Não há passo à frente para registrar nesta trilha.",
    );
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
    ).toBe("Tempo nesta faixa: 18 meses, mínimo 24 (IBJJF)");
    expect(
      criterionText({
        key: "time_in_belt",
        source: "ibjjf",
        required: 12,
        achieved: 14,
        met: true,
        partial: false,
      }),
    ).toBe("Tempo nesta faixa: 14 meses, mínimo 12 (IBJJF)");
  });
  it("singular de mês", () => {
    expect(
      criterionText({
        key: "time_since_degree",
        source: "academy",
        required: 1,
        achieved: 1,
        met: true,
        partial: false,
      }),
    ).toBe("Tempo desde o último grau: 1 mês, mínimo 1 (academia)");
    expect(
      criterionText({
        key: "time_since_degree",
        source: "academy",
        required: 1,
        achieved: 6,
        met: true,
        partial: false,
      }),
    ).toBe("Tempo desde o último grau: 6 meses, mínimo 1 (academia)");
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
    ).toBe("Aulas nesta faixa: 31, mínimo 40 (academia)");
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
    // Mínimo 0 (a branca infantil): só o limite de cima.
    expect(
      criterionText({
        key: "age",
        source: "ibjjf",
        required: 0,
        achieved: 12,
        met: true,
        partial: false,
        maximum: 15,
      }),
    ).toBe("Idade no ano: 12, até 15 (IBJJF)");
    expect(
      criterionText({
        key: "age",
        source: "ibjjf",
        required: 7,
        achieved: 8,
        met: true,
        partial: false,
        maximum: 15,
      }),
    ).toBe("Idade no ano: 8, mínimo 7, até 15 (IBJJF)");
  });
  it("todos os graus", () => {
    expect(
      criterionText({
        key: "all_degrees",
        source: "academy",
        required: 3,
        achieved: 3,
        met: true,
        partial: false,
      }),
    ).toBe("Graus nesta faixa: 3 de 3 (academia)");
  });
  it("redução oficial pelo histórico do BeltFlow", () => {
    expect(reductionText({ item: "art_3_1_3_III_b", source: "history" })).toBe(
      "Redução oficial aplicada: art. 3.1.3 III b (azul juvenil), conforme o histórico do BeltFlow.",
    );
  });
});

describe("stepLabel", () => {
  it("grau, faixa e passagem", () => {
    expect(stepLabel({ stepKind: "degree", targetBelt: "purple", targetDegree: 1 })).toBe(
      "1º grau na roxa",
    );
    expect(stepLabel({ stepKind: "degree", targetBelt: null, targetDegree: 3 })).toBe("3º grau");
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
  it("o nome da caixa: na roxa, a infantil anterior só conta para quem foi laranja (art. 3.1.3 III c)", () => {
    expect(exceptionLabel("prior_kids_grey_yellow_orange", "blue")).toBe(
      "Foi faixa cinza, amarela ou laranja no infantil (antes do app)",
    );
    expect(exceptionLabel("prior_kids_grey_yellow_orange", "purple")).toBe(
      "Foi faixa laranja no infantil (antes do app)",
    );
    // As outras têm o mesmo nome na azul, na roxa e na marrom.
    for (const belt of ["blue", "purple", "brown"] as const) {
      for (const exception of applicableExceptions("adults", belt, "belt")) {
        if (exception === "prior_kids_grey_yellow_orange") continue;
        expect(exceptionLabel(exception, belt)).toBe(OFFICIAL_EXCEPTION_LABELS[exception]);
      }
    }
  });
});

describe("faixas depois da preta: já são graus dela (art. 4.1.2)", () => {
  it("vermelha e preta é o 7º; vermelha e branca, o 8º; vermelha, o 9º e o 10º", () => {
    expect(representedDegrees("red_black")).toEqual([7]);
    expect(representedDegrees("red_white")).toEqual([8]);
    expect(representedDegrees("red")).toEqual([9, 10]);
    for (const belt of ["white", "blue", "black", "green_black", null, undefined] as const)
      expect(representedDegrees(belt)).toEqual([]);
  });

  it("a ficha oferece os graus da faixa ou, depois da preta, só os que ela representa", () => {
    expect(declarableDegrees("blue")).toEqual([1, 2, 3, 4]);
    expect(declarableDegrees("black")).toEqual([1, 2, 3, 4, 5, 6]);
    expect(declarableDegrees("red_black")).toEqual([7]);
    expect(declarableDegrees("red_white")).toEqual([8]);
    expect(declarableDegrees("red")).toEqual([9, 10]);
    expect(declarableDegrees(null)).toEqual([]);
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

describe("situação numa fonte só e avisos sem repetição", () => {
  it("rótulos da situação", () => {
    expect(SITUATION_LABELS.ready).toBe("Pronto para avaliação");
    expect(SITUATION_LABELS.no_criterion).toBe("Sem critério definido");
  });

  it("dados parciais: o aviso longo sai quando a linha de aulas já diz isso", () => {
    const partial = {
      key: "classes_in_belt" as const,
      source: "academy" as const,
      required: 40,
      achieved: 9,
      met: null,
      partial: true,
    };
    const withLine = row({ criteria: [partial], warnings: ["partial_data", "on_leave"] });
    expect(stepWarnings(withLine)).toEqual(["on_leave"]);
    expect(hasPartialData(withLine)).toBe(true);
    // Sem a linha de aulas parcial, o aviso fica (e a nota da página também aparece).
    const withoutLine = row({ warnings: ["partial_data"] });
    expect(stepWarnings(withoutLine)).toEqual(["partial_data"]);
    expect(hasPartialData(withoutLine)).toBe(true);
    expect(hasPartialData(row({}))).toBe(false);
  });

  it("redução genérica só quando o banco não detalhou o artigo", () => {
    expect(stepWarnings(row({ warnings: ["official_reduction"] }))).toEqual(["official_reduction"]);
    expect(
      stepWarnings(
        row({
          warnings: ["official_reduction"],
          reductions: [{ item: "art_3_1_3_II_b", source: "history" }],
        }),
      ),
    ).toEqual([]);
  });
});
