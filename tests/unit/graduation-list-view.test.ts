import { describe, expect, it } from "vitest";

import { type EligibilityRow, groupByStudent, type StudentCard } from "@/lib/graduation/domain";
import {
  approverAction,
  cardsInList,
  cardTrack,
  emptyListText,
  filterCards,
  homeGraduationLines,
  isEvaluable,
  parseTrackParam,
  studentsCount,
} from "@/lib/graduation/list-view";

// Tela Graduação e card do início: só filtram e escrevem o que o banco calculou.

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

const toConfirm = (partial: Partial<EligibilityRow>) =>
  row({
    track: null,
    belt: null,
    degree: null,
    stepKind: null,
    targetLevelId: null,
    targetBelt: null,
    targetDegree: null,
    situation: "to_confirm",
    ...partial,
  });

const card = (rows: EligibilityRow[]): StudentCard => {
  const [c] = groupByStudent(rows);
  if (!c) throw new Error("sem cartão");
  return c;
};

describe("parseTrackParam", () => {
  it("aceita só infantil e adulto", () => {
    expect(parseTrackParam("infantil")).toBe("kids");
    expect(parseTrackParam("adulto")).toBe("adults");
    expect(parseTrackParam(undefined)).toBeNull();
    expect(parseTrackParam("kids")).toBeNull();
    expect(parseTrackParam("toString")).toBeNull();
    expect(parseTrackParam("__proto__")).toBeNull();
  });
});

describe("cardTrack", () => {
  it("faixa confirmada: a trilha do banco", () => {
    expect(cardTrack(card([row({ track: "kids", belt: "grey" })]))).toBe("kids");
    expect(cardTrack(card([row({ track: "adults" })]))).toBe("adults");
  });
  it("a confirmar: a trilha da faixa declarada", () => {
    expect(cardTrack(card([toConfirm({ declaredBelt: "yellow", yearAge: 9 })]))).toBe("kids");
    expect(cardTrack(card([toConfirm({ declaredBelt: "blue", yearAge: 15 })]))).toBe("adults");
  });
  it("a confirmar na branca ou sem faixa: a idade no ano (até 15, infantil)", () => {
    expect(cardTrack(card([toConfirm({ declaredBelt: "white", yearAge: 15 })]))).toBe("kids");
    expect(cardTrack(card([toConfirm({ declaredBelt: "white", yearAge: 16 })]))).toBe("adults");
    expect(cardTrack(card([toConfirm({ declaredBelt: null, yearAge: 8 })]))).toBe("kids");
  });
  it("cartão sem linhas não tem trilha", () => {
    expect(cardTrack({ steps: [] })).toBeNull();
  });
});

describe("filterCards", () => {
  const cards = groupByStudent([
    row({ studentId: "a", fullName: "João Ávila", situation: "ready" }),
    row({
      studentId: "b",
      fullName: "Maria Souza",
      track: "kids",
      belt: "grey",
      situation: "near",
    }),
    row({ studentId: "c", fullName: "Pedro Lima", situation: "not_yet" }),
    toConfirm({ studentId: "d", fullName: "Ana Joana", declaredBelt: "green", yearAge: 12 }),
  ]);
  const ids = (cs: StudentCard[]) => cs.map((c) => c.studentId);

  it("sem filtro: só quem está em alguma lista (o 'ainda não' fica fora)", () => {
    expect(ids(filterCards(cards, { track: null, q: "" }))).toEqual(["a", "b", "d"]);
  });
  it("filtra pela trilha", () => {
    expect(ids(filterCards(cards, { track: "kids", q: "" }))).toEqual(["b", "d"]);
    expect(ids(filterCards(cards, { track: "adults", q: "" }))).toEqual(["a"]);
  });
  it("busca pelo nome sem acento nem maiúscula, junto com a trilha", () => {
    expect(ids(filterCards(cards, { track: null, q: "  JOAO " }))).toEqual(["a"]);
    expect(ids(filterCards(cards, { track: null, q: "jo" }))).toEqual(["a", "d"]);
    expect(ids(filterCards(cards, { track: "kids", q: "jo" }))).toEqual(["d"]);
    expect(ids(filterCards(cards, { track: null, q: "xyz" }))).toEqual([]);
  });
  it("cardsInList separa por lista, na ordem do banco", () => {
    expect(ids(cardsInList(cards, "ready"))).toEqual(["a"]);
    expect(ids(cardsInList(cards, "to_confirm"))).toEqual(["d"]);
    expect(ids(cardsInList(cards, "adult_transition"))).toEqual([]);
  });
});

describe("isEvaluable e approverAction", () => {
  it("avalia pronto, próximo, sem critério e a passagem; não 'ainda não' nem só registro", () => {
    expect(isEvaluable(row({ situation: "ready" }))).toBe(true);
    expect(isEvaluable(row({ situation: "near" }))).toBe(true);
    expect(isEvaluable(row({ situation: "no_criterion" }))).toBe(true);
    expect(isEvaluable(row({ stepKind: "adult_transition", situation: "ready" }))).toBe(true);
    expect(isEvaluable(row({ situation: "not_yet" }))).toBe(false);
    expect(
      isEvaluable(row({ stepKind: "registration_only", situation: "registration_only" })),
    ).toBe(false);
  });
  it("faixa a confirmar pede confirmação; sem passo avaliável, nenhuma ação", () => {
    expect(approverAction(card([toConfirm({})]))).toBe("confirm");
    expect(approverAction(card([row({ situation: "not_yet" }), row({ situation: "near" })]))).toBe(
      "evaluate",
    );
    expect(approverAction(card([row({ situation: "not_yet" })]))).toBeNull();
  });
});

describe("textos", () => {
  it("lista vazia: frase curta; com filtro, diz que é por causa dele", () => {
    expect(emptyListText("ready", false)).toBe("Nenhum aluno pronto para avaliação agora.");
    expect(emptyListText("ready", true)).toBe("Nenhum aluno desta lista com esses filtros.");
  });
  it("contagem de alunos no singular e no plural", () => {
    expect(studentsCount(0)).toBe("0 alunos");
    expect(studentsCount(1)).toBe("1 aluno");
    expect(studentsCount(12)).toBe("12 alunos");
  });
  it("card do início: passagem só acima de zero; critérios com link", () => {
    expect(
      homeGraduationLines({
        adult_transition: 0,
        ready: 12,
        near: 4,
        no_criterion: 40,
        to_confirm: 5,
      }),
    ).toEqual([
      { key: "ready", text: "12 alunos prontos para avaliação." },
      { key: "no_criterion", text: "40 sem critério definido.", rules: true },
      { key: "to_confirm", text: "5 com faixa a confirmar." },
    ]);
    const lines = homeGraduationLines({
      adult_transition: 3,
      ready: 1,
      near: 0,
      no_criterion: 0,
      to_confirm: 0,
    });
    expect(lines.map((l) => l.text)).toEqual([
      "1 aluno pronto para avaliação.",
      "3 na passagem para o adulto.",
      "0 sem critério definido.",
      "0 com faixa a confirmar.",
    ]);
    expect(
      homeGraduationLines({
        adult_transition: 0,
        ready: 0,
        near: 0,
        no_criterion: 0,
        to_confirm: 0,
      })[0]?.text,
    ).toBe("Nenhum aluno pronto para avaliação agora.");
  });
});
