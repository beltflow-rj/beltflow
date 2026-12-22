import { describe, expect, it } from "vitest";

import type { BeltSystem } from "@/lib/data/graduation";
import {
  approverProfileHelp,
  classSummaryItems,
  confirmJustificationReasons,
  confirmSeals,
  confirmSentence,
  currentRank,
  type CurrentRank,
  declaredNoticeText,
  defaultDestinationFor,
  degreeChoices,
  destinationAtDate,
  destinationOptions,
  isKidsOnlyBelt,
  promotionSentence,
  sealPreview,
  signerHelp,
  skipNoticeText,
  skippedBeltSeals,
  stepInfos,
  stepsOnDate,
  suggestedTrack,
  yearAge,
} from "@/lib/graduation/approval";
import type { EligibilityRow } from "@/lib/graduation/domain";
import {
  type BeltColor,
  type BeltTrack,
  OFFICIAL_BELT_RULES,
} from "@/lib/graduation/official-rules";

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

/** As duas trilhas oficiais inteiras (ids "adults-blue", "kids-grey"…), com as faixas de `off` fora de uso. */
function official(off: readonly BeltColor[] = []): BeltSystem[] {
  return (["adults", "kids"] as const).map((track) => ({
    ...SYSTEMS[0]!,
    id: track,
    track,
    levels: OFFICIAL_BELT_RULES.filter((r) => r.track === track).map((r) =>
      level(
        `${track}-${r.belt}`,
        r.belt,
        r.position,
        r.officialMaxDegrees ?? 3,
        !off.includes(r.belt),
      ),
    ),
  }));
}

/** O destino para uma faixa na lista montada pelo app. */
function destination(
  belt: BeltColor,
  current: CurrentRank,
  rows: readonly EligibilityRow[] = [],
  off: readonly BeltColor[] = [],
) {
  return destinationOptions(rows, official(off), current).find((o) => o.belt === belt)!;
}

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

describe("faixa pulada (regra 8): os selos são os que o banco grava", () => {
  const BLUE: CurrentRank = { track: "adults", belt: "blue", degree: 0 };

  it("no adulto, os dois selos; no infantil, só o da academia", () => {
    expect(skippedBeltSeals("adults", [{ active: true }])).toEqual({
      official: true,
      academy: true,
    });
    expect(skippedBeltSeals("kids", [{ active: true }])).toEqual({
      official: false,
      academy: true,
    });
    // Sem faixa no caminho não há pulo.
    expect(skippedBeltSeals("adults", [])).toBeNull();
    expect(skippedBeltSeals("kids", [])).toBeNull();

    expect(sealPreview(destination("brown", BLUE), 0, [])).toEqual({
      kind: "outside",
      skip: true,
      official: true,
      academy: true,
    });
    // Outro grau na faixa atual não é faixa pulada: o banco decide (prévia "unplanned").
    expect(destination("blue", BLUE).skip).toBeNull();
    expect(sealPreview(destination("blue", BLUE), 2, [])).toEqual({ kind: "unplanned" });
  });

  it("faixa desligada no caminho: no adulto fica só o selo da IBJJF; no infantil, nenhum", () => {
    expect(destination("brown", BLUE, [], ["purple"]).skip).toEqual({
      official: true,
      academy: false,
    });
    const grey: CurrentRank = { track: "kids", belt: "grey", degree: 3 };
    expect(destination("yellow_white", grey, [], ["grey_black"]).skip).toBeNull();
    // Uma desligada e uma em uso: a academia também não foi seguida.
    expect(destination("yellow", grey, [], ["grey_black"]).skip).toEqual({
      official: false,
      academy: true,
    });
  });

  it("da preta em diante, a faixa seguinte não é pulo, mesmo sem passo calculado pelo banco", () => {
    const after = (belt: BeltColor, degree = 0): CurrentRank => ({ track: "adults", belt, degree });
    for (const [from, to] of [
      [after("black", 6), "red_black"],
      [after("black", 2), "red_black"],
      [after("red_black"), "red_white"],
      [after("red_white"), "red"],
    ] as const) {
      expect(destination(to, from).skip, `${from.belt} para ${to}`).toBeNull();
      expect(sealPreview(destination(to, from), 0, []), `${from.belt} para ${to}`).toEqual({
        kind: "unplanned",
      });
    }
    // Da preta direto para a vermelha e branca é pulo.
    expect(destination("red_white", after("black", 6)).skip).toEqual({
      official: true,
      academy: true,
    });
  });

  it("pulo no infantil abaixo da idade da faixa leva também o selo da IBJJF (arts. 2.1.1 e 2.2.1)", () => {
    const grey: CurrentRank = { track: "kids", belt: "grey", degree: 0 };
    const yellow = destination("yellow_white", grey);
    expect(sealPreview(yellow, 0, [], { age: 6 })).toEqual({
      kind: "outside",
      skip: true,
      official: true,
      academy: true,
    });
    expect(sealPreview(yellow, 0, [], { age: 7 })).toEqual({
      kind: "outside",
      skip: true,
      official: false,
      academy: true,
    });
  });

  it("a faixa do pulo já com grau também sai do critério da academia", () => {
    const brown = destination("brown", BLUE, [], ["purple"]);
    expect(sealPreview(brown, 0, [])).toMatchObject({ official: true, academy: false });
    expect(sealPreview(brown, 1, [])).toMatchObject({ official: true, academy: true });
  });

  it("o passo calculado que pula a faixa desligada mostra o selo do banco, com o aviso do pulo", () => {
    const rows = [
      row({
        belt: "blue",
        degree: 0,
        stepKind: "belt",
        targetLevelId: "adults-brown",
        targetBelt: "brown",
        targetDegree: 0,
        situation: "near",
        withinOfficial: false,
        withinAcademy: true,
      }),
    ];
    const brown = destination("brown", BLUE, rows, ["purple"]);
    expect(brown.computed).toBe(true);
    expect(sealPreview(brown, 0, stepInfos(rows))).toEqual({
      kind: "outside",
      skip: true,
      official: true,
      academy: false,
    });
  });

  it("o aviso diz um ou dois selos e, no infantil, de onde vem o da IBJJF", () => {
    expect(skipNoticeText("adults", { official: true, academy: true })).toBe(
      "Pular faixa no adulto sai com os selos Fora da regra da IBJJF e Fora do critério da academia. Escreva a justificativa.",
    );
    expect(skipNoticeText("adults", { official: true, academy: false })).toBe(
      "Pular faixa no adulto sai com o selo Fora da regra da IBJJF. Escreva a justificativa.",
    );
    expect(skipNoticeText("kids", { official: false, academy: true })).toBe(
      "Pular faixa no infantil sai com o selo Fora do critério da academia. Escreva a justificativa.",
    );
    expect(skipNoticeText("kids", { official: true, academy: true })).toBe(
      "Pular faixa no infantil, sem a idade mínima da faixa, sai com os selos Fora da regra da IBJJF e Fora do critério da academia. Escreva a justificativa.",
    );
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

describe("exceção oficial marcada: a prévia tira o selo da IBJJF, e quem decide é o banco", () => {
  const PURPLE: CurrentRank = { track: "adults", belt: "purple", degree: 0 };
  /** Roxa há 14 meses: sem a exceção, faltam 4 meses para a marrom (art. 3.1.3 III). */
  const step = (withinAcademy: boolean, targetBelt: BeltColor = "brown") =>
    row({
      belt: "purple",
      degree: 0,
      stepKind: "belt",
      targetLevelId: `adults-${targetBelt}`,
      targetBelt,
      targetDegree: 0,
      situation: "near",
      withinOfficial: false,
      withinAcademy,
    });

  it("só faltava a regra da IBJJF: sem selo e com a justificativa opcional", () => {
    const rows = [step(true)];
    const brown = destination("brown", PURPLE, rows);
    expect(sealPreview(brown, 0, stepInfos(rows))).toEqual({
      kind: "outside",
      skip: false,
      official: true,
      academy: false,
    });
    expect(sealPreview(brown, 0, stepInfos(rows), { declared: true })).toEqual({
      kind: "declared",
    });
  });

  it("também fora do critério da academia: fica só o selo dela", () => {
    const rows = [step(false)];
    const brown = destination("brown", PURPLE, rows);
    expect(sealPreview(brown, 0, stepInfos(rows), { declared: true })).toEqual({
      kind: "outside",
      skip: false,
      declared: true,
      official: false,
      academy: true,
    });
  });

  it("dentro da regra, ou só fora da academia: marcar não muda nada", () => {
    const within = [row({ ...step(true), withinOfficial: true })];
    expect(
      sealPreview(destination("brown", PURPLE, within), 0, stepInfos(within), { declared: true }),
    ).toEqual({ kind: "within" });
    const academyOnly = [row({ ...step(false), withinOfficial: true })];
    expect(
      sealPreview(destination("brown", PURPLE, academyOnly), 0, stepInfos(academyOnly), {
        declared: true,
      }),
    ).toEqual({ kind: "outside", skip: false, official: false, academy: true });
  });

  it("a exceção reduz o tempo, não a ordem: no pulo de faixa o selo da IBJJF fica", () => {
    // Pulo que o banco não calculou, e o calculado por cima da faixa desligada.
    expect(sealPreview(destination("black", PURPLE), 0, [], { declared: true })).toMatchObject({
      kind: "outside",
      skip: true,
      official: true,
    });
    const rows = [step(true, "black")];
    expect(
      sealPreview(destination("black", PURPLE, rows, ["brown"]), 0, stepInfos(rows), {
        declared: true,
      }),
    ).toMatchObject({ kind: "outside", skip: true, official: true });
  });

  it("o aviso diz que a conferência é no envio e o que acontece se não bastar", () => {
    expect(declaredNoticeText(false)).toBe(
      "Os critérios acima não contam a exceção marcada: ela é conferida ao enviar. Se cobrir o que falta, o passo sai sem o selo Fora da regra da IBJJF. Se não cobrir, a justificativa passa a ser obrigatória.",
    );
    expect(declaredNoticeText(true)).toBe(
      "Os critérios acima não contam a exceção marcada: ela é conferida ao enviar. Se cobrir o que falta, o selo Fora da regra da IBJJF não sai.",
    );
  });
});

describe("data que não é hoje: os destinos são os da data (arts. 2.2.1 e 2.2.3)", () => {
  // Caso E16 do plano da Sprint 04: hoje é 05/01/2027 e o aluno nasceu em 04/04/2011. Em 2027 ele faz
  // 16 e só tem a passagem; na cerimônia de 20/12/2026 tinha 15 no ano, e o passo ainda é infantil.
  const BIRTH = "2011-04-04";
  const ORANGE_BLACK: CurrentRank = { track: "kids", belt: "orange_black", degree: 3 };
  const kid = (partial: Partial<EligibilityRow>) =>
    row({ track: "kids", belt: "orange_black", degree: 3, birthDate: BIRTH, ...partial });
  const today = stepsOnDate(
    [
      kid({
        stepKind: "adult_transition",
        targetLevelId: "adults-blue",
        targetBelt: "blue",
        targetDegree: 0,
        situation: "ready",
        yearAge: 16,
      }),
    ],
    official(),
    ORANGE_BLACK,
  );
  const ceremony = stepsOnDate(
    [
      kid({
        stepKind: "belt",
        targetLevelId: "kids-green_white",
        targetBelt: "green_white",
        targetDegree: 0,
        situation: "ready",
        yearAge: 15,
      }),
    ],
    official(),
    ORANGE_BLACK,
  );

  it("E16: em 2027 só a azul; em 20/12/2026, a verde e branca, dentro da regra", () => {
    expect(yearAge(BIRTH, "2027-01-05")).toBe(16);
    expect(yearAge(BIRTH, "2026-12-20")).toBe(15);
    expect(today.options.map((o) => o.belt)).toEqual(["blue"]);
    expect(ceremony.options.map((o) => o.belt)).toEqual(["green_white", "green", "green_black"]);

    const found = destinationAtDate(today.options[0]!, 0, ceremony);
    expect(found).toMatchObject({ option: { belt: "green_white" }, degree: 0, same: false });
    expect(sealPreview(found!.option, 0, ceremony.steps, { age: 15 })).toEqual({ kind: "within" });
  });

  it("de volta a hoje, a passagem volta a ser o único destino", () => {
    expect(destinationAtDate(ceremony.options[0]!, 0, today)).toMatchObject({
      option: { belt: "blue", stepKind: "adult_transition" },
      same: false,
    });
  });

  it("casa por faixa e tipo de passo, não pela chave, que é a posição na lista", () => {
    const degree = row({
      degree: 0,
      targetLevelId: "adults-blue",
      targetBelt: "blue",
      targetDegree: 1,
    });
    const belt = row({
      degree: 0,
      stepKind: "belt",
      targetLevelId: "adults-purple",
      targetBelt: "purple",
      targetDegree: 0,
    });
    const BLUE: CurrentRank = { track: "adults", belt: "blue", degree: 0 };
    const now = stepsOnDate([degree, belt], official(), BLUE);
    const then = stepsOnDate([belt], official(), BLUE);
    const purple = now.options.find((o) => o.belt === "purple")!;
    expect([purple.key, then.options[0]!.key]).toEqual(["s1", "s0"]);
    expect(destinationAtDate(purple, 2, then)).toMatchObject({
      option: { key: "s0", belt: "purple" },
      degree: 2,
      same: true,
    });
    // O grau que não cabe no destino volta ao sugerido.
    expect(destinationAtDate(purple, 9, then)).toMatchObject({ degree: 0, same: true });
  });

  it("sem destino escolhido vale o inicial da data; sem destino na data, nada", () => {
    expect(destinationAtDate(null, 0, ceremony)).toMatchObject({
      option: { belt: "green_white" },
      same: false,
    });
    expect(
      destinationAtDate(ceremony.options[0]!, 0, stepsOnDate([], [], ORANGE_BLACK)),
    ).toBeNull();
  });

  it("a faixa atual vem das linhas; sem passo calculado, de student_belts", () => {
    expect(currentRank([kid({})])).toEqual(ORANGE_BLACK);
    expect(currentRank([])).toBeNull();
    expect(currentRank([kid({ track: null, belt: null, degree: null })])).toBeNull();
  });
});

describe("quem aprova: o texto certo para o dono e para o professor", () => {
  it("sem a ficha que a aprovação pede, o dono lê o passo que falta, e não 'peça ao dono'", () => {
    expect(approverProfileHelp("owner")).toBe(
      "Em Professores, abra a sua ficha (ou cadastre uma), preencha a faixa e escolha o seu nome em Acesso ao painel.",
    );
    expect(approverProfileHelp("instructor")).toBe(
      "Peça ao dono para revisar a sua ficha em Professores.",
    );
  });

  it("nome errado na assinatura se corrige antes de gravar", () => {
    expect(signerHelp("owner")).toBe(
      "Se estiver errado, corrija antes a sua ficha em Professores.",
    );
    expect(signerHelp("instructor")).toBe(
      "Se estiver errado, peça antes ao dono para corrigir a sua ficha em Professores.",
    );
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
