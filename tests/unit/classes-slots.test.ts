import { describe, expect, it } from "vitest";

import type { SessionStatus } from "@/lib/classes/domain";
import {
  ATTENDANCE_LOOKBACK_DAYS,
  attendanceDateBounds,
  type DayScheduleInput,
  type DaySessionInput,
  dayScreenSlots,
  emptyDayReason,
  isAttendanceDateAllowed,
  mergeDaySlots,
  missedRollSlots,
  pickHomeSlots,
  resolveAttendanceDate,
  slotAction,
  zonedInstant,
} from "@/lib/classes/slots";
import type { AcademyRole } from "@/lib/permissions/roles";

import { savedGrid, sp } from "./support/class-grid";

const SP = "America/Sao_Paulo";
const FRIDAY = "2026-12-18"; // sexta-feira (weekday 5)

const CLASS_A = "aaaaaaaa-0000-4000-8000-000000000001";
const CLASS_B = "aaaaaaaa-0000-4000-8000-000000000002";
const MESTRE = { id: "cccccccc-0000-4000-8000-000000000001", fullName: "Mestre", active: true };
const INATIVO = { id: "cccccccc-0000-4000-8000-000000000002", fullName: "Antigo", active: false };

function schedule(over: Partial<DayScheduleInput> = {}): DayScheduleInput {
  return {
    id: "bbbbbbbb-0000-4000-8000-000000000001",
    classId: CLASS_A,
    className: "Adulto",
    classArchived: false,
    weekday: 5,
    startsAt: "19:00:00",
    durationMinutes: 90,
    active: true,
    defaultInstructor: MESTRE,
    createdAt: "2026-01-05T12:00:00+00:00",
    updatedAt: "2026-01-05T12:00:00+00:00",
    ...over,
  };
}

function session(over: Partial<DaySessionInput> = {}): DaySessionInput {
  return {
    id: "dddddddd-0000-4000-8000-000000000001",
    classId: CLASS_A,
    className: "Adulto",
    classArchived: false,
    scheduleId: "bbbbbbbb-0000-4000-8000-000000000001",
    sessionDate: FRIDAY,
    // 19:00 em São Paulo (−03:00).
    startsAt: "2026-12-18T22:00:00+00:00",
    durationMinutes: 90,
    status: "open",
    cancelReason: null,
    instructor: MESTRE,
    createdAt: "2026-12-18T22:00:00+00:00",
    ...over,
  };
}

describe("janela de datas da tela Chamada", () => {
  it("vai de hoje − 30 até hoje", () => {
    expect(ATTENDANCE_LOOKBACK_DAYS).toBe(30);
    expect(attendanceDateBounds(FRIDAY)).toEqual({ min: "2026-11-18", max: FRIDAY });
  });

  it.each([
    [FRIDAY, true],
    ["2026-11-18", true],
    ["2026-11-17", false],
    ["2026-12-19", false],
    ["2026-02-30", false],
    ["18/12/2026", false],
    ["", false],
  ])("isAttendanceDateAllowed(%j) = %s", (value, expected) => {
    expect(isAttendanceDateAllowed(value, FRIDAY)).toBe(expected);
  });

  it("resolveAttendanceDate aceita a data da janela e volta para hoje no resto", () => {
    expect(resolveAttendanceDate("2026-12-01", FRIDAY)).toBe("2026-12-01");
    expect(resolveAttendanceDate(["2026-12-17", "2026-12-01"], FRIDAY)).toBe("2026-12-17");
    expect(resolveAttendanceDate(undefined, FRIDAY)).toBe(FRIDAY);
    expect(resolveAttendanceDate("2026-12-19", FRIDAY)).toBe(FRIDAY);
    expect(resolveAttendanceDate("2025-01-01", FRIDAY)).toBe(FRIDAY);
    expect(resolveAttendanceDate("2026-13-01", FRIDAY)).toBe(FRIDAY);
    expect(resolveAttendanceDate(20261201, FRIDAY)).toBe(FRIDAY);
  });
});

describe("zonedInstant (hora local da academia → instante)", () => {
  it.each([
    [FRIDAY, "07:00", SP, "2026-12-18T10:00:00.000Z"],
    [FRIDAY, "19:00:00", SP, "2026-12-18T22:00:00.000Z"],
    [FRIDAY, "23:30", SP, "2026-12-19T02:30:00.000Z"],
    [FRIDAY, "00:00", SP, "2026-12-18T03:00:00.000Z"],
    [FRIDAY, "07:00", "America/Manaus", "2026-12-18T11:00:00.000Z"],
    [FRIDAY, "07:00", "America/Noronha", "2026-12-18T09:00:00.000Z"],
    [FRIDAY, "07:00", "UTC", "2026-12-18T07:00:00.000Z"],
    // Horário de verão antigo de São Paulo (−02:00 em dezembro de 2018).
    ["2018-12-18", "19:00", SP, "2018-12-18T21:00:00.000Z"],
    // Nova York: antes e depois da mudança de horário de 2026-03-08 (EST −05, EDT −04).
    ["2026-03-08", "01:30", "America/New_York", "2026-03-08T06:30:00.000Z"],
    ["2026-03-08", "03:30", "America/New_York", "2026-03-08T07:30:00.000Z"],
  ])("%s %s em %s → %s", (date, time, tz, expected) => {
    expect(zonedInstant(date, time, tz).toISOString()).toBe(expected);
  });

  // Valores conferidos no Postgres: select (data + hora) at time zone fuso.
  it.each([
    // Hora pulada (relógio adiantado): deslocamento de antes do salto.
    ["2026-03-08", "02:30", "America/New_York", "2026-03-08T07:30:00.000Z"],
    ["2018-11-04", "00:30", SP, "2018-11-04T03:30:00.000Z"],
    // Hora repetida (relógio atrasado): deslocamento de depois do recuo.
    ["2026-11-01", "01:30", "America/New_York", "2026-11-01T06:30:00.000Z"],
    ["2019-02-16", "23:30", SP, "2019-02-17T02:30:00.000Z"],
  ])("mudança de horário como o Postgres: %s %s em %s → %s", (date, time, tz, expected) => {
    expect(zonedInstant(date, time, tz).toISOString()).toBe(expected);
  });

  it("recusa data ou hora inválida", () => {
    expect(() => zonedInstant("2026-02-30", "07:00", SP)).toThrow(RangeError);
    expect(() => zonedInstant(FRIDAY, "24:00", SP)).toThrow(RangeError);
    expect(() => zonedInstant(FRIDAY, "7:00", SP)).toThrow(RangeError);
  });
});

describe("mergeDaySlots", () => {
  it("horário da grade sem aula vira 'Não aberta', com o instante e o professor padrão ativo", () => {
    const [slot, ...rest] = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [],
      schedules: [schedule()],
    });
    expect(rest).toEqual([]);
    expect(slot).toEqual({
      key: "schedule:bbbbbbbb-0000-4000-8000-000000000001",
      classId: CLASS_A,
      className: "Adulto",
      classArchived: false,
      scheduleId: "bbbbbbbb-0000-4000-8000-000000000001",
      isExtra: false,
      date: FRIDAY,
      startTime: "19:00",
      endTime: "20:30",
      durationMinutes: 90,
      startsAt: "2026-12-18T22:00:00.000Z",
      instructor: MESTRE,
      session: null,
    });
  });

  it("professor padrão inativo não vem no horário ainda não aberto (open_session não o usaria)", () => {
    const [slot] = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [],
      schedules: [schedule({ defaultInstructor: INATIVO })],
    });
    expect(slot?.instructor).toBeNull();
  });

  it("liga horário e aula por schedule_id e data, mesmo com o início em outro horário (fuso mudou)", () => {
    const slots = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      // A aula foi aberta quando a academia estava em outro fuso: 19:00 lá = 20:00 em São Paulo.
      sessions: [session({ startsAt: "2026-12-18T23:00:00+00:00", instructor: INATIVO })],
      schedules: [schedule()],
    });
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      key: "dddddddd-0000-4000-8000-000000000001",
      startTime: "20:00",
      endTime: "21:30",
      instructor: INATIVO,
      session: { id: "dddddddd-0000-4000-8000-000000000001", status: "open", cancelReason: null },
    });
  });

  it("mostra aulas de horário inativo, de turma arquivada e aulas extras; ignora outras datas", () => {
    const slots = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [
        session({
          id: "s-inativo",
          scheduleId: "horario-inativo",
          startsAt: "2026-12-18T10:00:00Z",
        }),
        session({
          id: "s-arquivada",
          classId: CLASS_B,
          className: "Kids",
          classArchived: true,
          scheduleId: "horario-kids",
          startsAt: "2026-12-18T20:30:00Z",
          status: "closed",
        }),
        session({ id: "s-extra", scheduleId: null, startsAt: "2026-12-18T15:00:00Z" }),
        session({ id: "s-ontem", sessionDate: "2026-12-17", startsAt: "2026-12-17T22:00:00Z" }),
      ],
      schedules: [
        schedule({ id: "horario-inativo", startsAt: "07:00:00", active: false }),
        schedule({
          id: "horario-kids",
          classId: CLASS_B,
          className: "Kids",
          classArchived: true,
          startsAt: "17:30:00",
        }),
      ],
    });
    expect(slots.map((s) => [s.key, s.startTime, s.isExtra, s.classArchived])).toEqual([
      ["s-inativo", "07:00", false, false],
      ["s-extra", "12:00", true, false],
      ["s-arquivada", "17:30", false, true],
    ]);
  });

  it("não mostra horário de outro dia da semana, inativo ou de turma arquivada", () => {
    const slots = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [],
      schedules: [
        schedule({ id: "quinta", weekday: 4 }),
        schedule({ id: "inativo", active: false }),
        schedule({ id: "arquivada", classArchived: true }),
      ],
    });
    expect(slots).toEqual([]);
  });

  it("aula extra no mesmo instante de um horário da grade esconde o 'Não aberta' (open_session devolveria a extra)", () => {
    const slots = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [session({ id: "extra", scheduleId: null })],
      schedules: [schedule()],
    });
    expect(slots.map((s) => s.key)).toEqual(["extra"]);
    // Outra turma no mesmo horário não conta.
    const other = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [session({ id: "extra", scheduleId: null, classId: CLASS_B })],
      schedules: [schedule()],
    });
    expect(other.map((s) => s.key)).toEqual([
      "extra",
      "schedule:bbbbbbbb-0000-4000-8000-000000000001",
    ]);
  });

  it("ordena pela hora local e depois pelo nome da turma (sem diferenciar acento)", () => {
    const slots = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [],
      schedules: [
        schedule({ id: "h3", className: "Zumba", startsAt: "07:00:00" }),
        schedule({ id: "h2", className: "Ádulto", startsAt: "07:00:00" }),
        schedule({ id: "h1", className: "Noite", startsAt: "21:00:00" }),
        schedule({ id: "h4", className: "Bebês", startsAt: "06:30:00" }),
      ],
    });
    expect(slots.map((s) => `${s.startTime} ${s.className}`)).toEqual([
      "06:30 Bebês",
      "07:00 Ádulto",
      "07:00 Zumba",
      "21:00 Noite",
    ]);
  });

  it("horário que entrou na grade DEPOIS da data não vira 'Não aberta'; no próprio dia e depois, vira", () => {
    const slotsOn = (createdOn: string) =>
      mergeDaySlots({
        isoDate: FRIDAY,
        timeZone: SP,
        sessions: [],
        schedules: [schedule({ createdOn })],
      });
    expect(slotsOn("2026-12-19")).toEqual([]);
    expect(slotsOn(FRIDAY)).toHaveLength(1);
    expect(slotsOn("2026-11-01")).toHaveLength(1);
    // Sem a data de criação, não há limite (comportamento de antes).
    expect(
      mergeDaySlots({ isoDate: FRIDAY, timeZone: SP, sessions: [], schedules: [schedule()] }),
    ).toHaveLength(1);
  });

  it("a aula que existe na data aparece mesmo se o horário foi (re)criado depois dela", () => {
    const slots = mergeDaySlots({
      isoDate: FRIDAY,
      timeZone: SP,
      sessions: [session()],
      schedules: [schedule({ createdOn: "2026-12-19" })],
    });
    expect(slots).toHaveLength(1);
    expect(slots[0]?.session?.id).toBe("dddddddd-0000-4000-8000-000000000001");
  });
});

describe("missedRollSlots (aulas da grade sem chamada)", () => {
  const between = (from: string, to: string) =>
    missedRollSlots({
      from,
      to,
      timeZone: SP,
      sessions: [session()],
      schedules: [
        schedule(),
        schedule({ id: "cedo", startsAt: "07:00:00" }),
        schedule({ id: "quinta", weekday: 4 }),
      ],
    }).map((s) => `${s.date} ${s.startTime}`);

  it("as 'Não aberta' de cada dia do período, da mais recente para a mais antiga", () => {
    expect(between("2026-12-10", FRIDAY)).toEqual([
      // A das 19:00 de sexta tem chamada.
      "2026-12-18 07:00",
      "2026-12-17 19:00",
      "2026-12-11 19:00",
      "2026-12-11 07:00",
      "2026-12-10 19:00",
    ]);
  });

  it("os dois extremos entram; período que ainda não começou é vazio", () => {
    expect(between("2026-12-17", "2026-12-17")).toEqual(["2026-12-17 19:00"]);
    expect(between(FRIDAY, "2026-12-17")).toEqual([]);
  });

  const onFriday = (sessions: DaySessionInput[], schedules: DayScheduleInput[]) =>
    missedRollSlots({ from: FRIDAY, to: FRIDAY, timeZone: SP, sessions, schedules }).map(
      (s) => `${s.startTime} ${s.className}`,
    );

  it("traz a hora, a duração e o horário como estavam", () => {
    const [slot, ...rest] = missedRollSlots({
      from: FRIDAY,
      to: FRIDAY,
      timeZone: SP,
      sessions: [],
      schedules: savedGrid(schedule(), [
        ["2026-10-05 12:00", { "17:30": 60 }],
        ["2026-12-19 09:00", { "18:00": 90 }],
      ]),
    });
    expect(rest).toEqual([]);
    expect(slot).toMatchObject({
      scheduleId: "das-17:30",
      startTime: "17:30",
      endTime: "18:30",
      durationMinutes: 60,
      startsAt: "2026-12-18T20:30:00.000Z",
      instructor: MESTRE,
      session: null,
      maybeDoneAt: null,
    });
  });

  // Cada caso conta a história da grade, gravação por gravação. Das linhas do banco não dá para lê-la inteira: de cada
  // horário só ficam a criação e a última mudança.
  describe("a grade mudou perto da aula de sexta", () => {
    type Saves = Parameters<typeof savedGrid>[1];
    const OLD = "2026-10-05 12:00";
    const NOVEMBER = "2026-11-05 12:00";
    const WEDNESDAY = "2026-12-16 12:00";
    const SATURDAY = "2026-12-19 09:00";
    const SUNDAY = "2026-12-20 09:00";
    /** Sexta, a esta hora. */
    const on = (hour: string) => `${FRIDAY} ${hour}`;

    /** A chamada de sexta nesta hora, aberta neste momento: pelo horário ou, se ele já saiu da grade, como extra. */
    const roll = (hour: string, opened: string, over: Partial<DaySessionInput> = {}) =>
      session({
        id: `chamada-${hour}`,
        scheduleId: `das-${hour}`,
        startsAt: sp(on(hour)),
        createdAt: sp(opened),
        status: "closed",
        ...over,
      });
    const extra = { scheduleId: null };
    const noClass = { status: "cancelled" as const };

    /** O que a lista mostra de sexta: a hora de cada aula e, na dúvida, a da chamada que pode ser a mesma. */
    const list = (saves: Saves, rolls: DaySessionInput[] = [], date = FRIDAY) => {
      const schedules = savedGrid(schedule(), saves);
      const day = { from: date, to: date, timeZone: SP, sessions: rolls };
      const show = (rows: DayScheduleInput[]) =>
        missedRollSlots({ ...day, schedules: rows }).map((slot) =>
          slot.maybeDoneAt ? `${slot.startTime}, ou a das ${slot.maybeDoneAt}` : slot.startTime,
        );
      const shown = show(schedules);
      // A ordem em que o banco devolve as linhas não muda nada.
      expect(show(schedules.toReversed())).toEqual(shown);
      return shown;
    };

    it("mudou de hora depois da aula, no outro dia ou na mesma noite: conta uma vez, na hora em que era", () => {
      expect(
        list([
          [OLD, { "17:30": 60 }],
          [SATURDAY, { "18:00": 60 }],
        ]),
      ).toEqual(["17:30"]);
      // Às 18:45 a das 17:30 já tinha acabado, e a das 18:00, não.
      const evening: Saves = [
        [OLD, { "17:30": 60 }],
        [on("18:45"), { "18:00": 60 }],
      ];
      expect(list(evening)).toEqual(["17:30"]);
      // Digitou errado e corrigiu; e ainda mudou no sábado.
      const twice: Saves = [...evening, [on("18:50"), { "19:00": 60 }]];
      expect(list(twice)).toEqual(["17:30"]);
      expect(list([...twice, [SATURDAY, { "20:00": 60 }]])).toEqual(["17:30"]);
      expect(list([...evening, [on("18:50"), { "17:30": 60 }]])).toEqual(["17:30"]);
    });

    it("mudou antes da aula: vale a hora nova; saiu antes do fim: não houve aula", () => {
      expect(
        list([
          [OLD, { "17:30": 60 }],
          [WEDNESDAY, { "18:00": 60 }],
        ]),
      ).toEqual(["18:00"]);
      expect(
        list([
          [OLD, { "17:30": 60 }],
          [on("09:00"), { "18:00": 60 }],
        ]),
      ).toEqual(["18:00"]);
      expect(
        list([
          [OLD, { "17:30": 60 }],
          [on("18:29"), {}],
        ]),
      ).toEqual([]);
      expect(
        list([
          [OLD, { "17:30": 60 }],
          [on("18:30"), {}],
        ]),
      ).toEqual([]);
      expect(
        list([
          [OLD, { "17:30": 60 }],
          [on("18:31"), {}],
        ]),
      ).toEqual(["17:30"]);
    });

    it("passou para uma hora que já tinha passado: conta uma aula, na hora antiga", () => {
      const earlier: Saves = [
        [OLD, { "20:00": 60 }],
        [on("19:30"), { "18:00": 60 }],
      ];
      expect(list(earlier)).toEqual(["20:00"]);
      expect(list([...earlier, [SATURDAY, { "19:00": 60 }]])).toEqual(["20:00"]);
      // Duas mudanças: a das 21:00 passou para as 20:00 ainda em tempo.
      expect(
        list([
          [OLD, { "21:00": 60 }],
          [on("19:00"), { "20:00": 60 }],
          [on("19:30"), { "18:00": 60 }],
        ]),
      ).toEqual(["20:00"]);
      // Saiu da grade antes da hora antiga: aí não houve aula.
      expect(list([...earlier, [on("19:45"), {}]])).toEqual([]);
      // Ainda deu tempo de ir para mais tarde: vale essa.
      expect(list([...earlier, [on("19:45"), { "21:00": 60 }]])).toEqual(["21:00"]);
      // A chamada feita na hora nova é a dela.
      expect(list(earlier, [roll("18:00", on("21:10"))])).toEqual([]);
    });

    it("a das 18:00 passou por duas horas que já tinham passado, uma delas de outra aula", () => {
      expect(
        list([
          [OLD, { "07:00": 60, "18:00": 60 }],
          [on("18:45"), { "17:30": 60 }],
          [on("18:50"), { "07:00": 60 }],
        ]),
      ).toEqual(["18:00", "07:00"]);
    });

    it("a chamada feita em qualquer uma das horas é a da aula", () => {
      const evening: Saves = [
        [OLD, { "17:30": 60 }],
        [on("18:45"), { "18:00": 60 }],
      ];
      for (const done of [
        roll("17:30", on("17:35")),
        roll("18:00", on("18:55")),
        // Pela lista, no outro dia; e a extra aberta à mão na hora nova.
        roll("17:30", SATURDAY, extra),
        roll("18:00", SATURDAY, extra),
      ]) {
        expect(list(evening, [done]), `${done.id} ${done.scheduleId}`).toEqual([]);
        expect(list([...evening, [SUNDAY, { "19:00": 60 }]], [done])).toEqual([]);
      }
      // Aberta, e ainda no dia a turma mudou para mais tarde.
      expect(
        list(
          [
            [OLD, { "17:30": 60 }],
            [on("18:00"), { "20:00": 60 }],
          ],
          [roll("17:30", on("17:35"))],
        ),
      ).toEqual([]);
      // A de outra turma, a extra cancelada e a de outro dia não.
      for (const other of [
        roll("17:30", on("17:35"), { classId: CLASS_B, scheduleId: "da-outra" }),
        roll("12:00", on("12:05"), { ...extra, ...noClass }),
        roll("17:30", on("17:35"), { sessionDate: "2026-12-17" }),
      ]) {
        expect(list(evening, [other])).toEqual(["17:30"]);
      }
    });

    it("a aula extra em outra hora não vale pela da grade, mas avisa: pode ser a mesma, com a grade na hora errada", () => {
      const usual: Saves = [[OLD, { "07:00": 60, "19:30": 60 }]];
      const early = roll("19:00", on("19:05"), extra);
      // Avisa também com a chamada ainda aberta, e só a que falta.
      expect(list(usual, [early])).toEqual(["19:30, ou a das 19:00", "07:00, ou a das 19:00"]);
      expect(
        list(usual, [roll("07:00", on("07:05")), { ...early, status: "open" as const }]),
      ).toEqual(["19:30, ou a das 19:00"]);
      // De duas, a mais próxima de cada aula; e também entre a extra e a de um horário que mudou.
      expect(list(usual, [early, roll("08:00", on("08:05"), extra)])).toEqual([
        "19:30, ou a das 19:00",
        "07:00, ou a das 08:00",
      ]);
      const away: Saves = [
        [OLD, { "17:30": 60 }],
        [WEDNESDAY, { "18:30": 60 }],
        [SATURDAY, { "17:30": 60 }],
      ];
      const there = roll("18:30", on("18:35"));
      expect(list(away, [there, roll("17:00", on("17:05"), extra)])).toEqual([
        "17:30, ou a das 17:00",
      ]);
      expect(list(away, [there, roll("12:00", on("12:05"), extra)])).toEqual([
        "17:30, ou a das 18:30",
      ]);
      // Corrigida a grade para a hora dela, é a chamada da aula.
      expect(list([...usual, [SATURDAY, { "07:00": 60, "19:00": 60 }]], [early])).toEqual([
        "07:00",
      ]);
    });

    it("a extra na hora que saiu da grade antes de começar pode ser outro treino: a da hora nova é pedida, com o aviso", () => {
      const moved: Saves = [
        [OLD, { "17:30": 60 }],
        [on("08:00"), { "20:00": 60 }],
      ];
      expect(list(moved, [roll("17:30", on("17:35"), extra)])).toEqual(["20:00, ou a das 17:30"]);
      // A chamada aberta pelo horário, antes de a turma mudar, é a da aula; e a extra de quem mudou com a aula já começada.
      expect(list(moved, [roll("17:30", on("07:50"))])).toEqual([]);
      const during: Saves = [
        [OLD, { "17:30": 60 }],
        [on("17:31"), { "20:00": 60 }],
      ];
      expect(list(during, [roll("17:30", on("17:35"), extra)])).toEqual([]);
      // Passou para uma hora que já tinha passado: a que falta é a antiga, e a extra aberta nela, pela lista, é a chamada dela.
      const earlier: Saves = [
        [OLD, { "20:00": 60 }],
        [on("19:30"), { "18:00": 60 }],
      ];
      expect(list(earlier, [roll("20:00", SATURDAY, extra)])).toEqual([]);
      // Aberta à mão na hora que está na grade, é a chamada da aula, também da que ficou esquecida na hora antiga.
      const forgotten: Saves = [
        [OLD, { "17:30": 60 }],
        [on("18:45"), { "20:00": 60 }],
      ];
      expect(list(forgotten, [roll("20:00", on("20:05"), extra)])).toEqual([]);
    });

    it("a hora que saiu da grade dias antes não é mais da aula: a extra nela só avisa, quantos dias a lista leia", () => {
      const moved: Saves = [
        [OLD, { "19:00": 60 }],
        [WEDNESDAY, { "19:30": 60 }],
      ];
      const habit = [roll("19:00", on("19:05"), extra)];
      expect(list(moved, habit)).toEqual(["19:30, ou a das 19:00"]);
      expect(
        missedRollSlots({
          from: "2026-12-14",
          to: "2026-12-20",
          timeZone: SP,
          sessions: habit,
          schedules: savedGrid(schedule(), moved),
        }).map((slot) => [slot.date, slot.startTime, slot.maybeDoneAt]),
      ).toEqual([[FRIDAY, "19:30", "19:00"]]);
    });

    describe("entrou na grade na própria sexta, depois de a aula acabar", () => {
      it("a turma cadastrada na noite do treino fica por fazer, como a tela da noite já diz", () => {
        // A aula vai das 17:30 às 18:30. Durante ela, no fim e à noite; no sábado, já não é a aula de sexta.
        for (const at of ["18:29", "18:30", "21:00", "23:59"]) {
          expect(list([[on(at), { "17:30": 60 }]]), at).toEqual(["17:30"]);
        }
        expect(list([["2026-12-19 00:00", { "17:30": 60 }]])).toEqual([]);
        const midnight = "2026-12-19T03:00:00+00:00";
        expect(onFriday([], [schedule({ createdAt: midnight, updatedAt: midnight })])).toEqual([]);
        // Mais uma aula numa turma que já tem a dela feita: são duas, sem dúvida nenhuma.
        const second: Saves = [
          [OLD, { "07:00": 60 }],
          [on("21:00"), { "07:00": 60, "17:30": 60 }],
        ];
        expect(list(second, [roll("07:00", on("07:05"))])).toEqual(["17:30"]);
        expect(
          list(second, [roll("07:00", on("07:05")), roll("17:30", SATURDAY, noClass)]),
        ).toEqual([]);
      });

      it("vale a hora em que ela estava na grade no fim do dia", () => {
        const wrong: Saves = [[on("21:00"), { "17:30": 60 }]];
        // Digitou errado e corrigiu, ou tirou, na mesma noite.
        expect(list([...wrong, [on("21:05"), { "17:00": 60 }]])).toEqual(["17:00"]);
        expect(list([...wrong, [on("21:05"), {}]])).toEqual([]);
        // Mudou, ou saiu, no outro dia.
        expect(list([...wrong, [SATURDAY, { "18:00": 60 }]])).toEqual(["17:30"]);
        expect(list([...wrong, ["2026-12-19 00:00", {}]])).toEqual(["17:30"]);
      });

      it("a que é continuação de outra não conta duas vezes; se os carimbos não dizem, avisa", () => {
        // Mudou de hora numa gravação só: já fez a chamada, esqueceu, ou não houve aula.
        const once: Saves = [
          [OLD, { "19:00": 60 }],
          [on("21:00"), { "19:30": 60 }],
        ];
        expect(list(once, [roll("19:00", on("19:05"))])).toEqual([]);
        expect(list(once)).toEqual(["19:00"]);
        expect(list(once, [roll("19:00", on("19:05"), noClass)])).toEqual([]);
        // A hora errada saiu numa gravação, e a certa entrou em outra.
        const twice: Saves = [
          [OLD, { "19:30": 60 }],
          [on("20:05"), {}],
          [on("20:07"), { "19:00": 60 }],
        ];
        expect(list(twice)).toEqual(["19:00"]);
        expect(list(twice, [roll("19:30", on("19:35"))])).toEqual(["19:00, ou a das 19:30"]);
      });
    });

    it("Não houve aula só fala da hora dela: a remarcada para mais tarde no mesmo dia continua", () => {
      const moved: Saves = [
        [OLD, { "09:00": 60 }],
        [on("12:00"), { "14:00": 60 }],
      ];
      expect(list(moved, [roll("09:00", on("09:10"), noClass)])).toEqual(["14:00"]);
      // Quem mudou de hora antes da aula, ou no outro dia, tinha uma hora só naquela sexta.
      for (const [day, hour] of [
        [WEDNESDAY, "14:00"],
        [SATURDAY, "09:00"],
      ] as const) {
        const saves: Saves = [
          [OLD, { "09:00": 60 }],
          [day, { "14:00": 60 }],
        ];
        expect(list(saves, [roll(hour, SUNDAY, noClass)])).toEqual([]);
      }
      // A nova já tinha começado quando entrou: se nela não houve, foi na antiga.
      const started: Saves = [
        [OLD, { "20:00": 60 }],
        [on("18:30"), { "18:00": 60 }],
      ];
      expect(list(started)).toEqual(["18:00"]);
      expect(list(started, [roll("18:00", SATURDAY, noClass)])).toEqual(["20:00"]);
    });

    it("de duas que entraram na mesma gravação, a mais próxima é a mesma aula; a outra é aula nova", () => {
      for (const hours of [
        { "18:00": 60, "21:00": 60 },
        { "21:00": 60, "18:00": 60 },
      ]) {
        expect(
          list([
            [OLD, { "17:30": 60 }],
            [on("18:45"), hours],
          ]),
        ).toEqual(["21:00", "17:30"]);
      }
      // E de duas que saíram, também: a das 10:00 acabou ali, e a das 19:00 passou para as 18:00.
      expect(
        list([
          [OLD, { "10:00": 60, "19:00": 60 }],
          [on("12:00"), { "18:00": 60 }],
        ]),
      ).toEqual(["18:00", "10:00"]);
    });

    it("a turma tem a aula em outros dias da semana, e outra turma mudou junto: cada uma com a sua", () => {
      const saves: Saves = [
        [OLD, { "17:30": 60 }],
        [on("18:45"), { "18:00": 60 }],
      ];
      const others = [
        ...savedGrid(schedule({ weekday: 2 }), saves),
        ...savedGrid(schedule({ classId: CLASS_B, className: "Kids" }), saves),
      ].map((row, i) => ({ ...row, id: `outro-${i}` }));
      expect(onFriday([], [...others, ...savedGrid(schedule(), saves)])).toEqual([
        "17:30 Adulto",
        "17:30 Kids",
      ]);
    });

    // Voltar à grade e mudar de duração deixam o mesmo carimbo, e o que um horário fez antes da última mudança se perde.
    describe("quando os carimbos não dizem, mostra a mais e avisa", () => {
      it("juntou as duas aulas do dia numa mais longa: as duas esquecidas continuam", () => {
        for (const [born, second] of [
          [{ "07:00": 60 }, NOVEMBER],
          [{ "19:00": 60 }, NOVEMBER],
          [{ "07:00": 60, "19:00": 60 }, OLD],
        ] as const) {
          const both: Saves = [
            [OLD, born],
            [second, { "07:00": 60, "19:00": 60 }],
          ];
          const longer: Saves = [...both, [SATURDAY, { "07:00": 90 }]];
          expect(list(longer)).toEqual(["19:00", "07:00"]);
          // Resolvida uma, a outra fica, e avisa que a turma já tem uma chamada naquele dia.
          expect(list(longer, [roll("19:00", SUNDAY, extra)])).toEqual(["07:00, ou a das 19:00"]);
          expect(list(longer, [roll("07:00", SUNDAY)])).toEqual(["19:00, ou a das 07:00"]);
          // A chamada das 07:00 feita no dia, e a das 19:00 é que ficou mais longa.
          expect(
            list([...both, [SATURDAY, { "19:00": 90 }]], [roll("07:00", on("07:05"))]),
          ).toEqual(["19:00, ou a das 07:00"]);
        }
      });

      it("mudou na noite da aula, depois de ela acabar, e voltou: a hora em que ela foi está na lista", () => {
        const back: Saves = [
          [OLD, { "17:30": 60 }],
          [on("18:45"), { "18:00": 60 }],
          [SATURDAY, { "17:30": 60 }],
        ];
        expect(list(back)).toEqual(["18:00", "17:30"]);
        // "Não houve aula às 18:00" é verdade, e a das 17:30 continua por fazer.
        expect(list(back, [roll("18:00", SUNDAY, { ...extra, ...noClass })])).toEqual(["17:30"]);
        expect(list(back, [roll("17:30", SUNDAY)])).toEqual(["18:00, ou a das 17:30"]);
        expect(
          list(back, [roll("17:30", SUNDAY), roll("18:00", SUNDAY, { ...extra, ...noClass })]),
        ).toEqual([]);
      });

      it("ficou uns dias em outra hora e voltou: a chamada feita lá não é pedida de novo sem avisar", () => {
        const away: Saves = [
          [OLD, { "17:30": 60 }],
          [WEDNESDAY, { "18:00": 60 }],
          [SATURDAY, { "17:30": 60 }],
        ];
        expect(list(away)).toEqual(["18:00", "17:30"]);
        expect(list(away, [roll("18:00", on("18:05"))])).toEqual(["17:30, ou a das 18:00"]);
        // Aberta e ainda por fechar, também.
        expect(list(away, [roll("18:00", on("18:05"), { status: "open" })])).toEqual([
          "17:30, ou a das 18:00",
        ]);
        // Na sexta de antes da mudança, só a hora de sempre.
        expect(list(away, [], "2026-12-11")).toEqual(["17:30"]);
      });

      it("voltou, antes da aula do dia, para uma hora que já tinha passado: a antiga também aparece", () => {
        const back: Saves = [
          [OLD, { "18:00": 60 }],
          [NOVEMBER, { "20:00": 60 }],
          [on("19:30"), { "18:00": 60 }],
        ];
        expect(list(back)).toEqual(["20:00", "18:00"]);
        expect(list(back, [roll("18:00", on("21:10"))])).toEqual(["20:00, ou a das 18:00"]);
      });

      it("a hora nova pode ser a de outra aula, que saiu junto e voltou depois", () => {
        const saves: Saves = [
          [OLD, { "17:30": 60, "18:00": 60 }],
          [on("18:45"), { "20:00": 60 }],
          [SATURDAY, { "18:00": 60, "20:00": 60 }],
        ];
        expect(list(saves)).toEqual(["20:00", "18:00", "17:30"]);
        expect(list(saves, [roll("20:00", on("20:05"))])).toEqual([
          "18:00, ou a das 20:00",
          "17:30, ou a das 20:00",
        ]);
      });

      it("sem mudança dali em diante, são duas aulas com certeza: a que falta não avisa nada", () => {
        const both = { "07:00": 60, "19:00": 60 };
        const done = [roll("07:00", on("07:05"))];
        expect(list([[OLD, both]], done)).toEqual(["19:00"]);
        // Só uma das duas mudou; ou as duas entraram na grade naquele dia.
        expect(
          list(
            [
              [OLD, both],
              [SATURDAY, { ...both, "19:00": 90 }],
            ],
            done,
          ),
        ).toEqual(["19:00"]);
        expect(
          list(
            [
              [OLD, both],
              [SATURDAY, { ...both, "07:00": 90 }],
            ],
            done,
          ),
        ).toEqual(["19:00"]);
        expect(
          list(
            [
              [OLD, both],
              [SATURDAY, { "07:00": 60 }],
            ],
            done,
          ),
        ).toEqual(["19:00"]);
        expect(list([[on("06:00"), both]], done)).toEqual(["19:00"]);
        // As duas saíram juntas no sábado: uma não esconde a outra.
        expect(
          list([
            [OLD, { "07:00": 60 }],
            [NOVEMBER, both],
            [SATURDAY, {}],
          ]),
        ).toEqual(["19:00", "07:00"]);
      });
    });
  });

  it("turma arquivada fica fora", () => {
    expect(onFriday([], [schedule({ classArchived: true })])).toEqual([]);
  });
});

describe("dayScreenSlots (as aulas do dia na tela, com a conta da lista)", () => {
  type Saves = Parameters<typeof savedGrid>[1];
  const OLD = "2026-10-05 12:00";
  const SATURDAY = "2026-12-19 09:00";
  const on = (hour: string) => `${FRIDAY} ${hour}`;
  const roll = (hour: string, over: Partial<DaySessionInput> = {}) =>
    session({
      id: `chamada-${hour}`,
      scheduleId: `das-${hour}`,
      startsAt: sp(on(hour)),
      durationMinutes: 60,
      status: "closed",
      ...over,
    });
  const extra = { scheduleId: null };
  const noClass = { status: "cancelled" as const };

  /** Os cartões de sexta, vistos em `now`. "por abrir" é o que oferece Abrir chamada. */
  const cards = (saves: Saves, rolls: DaySessionInput[] = [], now = SATURDAY) => {
    const schedules = savedGrid(schedule(), saves);
    const show = (rows: DayScheduleInput[]) =>
      dayScreenSlots({
        isoDate: FRIDAY,
        timeZone: SP,
        sessions: rolls,
        schedules: rows,
        now: new Date(sp(now)),
      }).map((slot) => {
        const state = slot.session
          ? slot.session.status
          : slot.sameAs
            ? `a mesma das ${slot.sameAs.startTime}${slot.sameAs.cancelled ? ", cancelada" : ""}${slot.sameAs.ahead ? ", se não foi outro treino" : ""}`
            : "por abrir";
        const doubt = slot.maybeDoneAt ? `, ou a das ${slot.maybeDoneAt}` : "";
        const moved = slot.movedFrom ? `, era às ${slot.movedFrom}` : "";
        return `${slot.startTime} ${state}${doubt}${moved}${slot.offGrid ? ", fora da grade" : ""}`;
      });
    const shown = show(schedules);
    expect(show(schedules.toReversed())).toEqual(shown);
    return shown;
  };

  it("a hora corrigida depois da chamada é a mesma aula, na própria noite e em qualquer outro dia", () => {
    const corrected: Saves = [
      [OLD, { "19:00": 60 }],
      [on("21:00"), { "19:30": 60 }],
    ];
    const both = ["19:00 closed", "19:30 a mesma das 19:00"];
    for (const now of [on("21:00"), SATURDAY, "2027-01-15 09:00"]) {
      expect(cards(corrected, [roll("19:00")], now), now).toEqual(both);
    }
    // Aberta e ainda por fechar também é a chamada dela; e a feita pela lista, como extra.
    expect(cards(corrected, [roll("19:00", { status: "open" })])[1]).toBe(both[1]);
    expect(cards(corrected, [roll("19:00", extra)])).toEqual(both);
    // Cancelada na hora antiga: também não é outra aula.
    expect(cards(corrected, [roll("19:00", noClass)])).toEqual([
      "19:00 cancelled",
      "19:30 a mesma das 19:00, cancelada",
    ]);
  });

  it("a hora corrigida logo depois do treino: a nova ainda não acabou, e já não pede outra chamada", () => {
    const moved: Saves = [
      [OLD, { "17:30": 60 }],
      [on("18:40"), { "18:00": 60 }],
    ];
    // Antes: até as 19:00, a tela mandava abrir a chamada de quem já tinha feito.
    for (const now of [on("18:40"), on("18:59"), on("19:00")]) {
      expect(cards(moved, [roll("17:30")], now), now).toEqual([
        "17:30 closed",
        "18:00 a mesma das 17:30",
      ]);
    }
    // A que ainda vem, também: com a chamada já feita ou começada, a aula de hoje é uma só. Mas pode haver outro treino.
    const later: Saves = [
      [OLD, { "17:30": 60 }],
      [on("18:00"), { "20:00": 60 }],
    ];
    const open = [roll("17:30", { status: "open" })];
    const maybeBoth = "20:00 a mesma das 17:30, se não foi outro treino";
    expect(cards(later, open, on("18:05"))).toEqual(["17:30 open", maybeBoth]);
    for (const now of [on("20:30"), on("21:00"), SATURDAY]) {
      expect(cards(later, [roll("17:30")], now), now).toEqual(["17:30 closed", maybeBoth]);
    }
  });

  it("no mais, a aula de agora e a que ainda vem ficam como na grade; a conta só começa quando elas acabam", () => {
    const moved: Saves = [
      [OLD, { "17:30": 60 }],
      [on("18:00"), { "20:00": 60 }],
    ];
    // Cancelada na hora antiga: na nova, o treino ainda pode acontecer.
    const denied = [roll("17:30", noClass)];
    for (const now of [on("18:05"), on("20:30"), on("21:00")]) {
      expect(cards(moved, denied, now), now).toEqual(["17:30 cancelled", "20:00 por abrir"]);
      expect(cards(moved, [], now), now).toEqual(["20:00 por abrir"]);
    }
    // Uma esquecida que passou para mais tarde: ela é pedida na hora nova, que ainda vem.
    const forgotten: Saves = [
      [OLD, { "17:30": 60 }],
      [on("18:45"), { "20:00": 60 }],
    ];
    expect(cards(forgotten, [], on("19:00"))).toEqual(["20:00 por abrir"]);
  });

  it("mudou só naquele dia e voltou: na dúvida, continua por abrir, com o aviso", () => {
    const back: Saves = [
      [OLD, { "19:00": 60 }],
      [on("12:00"), { "19:30": 60 }],
      [on("21:00"), { "19:00": 60 }],
    ];
    expect(cards(back, [roll("19:30")], on("21:00"))).toEqual([
      "19:00 por abrir, ou a das 19:30",
      "19:30 closed",
    ]);
  });

  describe("na dúvida, a aula de agora e a que ainda vem já avisam", () => {
    /** Por vir, correndo e acabada: a mesma aula, o mesmo aviso. */
    const always = (
      saves: Saves,
      rolls: DaySessionInput[],
      times: string[],
      expected: string[],
    ) => {
      for (const time of times) expect(cards(saves, rolls, on(time)), time).toEqual(expected);
    };

    it("quando a grade mudou hoje, seja como for que a hora chegou ali", () => {
      const done = (hour: string) => [roll(hour)];
      // Hoje foi mais cedo, e a grade voltou logo depois do treino: a de sempre ainda vem.
      always(
        [
          [OLD, { "14:30": 60 }],
          [on("07:00"), { "10:30": 60 }],
          [on("12:00"), { "14:30": 60 }],
        ],
        done("10:30"),
        ["12:00", "14:30", "15:29", "15:30"],
        ["10:30 closed", "14:30 por abrir, ou a das 10:30"],
      );
      // A hora certa já tinha sido da turma, meses atrás.
      always(
        [
          [OLD, { "19:30": 60 }],
          ["2026-11-05 12:00", { "19:00": 60 }],
          [on("20:05"), { "19:30": 60 }],
        ],
        done("19:00"),
        ["20:05", "20:29", "20:30"],
        ["19:00 closed", "19:30 por abrir, ou a das 19:00"],
      );
      // A errada saiu numa gravação, e a certa entrou em outra.
      always(
        [
          [OLD, { "19:00": 60 }],
          [on("20:05"), {}],
          [on("20:07"), { "19:30": 60 }],
        ],
        done("19:00"),
        ["20:07", "20:30"],
        ["19:00 closed", "19:30 por abrir, ou a das 19:00"],
      );
      // Duas aulas seguidas, as duas meia hora depois: não dá para saber qual é a nova de qual.
      always(
        [
          [OLD, { "18:00": 60, "19:00": 60 }],
          [on("19:05"), { "18:30": 60, "19:30": 60 }],
        ],
        done("18:00"),
        ["19:05", "19:29", "20:30"],
        ["18:00 closed", "18:30 por abrir, ou a das 18:00", "19:30 por abrir, ou a das 18:00"],
      );
    });

    it("a aula extra, só quando está perto da aula; as outras avisam depois do fim", () => {
      const usual: Saves = [[OLD, { "19:30": 60 }]];
      const early = [roll("19:00", extra)];
      const asked = ["19:00 closed", "19:30 por abrir, ou a das 19:00"];
      always(usual, early, ["19:05", "19:30", "20:29", "20:30"], asked);
      // Ainda aberta, também; a cancelada não é chamada nenhuma.
      expect(cards(usual, [roll("19:00", { ...extra, status: "open" })], on("19:40"))[1]).toBe(
        asked[1],
      );
      expect(cards(usual, [roll("19:00", { ...extra, ...noClass })], on("19:40"))[1]).toBe(
        "19:30 por abrir",
      );
      // Até 30 minutos entre as duas, de qualquer dos lados: a aula dada uma hora antes da grade encosta nela.
      for (const [hour, crosses] of [
        ["10:00", false],
        ["17:59", false],
        ["18:00", true],
        ["18:30", true],
        ["20:30", true],
        ["21:00", true],
        ["21:01", false],
      ] as const) {
        const rolls = [roll(hour, extra)];
        const usualOne = (now: string) => cards(usual, rolls, on(now)).find((c) => /19:30/.test(c));
        const warning = `19:30 por abrir, ou a das ${hour}`;
        expect(usualOne("20:29"), hour).toBe(crosses ? warning : "19:30 por abrir");
        expect(usualOne("20:30"), hour).toBe(warning);
      }
      // De duas, vale a que está perto.
      const two = [roll("17:45", extra), roll("20:15", extra)];
      expect(cards(usual, two, on("20:20"))[1]).toBe("19:30 por abrir, ou a das 20:15");
    });

    it("a extra na hora em que a turma ainda ia treinar, quando mudou, pode ser o aulão: a nova fica com o botão", () => {
      const moved: Saves = [
        [OLD, { "17:30": 60 }],
        [on("08:00"), { "20:00": 60 }],
      ];
      const asked = (hour: string) => [`${hour} closed`, `20:00 por abrir, ou a das ${hour}`];
      const times = ["17:35", "19:00", "20:30", "21:00"];
      always(moved, [roll("17:30", extra)], times, asked("17:30"));
      // Perto dela, também: a hora que a turma tinha hoje conta como a de agora.
      always(moved, [roll("17:15", extra)], times, asked("17:15"));
      expect(cards(moved, [roll("12:00", extra)], on("20:30"))[1]).toBe("20:00 por abrir");
      // Tirada numa gravação e posta em outra.
      const apart: Saves = [
        [OLD, { "17:30": 60 }],
        [on("08:00"), {}],
        [on("08:02"), { "20:00": 60 }],
      ];
      always(apart, [roll("17:30", extra)], times, asked("17:30"));
      // Com a aula já começada quando a turma mudou, ou a chamada aberta pelo horário, é a mesma aula.
      const same = ["17:30 closed", "20:00 a mesma das 17:30, se não foi outro treino"];
      const during: Saves = [moved[0]!, [on("17:30"), { "20:00": 60 }]];
      expect(cards(during, [roll("17:30", extra)], on("20:30"))).toEqual(same);
      expect(cards(moved, [roll("17:30")], on("20:30"))).toEqual(same);
    });
  });

  it("a aula esquecida que mudou de hora é pedida uma vez, na hora que está na grade, e diz a da lista", () => {
    const evening: Saves = [
      [OLD, { "17:30": 60 }],
      [on("18:45"), { "18:00": 60 }],
    ];
    expect(cards(evening)).toEqual(["18:00 por abrir, era às 17:30"]);
    // Passou para mais tarde antes de acabar: a aula é a da hora nova, e não há o que explicar.
    expect(
      cards([
        [OLD, { "17:30": 60 }],
        [on("18:00"), { "20:00": 60 }],
      ]),
    ).toEqual(["20:00 por abrir"]);
    // Feita pela lista, na hora em que era.
    expect(cards(evening, [roll("17:30", extra)])).toEqual([
      "17:30 closed",
      "18:00 a mesma das 17:30",
    ]);
    // Mudou de hora no sábado: na sexta, a hora nova não existia, e a antiga saiu da grade.
    const later: Saves = [
      [OLD, { "17:30": 60 }],
      [SATURDAY, { "18:00": 60 }],
    ];
    expect(cards(later)).toEqual(["17:30 por abrir, fora da grade"]);
    expect(cards(later, [roll("17:30")])).toEqual(["17:30 closed"]);
  });

  it("a esquecida cujo horário saiu da grade continua na tela do dia, desde que ela acaba", () => {
    const gone: Saves = [
      [OLD, { "17:30": 60 }],
      [on("19:00"), {}],
    ];
    for (const now of [on("19:00"), SATURDAY, "2027-01-15 09:00"]) {
      expect(cards(gone, [], now), now).toEqual(["17:30 por abrir, fora da grade"]);
    }
    // Saiu antes do fim: não houve aula.
    expect(
      cards([
        [OLD, { "17:30": 60 }],
        [on("18:00"), {}],
      ]),
    ).toEqual([]);
    // Passou para uma hora que já tinha passado, e nela não houve aula: a antiga só falta depois de acabar.
    const earlier: Saves = [
      [OLD, { "20:00": 60 }],
      [on("18:30"), { "18:00": 60 }],
    ];
    const denied = [roll("18:00", noClass)];
    expect(cards(earlier, denied, on("20:30"))).toEqual(["18:00 cancelled"]);
    expect(cards(earlier, denied, on("21:00"))).toEqual([
      "18:00 cancelled",
      "20:00 por abrir, fora da grade",
    ]);
    // A que mudou de hora depois de cancelada, e saiu da grade sem chamada: a cancelada não a esconde.
    const again: Saves = [
      [OLD, { "09:00": 60 }],
      [on("12:00"), { "14:00": 60 }],
      [SATURDAY, {}],
    ];
    expect(cards(again, [roll("09:00", noClass)])).toEqual([
      "09:00 cancelled",
      "14:00 por abrir, fora da grade",
    ]);
  });

  it("cada turma com a sua, na ordem do dia; a arquivada não volta", () => {
    const saves: Saves = [
      [OLD, { "19:00": 60 }],
      [on("21:00"), { "20:00": 60 }],
    ];
    const kids = { classId: CLASS_B, className: "Kids" };
    const others = savedGrid(schedule(kids), [
      [OLD, { "17:30": 60 }],
      [on("19:00"), {}],
    ]).map((row) => ({ ...row, id: `kids-${row.id}` }));
    const day = (rows: DayScheduleInput[]) =>
      dayScreenSlots({
        isoDate: FRIDAY,
        timeZone: SP,
        sessions: [roll("19:00")],
        schedules: [...savedGrid(schedule(), saves), ...rows],
        now: new Date(sp(SATURDAY)),
      }).map((slot) => `${slot.startTime} ${slot.className}`);
    expect(day(others)).toEqual(["17:30 Kids", "19:00 Adulto", "20:00 Adulto"]);
    expect(day(others.map((row) => ({ ...row, classArchived: true })))).toEqual([
      "19:00 Adulto",
      "20:00 Adulto",
    ]);
  });
});

describe("slotAction", () => {
  // Aula de 19:00 às 20:30 de sexta (22:00Z–23:30Z); o prazo do professor vai até domingo 23:30Z.
  const unopened = { date: FRIDAY, startsAt: "2026-12-18T22:00:00.000Z", durationMinutes: 90 };
  const withSession = (status: SessionStatus) => ({
    ...unopened,
    session: { id: "s", status, cancelReason: status === "cancelled" ? "Chuva" : null },
  });
  const during = new Date("2026-12-18T22:30:00Z");
  const lastMinute = new Date("2026-12-20T23:30:00Z");
  const expired = new Date("2026-12-20T23:31:00Z");
  const action = (
    slot: Parameters<typeof slotAction>[0],
    role: AcademyRole,
    now: Date,
    today = FRIDAY,
  ) => slotAction(slot, { role, today, now });

  it("financeiro nunca recebe ação (a chamada dá 404 para ele)", () => {
    expect(action({ ...unopened, session: null }, "financial", during)).toBe("none");
    expect(action(withSession("open"), "financial", during)).toBe("none");
    expect(action(withSession("closed"), "financial", during)).toBe("none");
  });

  it("professor: abre dentro das 48 h depois do fim; fora delas, 'expired'", () => {
    expect(action({ ...unopened, session: null }, "instructor", during)).toBe("open");
    expect(action({ ...unopened, session: null }, "instructor", lastMinute, "2026-12-20")).toBe(
      "open",
    );
    expect(action({ ...unopened, session: null }, "instructor", expired, "2026-12-20")).toBe(
      "expired",
    );
  });

  it("professor: aula aberta continua no prazo e vira só leitura depois; cancelada, 'view'", () => {
    expect(action(withSession("open"), "instructor", during)).toBe("continue");
    expect(action(withSession("open"), "instructor", expired, "2026-12-20")).toBe("view");
    expect(action(withSession("cancelled"), "instructor", during)).toBe("view");
  });

  it("aula fechada que ainda dá para corrigir é 'review' (Ver ou corrigir); fora do prazo, 'view'", () => {
    expect(action(withSession("closed"), "instructor", during)).toBe("review");
    expect(action(withSession("closed"), "instructor", lastMinute, "2026-12-20")).toBe("review");
    expect(action(withSession("closed"), "instructor", expired, "2026-12-20")).toBe("view");
  });

  it("dono e admin não têm prazo", () => {
    const muchLater = new Date("2027-01-10T12:00:00Z");
    for (const role of ["owner", "admin"] as const) {
      expect(action({ ...unopened, session: null }, role, muchLater, "2027-01-10")).toBe("open");
      expect(action(withSession("open"), role, muchLater, "2027-01-10")).toBe("continue");
      expect(action(withSession("closed"), role, muchLater, "2027-01-10")).toBe("review");
      expect(action(withSession("cancelled"), role, muchLater, "2027-01-10")).toBe("view");
    }
  });

  it("data futura nunca abre", () => {
    expect(action({ ...unopened, session: null }, "owner", during, "2026-12-17")).toBe("none");
  });

  it("a hora nova de uma aula já respondida não abre para ninguém, nem diz que o prazo acabou", () => {
    const sameAs = { startTime: "18:30", cancelled: false, ahead: false };
    for (const role of ["owner", "admin", "instructor", "financial"] as const) {
      expect(action({ ...unopened, session: null, sameAs }, role, during), role).toBe("none");
      expect(action({ ...unopened, session: null, sameAs }, role, expired, "2026-12-20")).toBe(
        "none",
      );
    }
  });

  it("se ela ainda ia começar quando a turma mudou, o caminho é a aula extra, para quem ainda pode abrir uma", () => {
    const slot = {
      ...unopened,
      session: null,
      sameAs: { startTime: "07:00", cancelled: false, ahead: true },
    };
    for (const role of ["owner", "admin", "instructor"] as const) {
      expect(action(slot, role, during), role).toBe("extra");
      expect(action(slot, role, lastMinute, "2026-12-20"), role).toBe("extra");
    }
    expect(action(slot, "financial", during)).toBe("none");
    expect(action(slot, "instructor", expired, "2026-12-20")).toBe("none");
    expect(action(slot, "owner", expired, "2026-12-20")).toBe("extra");
  });
});

describe("emptyDayReason (texto do dia sem aula)", () => {
  it("nenhum horário neste dia da semana", () => {
    expect(emptyDayReason([], FRIDAY)).toBe("no_schedule");
    expect(emptyDayReason([schedule({ weekday: 1 })], FRIDAY)).toBe("no_schedule");
  });

  it("horário do dia da semana cadastrado depois da data: a grade só vale dali em diante", () => {
    const later = schedule({ createdOn: "2026-12-19" });
    expect(
      mergeDaySlots({ isoDate: FRIDAY, timeZone: SP, sessions: [], schedules: [later] }),
    ).toEqual([]);
    expect(emptyDayReason([later], FRIDAY)).toBe("schedules_start_later");
  });

  it("horário inativo ou de turma arquivada não conta", () => {
    expect(emptyDayReason([schedule({ createdOn: "2026-12-19", active: false })], FRIDAY)).toBe(
      "no_schedule",
    );
    expect(
      emptyDayReason([schedule({ createdOn: "2026-12-19", classArchived: true })], FRIDAY),
    ).toBe("no_schedule");
  });
});

describe("pickHomeSlots (card Chamadas de hoje)", () => {
  // Aulas de sexta em São Paulo: 07:00, 10:00, 12:00, 15:00 e 19:00 (+03:00 em UTC).
  const at = (hour: number, status: SessionStatus | null, key = `k${hour}`) => ({
    key,
    startsAt: `2026-12-18T${String(hour + 3).padStart(2, "0")}:00:00.000Z`,
    durationMinutes: 60,
    session: status ? { id: key, status, cancelReason: null } : null,
  });
  const day = [at(7, "closed"), at(10, null), at(12, "open"), at(15, null), at(19, null)];
  const keys = (slots: { key: string }[]) => slots.map((s) => s.key);

  it("cedo, cabe tudo na ordem do dia", () => {
    const morning = new Date("2026-12-18T09:00:00Z"); // 06:00 em São Paulo
    expect(keys(pickHomeSlots(day, morning, 5))).toEqual(["k7", "k10", "k12", "k15", "k19"]);
  });

  it("à tarde: a aberta e a esquecida primeiro, depois o que está por vir; o que já foi feito sai do card", () => {
    const afternoon = new Date("2026-12-18T17:00:00Z"); // 14:00 em São Paulo
    // Escolhidas: a esquecida (10:00), a aberta (12:00) e as de 15:00 e 19:00. A das 07:00 já foi feita.
    expect(keys(pickHomeSlots(day, afternoon, 4))).toEqual(["k10", "k12", "k15", "k19"]);
    expect(keys(pickHomeSlots(day, afternoon, 3))).toEqual(["k10", "k12", "k15"]);
  });

  it("aula acontecendo agora conta como por vir", () => {
    const duringTen = new Date("2026-12-18T13:30:00Z"); // 10:30 em São Paulo
    expect(keys(pickHomeSlots(day, duringTen, 2))).toEqual(["k10", "k12"]);
  });

  it("mais de 4 no dia: a cancelada cede o lugar primeiro, e a esquecida e a de agora ficam", () => {
    const halfPastTen = new Date("2026-12-18T13:30:00Z"); // 10:30 em São Paulo
    const full = [
      ...[at(6, "cancelled"), at(7, "cancelled"), at(8, null), at(9, "closed"), at(10, null)],
      ...[at(11, "cancelled"), at(18, null), at(19, null), at(20, null)],
    ];
    expect(keys(pickHomeSlots(full, halfPastTen, 4))).toEqual(["k8", "k10", "k18", "k19"]);
    // Com lugar, a feita entra antes das canceladas.
    expect(keys(pickHomeSlots(full.slice(0, 6), halfPastTen, 4))).toEqual([
      "k6",
      "k8",
      "k9",
      "k10",
    ]);
    // Cinco esquecidas não cabem em 4, e nenhuma some.
    const night = new Date("2026-12-19T01:00:00Z"); // 22:00 em São Paulo
    const forgotten = [7, 8, 9, 10, 11].map((hour) => at(hour, null));
    expect(pickHomeSlots([at(6, "closed"), ...forgotten], night, 4)).toEqual(forgotten);
  });

  it("a hora nova de uma aula já respondida só entra se sobra lugar", () => {
    const night = new Date("2026-12-19T01:00:00Z"); // 22:00 em São Paulo
    const sameAs = { startTime: "07:00", cancelled: false, ahead: true };
    const past = [at(7, "closed"), { ...at(8, null), sameAs }, at(12, "closed"), at(19, null)];
    expect(keys(pickHomeSlots(past, night, 3))).toEqual(["k7", "k12", "k19"]);
    expect(keys(pickHomeSlots(past, night, 4))).toEqual(["k7", "k8", "k12", "k19"]);
  });

  it("limite zero ou lista vazia", () => {
    expect(pickHomeSlots(day, new Date(), 0)).toEqual([]);
    expect(pickHomeSlots([], new Date(), 4)).toEqual([]);
  });
});
