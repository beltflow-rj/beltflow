import { describe, expect, it } from "vitest";

import { eventText } from "@/components/actions/history";
import {
  absencesText,
  absentAllText,
  fewerLessonsText,
  rateText,
  weekRanges,
} from "@/components/days/week-view";
import { noClassTrialText } from "@/components/leads/view";
import { noClassSchema, plannedAbsenceSchema } from "@/features/days/schemas";
import {
  awayUntilOf,
  backOnOf,
  type GridHour,
  isOffSlot,
  nextClassDay,
  noClassAnnouncement,
  type NoClassPeriod,
  offDayLines,
  plannedAbsenceText,
  portalOffText,
  previewNoClass,
  previewText,
  rangeText,
  trialText,
} from "@/lib/days/domain";
import type { AlertHistoryEntry } from "@/lib/actions/domain";
import { isBrazilMobile } from "@/lib/students/domain";

// Sprint 19b — as contas e os textos dos dias da academia. O recesso é o do ensaio: de quinta, 24/12/2026, a sexta,
// 01/01/2027, com 13 aulas na grade.

const KIDS = "aaaaaaaa-0000-4000-8000-000000000001";
const ADULTS = "aaaaaaaa-0000-4000-8000-000000000002";
const period = (over: Partial<NoClassPeriod> = {}): NoClassPeriod => ({
  id: "p1",
  startsOn: "2026-12-24",
  endsOn: "2027-01-01",
  classIds: null,
  reason: null,
  ...over,
});
const hours = (classId: string, weekdays: number[], since = "2026-06-01"): GridHour[] =>
  weekdays.map((weekday) => ({ classId, weekday, since }));
const RECESS = { from: "2026-12-24", to: "2027-01-01", classIds: null };

describe("a turma está sem aula no dia", () => {
  const slot = (over: object = {}) => ({
    classId: KIDS,
    date: "2026-12-24",
    session: null,
    ...over,
  });
  const held = (status: string, over: object = {}) => [
    { classId: KIDS, sessionDate: "2026-12-24", status, ...over },
  ];

  it("os dois dias das pontas contam, e os vizinhos não", () => {
    const off = (date: string) => isOffSlot(slot({ date }), [period()], []);
    expect(["2026-12-23", "2026-12-24", "2027-01-01", "2027-01-02"].map(off)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("com turmas escolhidas, só elas", () => {
    const only = [period({ classIds: [ADULTS] })];
    expect(isOffSlot(slot(), only, [])).toBe(false);
    expect(isOffSlot(slot({ classId: ADULTS }), only, [])).toBe(true);
  });

  it("a chamada que já existe vale mais, aberta ou fechada; a cancelada, não", () => {
    expect(isOffSlot(slot({ session: {} }), [period()], [])).toBe(false);
    // A outra aula da mesma turma, no mesmo dia: o dia conta para ela.
    expect(isOffSlot(slot(), [period()], held("open"))).toBe(false);
    expect(isOffSlot(slot(), [period()], held("closed"))).toBe(false);
    expect(isOffSlot(slot(), [period()], held("cancelled"))).toBe(true);
    expect(isOffSlot(slot(), [period()], held("open", { classId: ADULTS }))).toBe(true);
    expect(isOffSlot(slot(), [period()], held("open", { sessionDate: "2026-12-25" }))).toBe(true);
  });
});

describe("a prévia do registro", () => {
  // Uma turma de segunda a sexta (7 aulas no recesso) e outra em terça, quinta e sábado (4).
  const grid = [...hours(ADULTS, [1, 2, 3, 4, 5]), ...hours(KIDS, [2, 4, 6])];

  it("conta as aulas do recesso, e só as das turmas escolhidas", () => {
    expect(previewNoClass(RECESS, grid, [], [])).toEqual({ lessons: 11, held: 0 });
    expect(previewNoClass({ ...RECESS, classIds: [KIDS] }, grid, [], [])).toEqual({
      lessons: 4,
      held: 0,
    });
  });

  it("não conta a que outro registro já tirou, a do dia com chamada nem a de antes de a grade existir", () => {
    const others = [period({ startsOn: "2026-12-24", endsOn: "2026-12-28" })];
    expect(previewNoClass(RECESS, grid, [], others)?.lessons).toBe(6);
    const held = [{ classId: KIDS, date: "2026-12-29" }];
    expect(previewNoClass(RECESS, grid, held, [])).toEqual({ lessons: 10, held: 1 });
    expect(previewNoClass(RECESS, hours(KIDS, [2, 4, 6], "2026-12-30"), [], [])?.lessons).toBe(1);
  });

  it("datas que não fazem um registro: nenhuma conta", () => {
    for (const [from, to] of [
      ["", ""],
      ["2026-12-24", "2026-12-23"],
      ["2026-12-24", "2027-02-22"],
    ] as const)
      expect(previewNoClass({ from, to, classIds: null }, grid, [], [])).toBeNull();
    // 60 dias ainda cabem.
    expect(
      previewNoClass({ from: "2026-12-24", to: "2027-02-21", classIds: null }, grid, [], []),
    ).not.toBeNull();
  });

  it("o texto diz o que sai e o que fica", () => {
    expect(previewText({ lessons: 13, held: 0 })).toEqual({
      lessons: "Saem 13 aulas da grade.",
      held: null,
    });
    expect(previewText({ lessons: 1, held: 1 })).toEqual({
      lessons: "Sai 1 aula da grade.",
      held: "1 aula desses dias já tem chamada: ela continua valendo, com as presenças.",
    });
    expect(previewText({ lessons: 0, held: 2 })).toEqual({
      lessons: "Nenhuma aula da grade sai nesses dias.",
      held: "2 aulas desses dias já têm chamada: elas continuam valendo, com as presenças.",
    });
  });
});

describe("os textos", () => {
  it("a equipe lê o motivo; com turmas, os nomes das que sairiam", () => {
    const off = [
      { classId: KIDS, className: "Kids", date: "2026-12-24" },
      { classId: KIDS, className: "Kids", date: "2026-12-24" },
      { classId: ADULTS, className: "Adulto", date: "2026-12-24" },
    ];
    expect(offDayLines(off, [period({ reason: "Recesso." })])).toEqual([
      "Sem aula de 24/12 a 01/01, para toda a academia. Motivo: Recesso.",
    ]);
    expect(
      offDayLines(off, [
        period({ endsOn: "2026-12-24", classIds: [KIDS] }),
        period({ id: "p2", classIds: [ADULTS] }),
      ]),
    ).toEqual(["Sem aula em 24/12: Kids.", "Sem aula de 24/12 a 01/01: Adulto."]);
  });

  it("o portal: por vir, já começou e o último dia", () => {
    const off = { from: "2026-12-24", until: "2027-01-01" };
    expect(portalOffText(off, "2026-12-23")).toBe("Sem aula de 24/12 a 01/01.");
    expect(portalOffText(off, "2026-12-24")).toBe("Sem aula até 01/01.");
    expect(portalOffText(off, "2027-01-01")).toBe("Sem aula hoje.");
  });

  it("o recado traz os dias e a volta, que pula outra parada, e nunca o motivo", () => {
    const recess = period({ reason: "Reforma no tatame" });
    const grid = hours(KIDS, [1, 3]);
    const next = period({ id: "p2", startsOn: "2027-01-04", endsOn: "2027-01-04" });
    expect(nextClassDay(recess, grid, [recess])).toBe("2027-01-04");
    const back = nextClassDay(recess, grid, [recess, next]);
    expect(back).toBe("2027-01-06");
    const { title, body } = noClassAnnouncement(recess, back);
    expect(title).toBe("Sem aula de 24/12 a 01/01");
    expect(body).toBe(
      "Não haverá aula de quinta-feira, 24/12, a sexta-feira, 01/01.\nAs aulas voltam na quarta-feira, 06/01.",
    );
    expect(title + body).not.toContain("tatame");
    const saturday = { startsOn: "2026-12-26", endsOn: "2026-12-26" };
    expect(noClassAnnouncement(saturday, null)).toEqual({
      title: "Sem aula em 26/12",
      body: "Não haverá aula no sábado, 26/12.",
    });
  });

  it("a ausência guarda o último dia fora, e a tela fala do dia da volta", () => {
    expect(awayUntilOf("2027-01-06")).toBe("2027-01-05");
    expect(backOnOf("2027-01-05")).toBe("2027-01-06");
    expect(plannedAbsenceText("2027-01-05")).toBe("Ausência combinada até 05/01");
    expect(rangeText("2026-12-24", "2026-12-24")).toBe("em 24/12");
  });

  it("a experimental do dia: o nome e a idade, que pode faltar", () => {
    expect(trialText({ name: "Otto", age: 9 })).toBe("Otto, 9 anos");
    expect(trialText({ name: "Rui Prado", age: null })).toBe("Rui Prado");
  });
});

describe("o que o formulário aceita (os limites do banco)", () => {
  const TODAY = "2026-12-24";
  const check = (over: object = {}) => {
    const parsed = noClassSchema(TODAY).safeParse({
      startsOn: TODAY,
      endsOn: "",
      audience: "all",
      classIds: "",
      reason: "",
      ...over,
    });
    return parsed.success ? parsed.data : parsed.error.issues.map((i) => i.path[0]);
  };

  it("um dia só com a data em branco, e de 60 dias atrás a 365 à frente, até 60 dias", () => {
    expect(check()).toMatchObject({ startsOn: TODAY, endsOn: TODAY, reason: "" });
    expect(check({ startsOn: "2026-10-25" })).toMatchObject({ startsOn: "2026-10-25" });
    expect(check({ startsOn: "2026-10-24", endsOn: TODAY })).toContain("startsOn");
    expect(check({ startsOn: "2027-12-24" })).toMatchObject({ endsOn: "2027-12-24" });
    expect(check({ startsOn: "2027-12-25" })).toEqual(["endsOn"]);
    expect(check({ endsOn: "2027-02-21" })).toMatchObject({ endsOn: "2027-02-21" });
    expect(check({ endsOn: "2027-02-22" })).toEqual(["endsOn"]);
    expect(check({ endsOn: "2026-12-23" })).toEqual(["endsOn"]);
  });

  it("turmas escolhidas sem nenhuma, id de fora do formato e motivo curto ou comprido", () => {
    expect(check({ audience: "classes" })).toEqual(["classIds"]);
    expect(check({ audience: "classes", classIds: "nada" })).toEqual(["classIds"]);
    expect(check({ audience: "classes", classIds: `${KIDS},${KIDS}` })).toMatchObject({
      classIds: [KIDS],
    });
    expect(check({ reason: "ab" })).toEqual(["reason"]);
    expect(check({ reason: "x".repeat(81) })).toEqual(["reason"]);
    expect(check({ reason: "  Recesso   de  fim de ano " })).toMatchObject({
      reason: "Recesso de fim de ano",
    });
  });

  it("a volta: de amanhã a 181 dias, e o que vai ao banco é a véspera", () => {
    const back = (backOn: string) => {
      const parsed = plannedAbsenceSchema(TODAY).safeParse({ backOn });
      return parsed.success ? parsed.data.backOn : null;
    };
    expect(back("2026-12-25")).toBe(TODAY);
    expect(back("2027-06-23")).toBe("2027-06-22");
    for (const wrong of ["", TODAY, "2027-06-24", "2026-02-30"]) expect(back(wrong)).toBeNull();
  });
});

describe("Sua semana", () => {
  it("os 7 dias até hoje, e os 7 antes deles, sem repetir nem pular dia", () => {
    expect(weekRanges("2027-01-02")).toEqual({
      current: { from: "2026-12-27", to: "2027-01-02" },
      previous: { from: "2026-12-20", to: "2026-12-26" },
    });
  });

  it("os textos", () => {
    const away = { awayUntil: "2027-01-05" };
    const gone = { awayUntil: null };
    expect(rateText(71)).toBe("71%");
    expect(rateText(null)).toBe("Sem dados");
    const recess = { startsOn: "2026-12-24", endsOn: "2027-01-01" };
    expect(fewerLessonsText([], 0)).toBeNull();
    expect(fewerLessonsText([], 1)).toBe("1 aula foi cancelada.");
    expect(fewerLessonsText([recess], 0)).toBe("Houve dias sem aula: de 24/12 a 01/01.");
    expect(fewerLessonsText([recess], 3)).toBe(
      "Houve dias sem aula: de 24/12 a 01/01. 3 aulas foram canceladas.",
    );
    expect(absencesText({ absences: 1, everyLesson: true })).toBe("Faltou à única aula da semana");
    expect(absencesText({ absences: 3, everyLesson: true })).toBe("Faltou às 3 aulas da semana");
    expect(absencesText({ absences: 1, everyLesson: false })).toBe("Faltou a 1 aula");
    expect(absencesText({ absences: 3, everyLesson: false })).toBe("Faltou a 3 aulas");
    expect(absentAllText([])).toBe("Ninguém faltou a todas as aulas.");
    expect(absentAllText([gone])).toBe("1 aluno faltou a todas as aulas.");
    expect(absentAllText([gone, gone, away])).toBe(
      "3 alunos faltaram a todas as aulas, 1 deles com ausência combinada.",
    );
    expect(absentAllText([away, away])).toBe(
      "2 alunos faltaram a todas as aulas, com ausência combinada.",
    );
  });
});

it("WhatsApp da academia: só celular daqui, com ou sem o 55", () => {
  for (const yes of ["21988887777", "5521988887777", "(11) 98888-7777"])
    expect(isBrazilMobile(yes), yes).toBe(true);
  // Fixo, DDD que não existe (o celular do Chile tem 11 dígitos com o 9 no mesmo lugar), de fora e vazio.
  for (const no of ["2133334444", "552133334444", "56912345678", "351912345678", "", null])
    expect(isBrazilMobile(no), String(no)).toBe(false);
});

it.each([
  ["planned_absence", "Fechou sozinho: a ausência foi combinada."],
  ["no_class_days", "Fechou sozinho: não houve aula nesses dias."],
])("o histórico do aviso diz o fechamento %s", (closeReason, text) => {
  const event = { kind: "auto_close", closeReason, evidence: null } as AlertHistoryEntry;
  expect(eventText(event)).toBe(text);
});

describe("experimental num dia sem aula", () => {
  const recess = { id: "p", startsOn: "2026-12-24", endsOn: "2027-01-01", reason: "Luto" };
  const text = (classId: string, date: string, classIds: string[] | null = null) =>
    noClassTrialText(classId, date, [{ ...recess, classIds }]);

  it("avisa com os dias, sem o motivo", () => {
    expect(text("t1", "2026-12-24")).toBe(
      "Esta turma está sem aula de 24/12 a 01/01. Troque a data, ou siga se houver treino mesmo assim.",
    );
    expect(text("t1", "2027-01-01", ["t1"])).toContain("está sem aula");
  });

  it("noutro dia, noutra turma ou sem escolher, não avisa", () => {
    expect(text("t1", "2027-01-02")).toBeNull();
    expect(text("t2", "2026-12-24", ["t1"])).toBeNull();
    expect(text("", "2026-12-24")).toBeNull();
    expect(text("t1", "")).toBeNull();
  });
});
