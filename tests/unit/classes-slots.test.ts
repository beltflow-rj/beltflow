import { describe, expect, it } from "vitest";

import type { SessionStatus } from "@/lib/classes/domain";
import {
  ATTENDANCE_LOOKBACK_DAYS,
  attendanceDateBounds,
  type DayScheduleInput,
  type DaySessionInput,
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

  it("horário que entrou na grade depois de a aula acabar não ficou sem chamada; durante a aula, ficou", () => {
    // A aula de sexta vai das 19:00 às 20:30 (23:30Z).
    const enteredAt = (createdAt: string) =>
      onFriday([], [schedule({ createdAt, updatedAt: createdAt, createdOn: FRIDAY })]);
    expect(enteredAt("2026-12-18T23:29:59+00:00")).toEqual(["19:00 Adulto"]);
    expect(enteredAt("2026-12-18T23:30:00+00:00")).toEqual([]);
  });

  describe("a turma mudou de hora na grade", () => {
    /** A chamada das 19:30 de sexta, de um horário que já saiu da grade. */
    const moved = (over: Partial<DaySessionInput> = {}) =>
      session({
        scheduleId: "saiu-da-grade",
        startsAt: "2026-12-18T22:30:00+00:00",
        createdAt: "2026-12-18T22:35:00.123456+00:00",
        status: "closed",
        ...over,
      });
    /** O horário das 19:00, que saiu da grade e voltou no sábado. */
    const back = (over: Partial<DayScheduleInput> = {}) =>
      schedule({ updatedAt: "2026-12-19T12:00:00+00:00", ...over });

    it("voltou para a hora antiga: a chamada feita na outra hora vale, e a cancelada também", () => {
      expect(onFriday([moved()], [back()])).toEqual([]);
      expect(onFriday([moved({ status: "cancelled" })], [back()])).toEqual([]);
      // Ninguém abriu nenhuma: aparece.
      expect(onFriday([], [back()])).toEqual(["19:00 Adulto"]);
    });

    it("mudou no próprio dia, com a chamada já aberta na hora antiga: também vale", () => {
      const changedAt = "2026-12-18T22:40:00+00:00";
      const later = schedule({ startsAt: "20:00:00", createdAt: changedAt, updatedAt: changedAt });
      expect(onFriday([moved()], [later])).toEqual([]);
    });

    it("os dois horários estavam na grade, e um saiu depois: a chamada de um não vale pelo outro", () => {
      expect(onFriday([moved()], [schedule({ startsAt: "07:00:00" })])).toEqual(["07:00 Adulto"]);
    });

    it("a chamada de um horário que continua na grade não vale pelo outro, que só mudou de duração", () => {
      const morning = schedule({
        id: "manha",
        startsAt: "07:00:00",
        updatedAt: "2026-12-19T12:00:00+00:00",
      });
      expect(onFriday([session({ status: "closed" })], [schedule(), morning])).toEqual([
        "07:00 Adulto",
      ]);
    });

    it("cada chamada vale por um horário só, o mais próximo", () => {
      const morning = back({ id: "manha", startsAt: "07:00:00" });
      expect(onFriday([moved()], [morning, back()])).toEqual(["07:00 Adulto"]);
      const early = moved({ id: "cedo", startsAt: "2026-12-18T10:30:00+00:00" });
      expect(onFriday([early, moved()], [morning, back()])).toEqual([]);
    });

    it("a de outra turma e a aula extra em outra hora não valem", () => {
      expect(onFriday([moved({ classId: CLASS_B })], [back()])).toEqual(["19:00 Adulto"]);
      expect(onFriday([moved({ scheduleId: null })], [back()])).toEqual(["19:00 Adulto"]);
      // Nem a de outro dia.
      expect(onFriday([moved({ sessionDate: "2026-12-17" })], [back()])).toEqual(["19:00 Adulto"]);
    });
  });

  // O horário que sai da grade fica no banco, inativo, com a hora em que saiu (updated_at). A gravação da turma
  // carimba com o mesmo instante quem sai e quem entra no lugar.
  describe("o horário que saiu da grade", () => {
    /** 17:30–18:30 de sexta (20:30Z–21:30Z), na grade há meses, que saiu neste instante. */
    const left = (updatedAt: string, over: Partial<DayScheduleInput> = {}) =>
      schedule({
        id: "das-17:30",
        startsAt: "17:30:00",
        durationMinutes: 60,
        active: false,
        updatedAt,
        ...over,
      });
    /** 18:00–19:00 (21:00Z–22:00Z), que entrou neste instante. */
    const entered = (at: string, over: Partial<DayScheduleInput> = {}) =>
      schedule({
        id: "das-18:00",
        startsAt: "18:00:00",
        durationMinutes: 60,
        createdAt: at,
        updatedAt: at,
        ...over,
      });
    /** A chamada de sexta de um destes horários. */
    const rollOf = (scheduleId: string | null, startsAt: string, createdAt: string) =>
      session({ scheduleId, startsAt, createdAt, durationMinutes: 60, status: "closed" });
    const SATURDAY = "2026-12-19T12:00:00.654321+00:00";
    /** Sexta, 18:45 em São Paulo: a aula das 17:30 já acabou, e a das 18:00 ainda não. */
    const THAT_EVENING = "2026-12-18T21:45:00+00:00";

    it("saiu depois do fim da aula: ela continua sem chamada, na hora em que era", () => {
      const [slot, ...rest] = missedRollSlots({
        from: FRIDAY,
        to: FRIDAY,
        timeZone: SP,
        sessions: [],
        schedules: [left(SATURDAY), entered(SATURDAY)],
      });
      expect(rest).toEqual([]);
      expect(slot).toMatchObject({
        scheduleId: "das-17:30",
        startTime: "17:30",
        endTime: "18:30",
        durationMinutes: 60,
        startsAt: "2026-12-18T20:30:00.000Z",
        session: null,
      });
      // Sem ninguém no lugar (a turma perdeu a sexta), também.
      expect(onFriday([], [left(SATURDAY)])).toEqual(["17:30 Adulto"]);
    });

    it("saiu antes do fim, ou só entrou depois dele: naquele dia não houve aula nesse horário", () => {
      expect(onFriday([], [left("2026-12-18T21:30:00.001+00:00")])).toEqual(["17:30 Adulto"]);
      expect(onFriday([], [left("2026-12-18T21:30:00+00:00")])).toEqual([]);
      expect(onFriday([], [left("2026-12-18T12:00:00+00:00")])).toEqual([]);
      const late = { createdAt: "2026-12-18T21:30:00+00:00" };
      expect(onFriday([], [left(SATURDAY, late)])).toEqual([]);
    });

    it("turma arquivada continua fora, e a chamada do próprio horário vale", () => {
      expect(onFriday([], [left(SATURDAY, { classArchived: true })])).toEqual([]);
      const own = rollOf("das-17:30", "2026-12-18T20:30:00+00:00", "2026-12-18T20:35:00+00:00");
      expect(onFriday([own], [left(SATURDAY), entered(SATURDAY)])).toEqual([]);
      // Resolvida pela lista, ela vira aula extra no mesmo instante.
      const extra = rollOf(null, "2026-12-18T20:30:00+00:00", "2026-12-20T12:00:00+00:00");
      expect(onFriday([extra], [left(SATURDAY), entered(SATURDAY)])).toEqual([]);
    });

    it("mudou de hora na mesma noite, depois da aula: é uma aula só, a da hora que valeu", () => {
      const grid = [left(THAT_EVENING), entered(THAT_EVENING)];
      expect(onFriday([], grid)).toEqual(["17:30 Adulto"]);
      // A chamada feita na hora nova, na de antes ou pela lista vale pelas duas.
      for (const [id, startsAt] of [
        ["das-18:00", "2026-12-18T21:00:00+00:00"],
        ["das-17:30", "2026-12-18T20:30:00+00:00"],
        [null, "2026-12-18T20:30:00+00:00"],
      ] as const) {
        expect(
          onFriday([rollOf(id, startsAt, "2026-12-18T21:50:00+00:00")], grid),
          `${id}`,
        ).toEqual([]);
      }
      // Dias depois, a hora nova também saiu da grade: a chamada dela continua valendo.
      const both = [
        left(THAT_EVENING),
        entered(THAT_EVENING, { active: false, updatedAt: SATURDAY }),
      ];
      const roll = rollOf("das-18:00", "2026-12-18T21:00:00+00:00", "2026-12-18T21:50:00+00:00");
      expect(onFriday([], both)).toEqual(["17:30 Adulto"]);
      expect(onFriday([roll], both)).toEqual([]);
    });

    it("com a chamada aberta e a turma mudando de hora duas vezes no dia, a do meio não aparece", () => {
      const middle = entered("2026-12-18T20:40:00+00:00", {
        active: false,
        updatedAt: "2026-12-18T22:30:00+00:00",
      });
      const early = left("2026-12-18T20:40:00+00:00");
      const roll = rollOf("das-17:30", "2026-12-18T20:30:00+00:00", "2026-12-18T20:35:00+00:00");
      expect(onFriday([roll], [early, middle])).toEqual([]);
      // Sem a chamada, ela é a aula daquele dia.
      expect(onFriday([], [early, middle])).toEqual(["18:00 Adulto"]);
    });

    it("ficou uns dias em outra hora e voltou: aparece a hora em que ela era naquele dia, e só ela", () => {
      const days = { createdAt: "2026-12-16T12:00:00+00:00", active: false, updatedAt: SATURDAY };
      const meanwhile = entered("", days);
      const back = left("", { active: true, updatedAt: SATURDAY });
      expect(onFriday([], [back, meanwhile])).toEqual(["18:00 Adulto"]);
      const roll = rollOf("das-18:00", "2026-12-18T21:00:00+00:00", "2026-12-18T21:05:00+00:00");
      expect(onFriday([roll], [back, meanwhile])).toEqual([]);
      // Voltou na própria sexta, às 18:45: a das 17:30 já tinha passado, e a das 18:00 saiu antes de acabar.
      const sameDay = { updatedAt: THAT_EVENING };
      expect(
        onFriday(
          [],
          [
            { ...back, ...sameDay },
            { ...meanwhile, ...sameDay },
          ],
        ),
      ).toEqual([]);
      // Na sexta de antes da mudança, valia a hora de sempre.
      expect(
        missedRollSlots({
          from: "2026-12-11",
          to: "2026-12-11",
          timeZone: SP,
          sessions: [],
          schedules: [back, meanwhile],
        }).map((s) => s.startTime),
      ).toEqual(["17:30"]);
    });

    it("duas aulas no dia: a chamada de uma não vale pela que saiu da grade", () => {
      const night = schedule();
      const roll = session({ createdAt: "2026-12-18T22:05:00+00:00", status: "closed" });
      // A das 17:30 saiu às 18:45, antes de abrirem a chamada das 19:00.
      expect(onFriday([roll], [left(THAT_EVENING), night])).toEqual(["17:30 Adulto"]);
      // A das 19:00 só mudou de duração na mesma gravação: as duas estavam na grade.
      const longer = schedule({ updatedAt: SATURDAY });
      expect(onFriday([], [left(SATURDAY), longer])).toEqual(["19:00 Adulto", "17:30 Adulto"]);
      expect(onFriday([roll], [left(SATURDAY), longer])).toEqual(["17:30 Adulto"]);
      // As duas saíram no sábado: a que teve chamada não esconde a outra.
      const gone = schedule({ active: false, updatedAt: SATURDAY });
      expect(onFriday([roll], [left(SATURDAY), gone])).toEqual(["17:30 Adulto"]);
    });

    it("de duas que entraram na mesma gravação, a mais próxima é a mesma aula; a outra é aula nova", () => {
      const night = entered(THAT_EVENING, { id: "das-21:00", startsAt: "21:00:00" });
      expect(onFriday([], [left(THAT_EVENING), entered(THAT_EVENING), night])).toEqual([
        "21:00 Adulto",
        "17:30 Adulto",
      ]);
      // A de outra turma ou de outro dia não entrou no lugar dela.
      const theirs = entered(THAT_EVENING, { classId: CLASS_B, className: "Kids" });
      expect(onFriday([], [left(THAT_EVENING), theirs])).toEqual(["18:00 Kids", "17:30 Adulto"]);
    });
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

  it("à tarde: aberta primeiro, depois o que está por vir; o que já passou sai do card", () => {
    const afternoon = new Date("2026-12-18T17:00:00Z"); // 14:00 em São Paulo
    // Escolhidas: a aberta (12:00), as de 15:00 e 19:00, e a mais cedo das que passaram (07:00).
    expect(keys(pickHomeSlots(day, afternoon, 4))).toEqual(["k7", "k12", "k15", "k19"]);
    expect(keys(pickHomeSlots(day, afternoon, 3))).toEqual(["k12", "k15", "k19"]);
  });

  it("aula acontecendo agora conta como por vir", () => {
    const duringTen = new Date("2026-12-18T13:30:00Z"); // 10:30 em São Paulo
    expect(keys(pickHomeSlots(day, duringTen, 2))).toEqual(["k10", "k12"]);
  });

  it("limite zero ou lista vazia", () => {
    expect(pickHomeSlots(day, new Date(), 0)).toEqual([]);
    expect(pickHomeSlots([], new Date(), 4)).toEqual([]);
  });
});
