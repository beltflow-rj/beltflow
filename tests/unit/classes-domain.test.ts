import { describe, expect, it } from "vitest";

import {
  addDaysIso,
  ageOn,
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUS_SHORT_LABELS,
  ATTENDANCE_STATUSES,
  attendanceRate,
  AUDIENCE_LABELS,
  CLASS_AUDIENCES,
  CORRECTION_WINDOW_HOURS,
  endTimeHHMM,
  formatAgeRange,
  formatInTimeZone,
  formatTimeHHMM,
  formatTimeInZone,
  isCalendarDate,
  isOutsideAgeRange,
  isWeekday,
  lastNDaysRange,
  SESSION_STATUS_LABELS,
  SESSION_STATUSES,
  sessionWindowEndsAt,
  todayIn,
  WEEKDAY_LABELS,
  WEEKDAY_SHORT_LABELS,
  WEEKDAYS,
  weekdayOf,
} from "@/lib/classes/domain";
import * as studentsDomain from "@/lib/students/domain";
import { timezones } from "@/lib/validations/students";

describe("enums e rótulos", () => {
  it("valores dos enums na ordem do SQL", () => {
    expect(CLASS_AUDIENCES).toEqual(["kids", "adults", "all"]);
    expect(SESSION_STATUSES).toEqual(["open", "closed", "cancelled"]);
    expect(ATTENDANCE_STATUSES).toEqual(["present", "absent", "excused"]);
  });

  it.each([
    ["AUDIENCE_LABELS", AUDIENCE_LABELS, CLASS_AUDIENCES],
    ["SESSION_STATUS_LABELS", SESSION_STATUS_LABELS, SESSION_STATUSES],
    ["ATTENDANCE_STATUS_LABELS", ATTENDANCE_STATUS_LABELS, ATTENDANCE_STATUSES],
    ["ATTENDANCE_STATUS_SHORT_LABELS", ATTENDANCE_STATUS_SHORT_LABELS, ATTENDANCE_STATUSES],
  ] as const)(
    "%s cobre o enum inteiro, na mesma ordem, sem rótulo vazio",
    (_name, labels, values) => {
      expect(Object.keys(labels)).toEqual([...values]);
      for (const label of Object.values(labels)) expect(label.trim()).not.toBe("");
    },
  );

  it("os botões da chamada dizem Presente, Falta e Justificada (plano da sprint)", () => {
    expect(Object.values(ATTENDANCE_STATUS_SHORT_LABELS)).toEqual([
      "Presente",
      "Falta",
      "Justificada",
    ]);
    expect(ATTENDANCE_STATUS_LABELS.excused).toBe("Falta justificada");
  });

  it("dias da semana: 0 = domingo, como extract(dow) do Postgres", () => {
    expect(WEEKDAYS).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(WEEKDAY_LABELS).toHaveLength(7);
    expect(WEEKDAY_LABELS[0]).toBe("Domingo");
    expect(WEEKDAY_LABELS[6]).toBe("Sábado");
    expect(WEEKDAY_SHORT_LABELS).toEqual(["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]);
  });

  it("cada rótulo curto é o começo do rótulo longo", () => {
    for (const day of WEEKDAYS)
      expect(WEEKDAY_LABELS[day].startsWith(WEEKDAY_SHORT_LABELS[day])).toBe(true);
  });

  it("os nomes batem com o calendário pt-BR do próprio Intl, a partir de um domingo", () => {
    const names = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" });
    for (const day of WEEKDAYS) {
      const date = addDaysIso("2026-12-20", day); // 20/12/2026 é domingo
      expect(names.format(new Date(`${date}T12:00:00Z`))).toBe(WEEKDAY_LABELS[day].toLowerCase());
    }
  });

  it("isWeekday aceita só inteiros de 0 a 6", () => {
    for (const day of WEEKDAYS) expect(isWeekday(day)).toBe(true);
    for (const value of [-1, 7, 1.5, Number.NaN, "1", null, undefined])
      expect(isWeekday(value)).toBe(false);
  });

  it("prazo de correção do professor: 48 h (D-S3-4)", () => {
    expect(CORRECTION_WINDOW_HOURS).toBe(48);
  });
});

describe("reaproveitamento do domínio de alunos", () => {
  it("ageOn e todayIn são as mesmas funções, não cópias", () => {
    expect(ageOn).toBe(studentsDomain.ageOn);
    expect(todayIn).toBe(studentsDomain.todayIn);
  });
});

describe("isCalendarDate (mesma regra das datas do cadastro de alunos)", () => {
  it.each([
    "2024-02-29",
    "2000-02-29",
    "2000-01-31",
    "2026-12-18",
    "1900-01-01",
    "0001-01-01",
    "9999-12-31",
  ])("aceita %s", (value) => {
    expect(isCalendarDate(value)).toBe(true);
  });

  it.each([
    "2026-02-30",
    "2026-02-29",
    "2100-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "0000-01-01",
    "",
    "18/12/2026",
    "2026-1-5",
    "20261218",
    "2026-12-18T10:00",
    " 2026-12-18",
  ])("recusa %j", (value) => {
    expect(isCalendarDate(value)).toBe(false);
  });
});

describe("weekdayOf", () => {
  it.each([
    ["2026-12-18", 5],
    ["2026-12-19", 6],
    ["2026-12-20", 0],
    ["2026-12-21", 1],
    ["1900-01-01", 1],
  ])("%s → %i", (date, weekday) => {
    expect(weekdayOf(date)).toBe(weekday);
  });

  it.each([
    ["2026-01-31", 6, "2026-02-01", 0],
    ["2026-02-28", 6, "2026-03-01", 0],
    ["2026-12-31", 4, "2027-01-01", 5],
  ])("virada de mês e de ano: %s (%i) → %s (%i)", (last, lastDay, first, firstDay) => {
    expect(weekdayOf(last)).toBe(lastDay);
    expect(weekdayOf(first)).toBe(firstDay);
  });

  it.each([
    ["2024-02-29", 4],
    ["2028-02-29", 2],
    ["2000-02-29", 2],
  ])("29 de fevereiro de ano bissexto: %s → %i", (date, weekday) => {
    expect(weekdayOf(date)).toBe(weekday);
  });

  it("2100 não é bissexto: 28/02 é domingo e 01/03 é segunda", () => {
    expect(weekdayOf("2100-02-28")).toBe(0);
    expect(weekdayOf("2100-03-01")).toBe(1);
    expect(() => weekdayOf("2100-02-29")).toThrow(RangeError);
  });

  it("bate com o calendário do Intl em todos os dias de 2024 a 2028", () => {
    const names = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" });
    const mismatches: string[] = [];
    for (let date = "2024-01-01"; date <= "2028-12-31"; date = addDaysIso(date, 1)) {
      const expected = names.format(new Date(`${date}T12:00:00Z`));
      if (WEEKDAY_LABELS[weekdayOf(date)].toLowerCase() !== expected) mismatches.push(date);
    }
    expect(mismatches).toEqual([]);
  });

  it.each(["2026-02-30", "", "2026-12-18T00:00:00Z", "18/12/2026"])("recusa %j", (value) => {
    expect(() => weekdayOf(value)).toThrow(RangeError);
  });
});

describe("addDaysIso", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-01"],
    ["2026-02-28", 1, "2026-03-01"],
    ["2024-02-28", 1, "2024-02-29"],
    ["2024-02-29", 1, "2024-03-01"],
    ["2024-03-01", -1, "2024-02-29"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2027-01-01", -1, "2026-12-31"],
    ["2026-12-18", 0, "2026-12-18"],
    ["2026-12-18", -29, "2026-11-19"],
    ["2026-12-18", 365, "2027-12-18"],
    ["2024-01-01", 366, "2025-01-01"],
  ])("%s %+i → %s", (date, days, expected) => {
    expect(addDaysIso(date, days)).toBe(expected);
  });

  it("recusa data inválida, dias fracionados e contas que saem do calendário", () => {
    expect(() => addDaysIso("2026-02-30", 1)).toThrow(RangeError);
    expect(() => addDaysIso("2026-12-18", 1.5)).toThrow(RangeError);
    expect(() => addDaysIso("2026-12-18", Number.NaN)).toThrow(RangeError);
    expect(() => addDaysIso("0001-01-01", -1)).toThrow(RangeError);
    expect(() => addDaysIso("9999-12-31", 1)).toThrow(RangeError);
  });
});

describe("lastNDaysRange (período inclusivo)", () => {
  it("30 dias = de hoje − 29 até hoje", () => {
    expect(lastNDaysRange("2026-12-18", 30)).toEqual({ from: "2026-11-19", to: "2026-12-18" });
  });

  it("1 dia = só hoje", () => {
    expect(lastNDaysRange("2026-12-18", 1)).toEqual({ from: "2026-12-18", to: "2026-12-18" });
  });

  it("atravessa o 29/02 e a virada do ano", () => {
    expect(lastNDaysRange("2024-03-10", 30)).toEqual({ from: "2024-02-10", to: "2024-03-10" });
    expect(lastNDaysRange("2027-01-10", 30)).toEqual({ from: "2026-12-12", to: "2027-01-10" });
    expect(lastNDaysRange("2026-12-18", 7)).toEqual({ from: "2026-12-12", to: "2026-12-18" });
  });

  it.each([1, 7, 30, 90, 366])(
    "o período de %i dias tem exatamente %i dias, contando as pontas",
    (days) => {
      const { from, to } = lastNDaysRange("2028-03-01", days);
      let count = 1;
      for (let date = from; date < to; date = addDaysIso(date, 1)) count += 1;
      expect(count).toBe(days);
    },
  );

  it("recusa período vazio, negativo ou fracionado e hoje inválido", () => {
    for (const days of [0, -1, 1.5, Number.NaN]) {
      expect(() => lastNDaysRange("2026-12-18", days)).toThrow(RangeError);
    }
    expect(() => lastNDaysRange("2026-02-30", 30)).toThrow(RangeError);
    expect(() => lastNDaysRange("", 30)).toThrow(RangeError);
  });
});

describe("formatTimeHHMM (time do Postgres)", () => {
  it.each([
    ["19:00:00", "19:00"],
    ["07:05:00", "07:05"],
    ["00:00:00", "00:00"],
    ["23:59:59", "23:59"],
    ["06:30:00.000000", "06:30"],
    ["19:00", "19:00"],
  ])("%j → %j", (time, expected) => {
    expect(formatTimeHHMM(time)).toBe(expected);
  });

  it.each(["24:00:00", "7:00", "19:60", "19:00:60", "", "19h00", " 19:00", "19:00:00+03"])(
    "recusa %j",
    (time) => {
      expect(() => formatTimeHHMM(time)).toThrow(RangeError);
    },
  );
});

describe("endTimeHHMM", () => {
  it.each([
    ["19:00", 90, "20:30"],
    ["19:00:00", 90, "20:30"],
    ["17:30", 60, "18:30"],
    ["07:00", 60, "08:00"],
    ["12:00", 15, "12:15"],
    ["06:45", 300, "11:45"],
    ["00:00", 0, "00:00"],
  ])("%s + %i min → %s", (start, minutes, expected) => {
    expect(endTimeHHMM(start, minutes)).toBe(expected);
  });

  it.each([
    ["23:30", 60, "00:30"],
    ["23:59", 1, "00:00"],
    ["22:00", 300, "03:00"],
    ["23:00", 24 * 60, "23:00"],
  ])("passa da meia-noite como um relógio: %s + %i min → %s", (start, minutes, expected) => {
    expect(endTimeHHMM(start, minutes)).toBe(expected);
  });

  it("recusa horário inválido e duração negativa ou fracionada", () => {
    expect(() => endTimeHHMM("24:00", 60)).toThrow(RangeError);
    expect(() => endTimeHHMM("19:00", -1)).toThrow(RangeError);
    expect(() => endTimeHHMM("19:00", 1.5)).toThrow(RangeError);
    expect(() => endTimeHHMM("19:00", Number.NaN)).toThrow(RangeError);
  });
});

describe("formatInTimeZone e formatTimeInZone (horário da aula no fuso da academia)", () => {
  // 22:00 UTC: 19:00 em São Paulo, 18:00 em Manaus, 20:00 em Fernando de Noronha.
  const startsAt = "2026-12-18T22:00:00Z";

  it.each([
    ["America/Sao_Paulo", "19:00"],
    ["America/Manaus", "18:00"],
    ["America/Noronha", "20:00"],
  ])("%s → %s", (timeZone, expected) => {
    expect(formatTimeInZone(startsAt, timeZone)).toBe(expected);
  });

  it("a data também muda com o fuso perto da meia-noite", () => {
    const instant = "2026-12-19T02:30:00Z";
    const options = {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    } as const;
    expect(formatInTimeZone(instant, "America/Sao_Paulo", options)).toBe("18/12, 23:30");
    expect(formatInTimeZone(instant, "America/Manaus", options)).toBe("18/12, 22:30");
    expect(formatInTimeZone(instant, "America/Noronha", options)).toBe("19/12, 00:30");
  });

  it("meia-noite aparece como 00:00, nunca 24:00", () => {
    expect(formatTimeInZone("2026-12-19T03:00:00Z", "America/Sao_Paulo")).toBe("00:00");
  });

  it("dia da semana e data em pt-BR", () => {
    expect(
      formatInTimeZone(startsAt, "America/Sao_Paulo", {
        weekday: "long",
        day: "2-digit",
        month: "2-digit",
      }),
    ).toBe("sexta-feira, 18/12");
  });

  it.each([
    "2026-12-18T22:00:00+00:00",
    "2026-12-18T22:00:00.123456+00:00",
    "2026-12-18 22:00:00+00",
    "2026-12-18T22:00:00+0000",
    "2026-12-18T19:00:00-03:00",
    "2026-12-18T19:00-03",
    "2026-12-18t22:00:00z",
  ])("aceita o formato %j (Supabase, Postgres e ISO com fuso)", (value) => {
    expect(formatTimeInZone(value, "America/Sao_Paulo")).toBe("19:00");
  });

  it("aceita Date", () => {
    expect(formatTimeInZone(new Date(startsAt), "America/Manaus")).toBe("18:00");
  });

  it("funciona em todos os fusos aceitos nas configurações", () => {
    for (const timeZone of timezones)
      expect(formatTimeInZone(startsAt, timeZone)).toMatch(/^\d{2}:\d{2}$/);
  });

  it.each([
    ["sem fuso (dependeria do fuso do servidor)", "2026-12-18T22:00:00"],
    ["só a data (use formatDateBR)", "2026-12-18"],
    ["texto qualquer", "amanhã"],
    ["vazio", ""],
  ])("recusa instante %s", (_case, value) => {
    expect(() => formatTimeInZone(value, "America/Sao_Paulo")).toThrow(RangeError);
  });

  it("recusa Date inválido e fuso desconhecido", () => {
    expect(() => formatTimeInZone(new Date(Number.NaN), "America/Sao_Paulo")).toThrow(RangeError);
    expect(() => formatTimeInZone(startsAt, "America/Nowhere")).toThrow(RangeError);
  });
});

describe("sessionWindowEndsAt (fim da aula + 48 h)", () => {
  it("aula das 19:00 (22:00 UTC) com 90 minutos: até 23:30 UTC de dois dias depois", () => {
    expect(sessionWindowEndsAt("2026-12-18T22:00:00Z", 90).toISOString()).toBe(
      "2026-12-20T23:30:00.000Z",
    );
  });

  it("mesmo resultado com Date e com o texto do Supabase", () => {
    const expected = "2026-12-20T23:30:00.000Z";
    expect(sessionWindowEndsAt(new Date("2026-12-18T22:00:00Z"), 90).toISOString()).toBe(expected);
    expect(sessionWindowEndsAt("2026-12-18T22:00:00+00:00", 90).toISOString()).toBe(expected);
    expect(sessionWindowEndsAt("2026-12-18T19:00:00-03:00", 90).toISOString()).toBe(expected);
  });

  it("conta 48 h a partir do FIM da aula, não do início", () => {
    const start = new Date("2026-12-18T22:00:00Z");
    for (const minutes of [15, 60, 90, 300]) {
      const end = start.getTime() + minutes * 60_000;
      expect(sessionWindowEndsAt(start, minutes).getTime() - end).toBe(
        CORRECTION_WINDOW_HOURS * 3_600_000,
      );
    }
  });

  it("não altera o Date recebido", () => {
    const start = new Date("2026-12-18T22:00:00Z");
    sessionWindowEndsAt(start, 90);
    expect(start.toISOString()).toBe("2026-12-18T22:00:00.000Z");
  });

  it("recusa duração inválida e instante sem fuso", () => {
    expect(() => sessionWindowEndsAt("2026-12-18T22:00:00Z", -1)).toThrow(RangeError);
    expect(() => sessionWindowEndsAt("2026-12-18T22:00:00Z", 1.5)).toThrow(RangeError);
    expect(() => sessionWindowEndsAt("2026-12-18T22:00:00", 90)).toThrow(RangeError);
  });
});

describe("attendanceRate (frequência, OUTCOMES e D-S3-3)", () => {
  it("sem presença nem falta no período não há frequência", () => {
    expect(attendanceRate({ present: 0, absent: 0, excused: 0 })).toBeNull();
  });

  it("só faltas justificadas também não geram frequência (saem do denominador)", () => {
    expect(attendanceRate({ present: 0, absent: 0, excused: 3 })).toBeNull();
  });

  it("2 presenças e 1 falta = 67%", () => {
    expect(attendanceRate({ present: 2, absent: 1, excused: 0 })).toBe(67);
  });

  it("a falta justificada não pesa contra o aluno", () => {
    expect(attendanceRate({ present: 2, absent: 1, excused: 5 })).toBe(67);
    expect(attendanceRate({ present: 3, absent: 0, excused: 2 })).toBe(100);
  });

  it.each([
    [{ present: 1, absent: 2, excused: 0 }, 33],
    [{ present: 1, absent: 1, excused: 0 }, 50],
    [{ present: 3, absent: 0, excused: 0 }, 100],
    [{ present: 0, absent: 4, excused: 0 }, 0],
    [{ present: 0, absent: 4, excused: 2 }, 0],
  ])("%j → %i%%", (counts, expected) => {
    expect(attendanceRate(counts)).toBe(expected);
  });

  it.each([
    [{ present: 1, absent: 7, excused: 0 }, 13],
    [{ present: 7, absent: 1, excused: 0 }, 88],
    [{ present: 1, absent: 199, excused: 0 }, 1],
    [{ present: 199, absent: 1, excused: 0 }, 100],
  ])("arredonda meio para cima (Math.round): %j → %i%%", (counts, expected) => {
    expect(attendanceRate(counts)).toBe(expected);
  });

  it("sempre devolve um inteiro de 0 a 100", () => {
    for (let present = 0; present <= 40; present++) {
      for (let absent = 0; absent <= 40; absent++) {
        const rate = attendanceRate({ present, absent, excused: 1 });
        if (present + absent === 0) {
          expect(rate).toBeNull();
          continue;
        }
        expect(Number.isInteger(rate)).toBe(true);
        expect(rate).toBeGreaterThanOrEqual(0);
        expect(rate).toBeLessThanOrEqual(100);
      }
    }
  });

  // Cenários do plano: as contagens chegam de student_attendance_summary, que soma só aulas
  // não canceladas. As faltas viram registro quando a chamada é fechada, e só para quem estava
  // matriculado na data; o avulso entra como presença.
  type Mark = {
    session: "open" | "closed" | "cancelled";
    status: "present" | "absent" | "excused";
  };
  function summarize(marks: Mark[]) {
    const counted = marks.filter((mark) => mark.session !== "cancelled");
    const count = (status: Mark["status"]) =>
      counted.filter((mark) => mark.status === status).length;
    return { present: count("present"), absent: count("absent"), excused: count("excused") };
  }

  it("aula cancelada nunca conta, nem a favor nem contra", () => {
    const marks: Mark[] = [
      { session: "closed", status: "present" },
      { session: "closed", status: "absent" },
      { session: "cancelled", status: "present" },
      { session: "cancelled", status: "absent" },
    ];
    expect(attendanceRate(summarize(marks))).toBe(50);
  });

  it("matrícula no meio do período: as aulas de antes não têm registro e não contam", () => {
    // 8 aulas no período, o aluno entrou na turma antes da 5ª: só 4 registros (3 presenças e 1 falta).
    const marks: Mark[] = [
      { session: "closed", status: "present" },
      { session: "closed", status: "present" },
      { session: "closed", status: "absent" },
      { session: "closed", status: "present" },
    ];
    expect(attendanceRate(summarize(marks))).toBe(75);
  });

  it("presença avulsa (drop-in) conta como presença; chamada ainda aberta conta o que já foi marcado", () => {
    const marks: Mark[] = [
      { session: "closed", status: "present" },
      { session: "closed", status: "absent" },
      { session: "closed", status: "present" }, // avulso, em outra turma
      { session: "open", status: "present" },
    ];
    expect(attendanceRate(summarize(marks))).toBe(75);
  });

  it("recusa contagem negativa, fracionada ou que não é número", () => {
    for (const counts of [
      { present: -1, absent: 0, excused: 0 },
      { present: 1, absent: 1.5, excused: 0 },
      { present: 1, absent: 0, excused: -2 },
      { present: Number.NaN, absent: 0, excused: 0 },
    ]) {
      expect(() => attendanceRate(counts)).toThrow(RangeError);
    }
  });
});

describe("isOutsideAgeRange (só aviso, D-S3-6)", () => {
  const today = "2026-12-18";

  it("turma sem faixa etária nunca avisa", () => {
    expect(isOutsideAgeRange("2023-01-01", today, null, null)).toBe(false);
    expect(isOutsideAgeRange("1950-01-01", today, null, null)).toBe(false);
  });

  it.each([
    ["faz 6 anos hoje", "2020-12-18", false],
    ["faz 6 anos amanhã (ainda tem 5)", "2020-12-19", true],
    ["tem 11 anos (faz 12 amanhã)", "2014-12-19", false],
    ["faz 12 anos hoje", "2014-12-18", true],
    ["tem 8 anos", "2018-06-10", false],
  ])("turma de 6 a 11 anos, aluno que %s → %s", (_case, birthDate, expected) => {
    expect(isOutsideAgeRange(birthDate, today, 6, 11)).toBe(expected);
  });

  it.each([
    ["faz 16 anos hoje", "2010-12-18", false],
    ["faz 16 anos amanhã", "2010-12-19", true],
    ["tem 70 anos", "1956-03-01", false],
  ])("turma a partir de 16 anos, aluno que %s → %s", (_case, birthDate, expected) => {
    expect(isOutsideAgeRange(birthDate, today, 16, null)).toBe(expected);
  });

  it.each([
    ["tem 4 anos", "2022-01-01", false],
    ["faz 5 anos hoje", "2021-12-18", false],
    ["faz 6 anos hoje", "2020-12-18", true],
  ])("turma até 5 anos, aluno que %s → %s", (_case, birthDate, expected) => {
    expect(isOutsideAgeRange(birthDate, today, null, 5)).toBe(expected);
  });

  it("faixa de um ano só (mínimo = máximo)", () => {
    expect(isOutsideAgeRange("2016-12-18", today, 10, 10)).toBe(false);
    expect(isOutsideAgeRange("2016-12-19", today, 10, 10)).toBe(true);
    expect(isOutsideAgeRange("2015-12-18", today, 10, 10)).toBe(true);
  });

  it("quem nasceu em 29/02 completa a idade em 01/03 nos anos não bissextos", () => {
    expect(isOutsideAgeRange("2008-02-29", "2026-02-28", 18, null)).toBe(true);
    expect(isOutsideAgeRange("2008-02-29", "2026-03-01", 18, null)).toBe(false);
  });
});

describe("formatAgeRange", () => {
  it.each([
    [6, 11, "6 a 11 anos"],
    [16, null, "A partir de 16 anos"],
    [null, 5, "Até 5 anos"],
    [10, 10, "10 anos"],
    [1, 1, "1 ano"],
    [0, 1, "0 a 1 ano"],
    [null, 1, "Até 1 ano"],
    [1, null, "A partir de 1 ano"],
    [0, 0, "0 anos"],
  ] as const)("(%j, %j) → %j", (min, max, expected) => {
    expect(formatAgeRange(min, max)).toBe(expected);
  });

  it("sem faixa não há rótulo", () => {
    expect(formatAgeRange(null, null)).toBeNull();
  });
});
