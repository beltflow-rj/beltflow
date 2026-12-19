import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
  ATTENDANCE_STATUSES,
  CLASS_AUDIENCES,
  CORRECTION_WINDOW_HOURS,
  WEEKDAYS,
} from "@/lib/classes/domain";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { validationError } from "@/lib/forms";
import {
  attendanceEntriesSchema,
  attendanceEntrySchema,
  cancelSessionSchema,
  CLASS_LIMITS,
  classSchema,
  enrollmentSchema,
  MIN_SESSION_DATE,
  openSessionSchema,
  recordAttendanceSchema,
  scheduleSchema,
  schedulesSchema,
  sessionInstructorSchema,
} from "@/lib/validations/classes";
import { studentSchema } from "@/lib/validations/students";

// Formulários mandam texto (formValues troca campo ausente por ""); a grade vai em JSON num
// campo oculto. O React Hook Form e a tela da chamada mandam arrays de verdade. Os casos abaixo
// cobrem os dois jeitos.

type Values = Record<string, string>;

/** Erros por campo exatamente como a Server Action devolve ao formulário. */
function errorsOf(schema: z.ZodType, values: Values): Record<string, string[] | undefined> {
  const result = schema.safeParse(values);
  if (result.success) return {};
  return validationError(result.error, values).fieldErrors ?? {};
}

/** Problemas com o caminho completo ("schedules.1.startsAt"), como o React Hook Form vê. */
function issuesOf(schema: z.ZodType, input: unknown): [string, string][] {
  const result = schema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((issue) => [issue.path.join("."), issue.message]);
}

/** Dados validados; falha com as mensagens do Zod para facilitar o diagnóstico. */
function dataOf<T>(result: { success: boolean; data?: T; error?: { issues: unknown } }): T {
  if (!result.success) throw new Error(`Esperava sucesso: ${JSON.stringify(result.error?.issues)}`);
  return result.data as T;
}

const CLASS_ID = "3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61";
const SCHEDULE_ID = "6a0b1c2d-3e4f-4a5b-9c6d-7e8f9a0b1c2d";
const SESSION_ID = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const INSTRUCTOR_ID = "7d8e9f0a-1b2c-4d3e-a4f5-6a7b8c9d0e1f";
/** Ids de aluno válidos e previsíveis (uuid versão 4). */
const studentId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const TIME_MESSAGE = "Horário inválido.";
const TIME_REQUIRED_MESSAGE = "Informe o horário de início.";
const DURATION_MESSAGE = "Informe a duração, de 15 a 300 minutos.";
const NAME_MESSAGE = "Informe o nome da turma (pelo menos 2 caracteres).";

const slot = (weekday: number | string, startsAt: string, durationMinutes: number | string) => ({
  weekday,
  startsAt,
  durationMinutes,
});
const json = (value: unknown) => JSON.stringify(value);

const baseClass: Values = {
  name: "Adulto — Fundamentos",
  audience: "adults",
  minAge: "",
  maxAge: "",
  defaultInstructorId: "",
  capacity: "",
  schedules: "[]",
};

describe("CLASS_LIMITS (limites dos CHECKs e das RPCs)", () => {
  it("são os números do contrato da sprint", () => {
    expect(CLASS_LIMITS).toEqual({
      nameMin: 2,
      nameMax: 80,
      ageMin: 0,
      ageMax: 99,
      capacityMin: 1,
      capacityMax: 500,
      durationMin: 15,
      durationMax: 300,
      schedulesMax: 28,
      attendanceEntriesMax: 300,
      cancelReasonMin: 3,
      cancelReasonMax: 300,
    });
  });

  it("os enums dos schemas são os do domínio (e do SQL), na mesma ordem", () => {
    expect(classSchema.shape.audience.options).toEqual([...CLASS_AUDIENCES]);
    expect(attendanceEntrySchema.shape.status.unwrap().options).toEqual([...ATTENDANCE_STATUSES]);
  });
});

describe("classSchema: turma válida", () => {
  it("aceita o mínimo, com grade vazia, e transforma os opcionais vazios em null", () => {
    expect(dataOf(classSchema.safeParse(baseClass))).toEqual({
      name: "Adulto — Fundamentos",
      audience: "adults",
      minAge: null,
      maxAge: null,
      defaultInstructorId: null,
      capacity: null,
      schedules: [],
    });
  });

  it("aceita a turma completa, com a grade em JSON (campo oculto do formulário)", () => {
    const data = dataOf(
      classSchema.safeParse({
        ...baseClass,
        name: "  Kids — 6 a 11 anos  ",
        audience: "kids",
        minAge: "6",
        maxAge: "11",
        defaultInstructorId: INSTRUCTOR_ID,
        capacity: "30",
        schedules: json([slot(2, "17:30", 60), slot(4, "17:30", 60)]),
      }),
    );
    expect(data).toEqual({
      name: "Kids — 6 a 11 anos",
      audience: "kids",
      minAge: 6,
      maxAge: 11,
      defaultInstructorId: INSTRUCTOR_ID,
      capacity: 30,
      schedules: [
        { weekday: 2, startsAt: "17:30", durationMinutes: 60 },
        { weekday: 4, startsAt: "17:30", durationMinutes: 60 },
      ],
    });
  });

  it("aceita a grade como array de texto (React Hook Form) e devolve números", () => {
    const data = dataOf(
      classSchema.safeParse({ ...baseClass, schedules: [slot("1", "19:00", "90")] }),
    );
    expect(data.schedules).toEqual([{ weekday: 1, startsAt: "19:00", durationMinutes: 90 }]);
  });

  it("aceita idades e capacidade como número (chamada direta, sem formulário)", () => {
    const data = dataOf(
      classSchema.safeParse({ ...baseClass, minAge: 16, maxAge: 99, capacity: 500 }),
    );
    expect([data.minAge, data.maxAge, data.capacity]).toEqual([16, 99, 500]);
  });

  it.each(CLASS_AUDIENCES)("aceita o público %s", (audience) => {
    expect(classSchema.safeParse({ ...baseClass, audience }).success).toBe(true);
  });
});

describe("classSchema: nome (CHECK classes_name_length)", () => {
  it.each(["", "A", "   A   ", "     "])("recusa %j", (name) => {
    expect(errorsOf(classSchema, { ...baseClass, name })).toEqual({ name: [NAME_MESSAGE] });
  });

  it("aceita de 2 a 80 caracteres, contados depois de tirar os espaços", () => {
    expect(classSchema.safeParse({ ...baseClass, name: "BJ" }).success).toBe(true);
    expect(classSchema.safeParse({ ...baseClass, name: "a".repeat(80) }).success).toBe(true);
    expect(classSchema.safeParse({ ...baseClass, name: `  ${"a".repeat(80)}  ` }).success).toBe(
      true,
    );
    expect(errorsOf(classSchema, { ...baseClass, name: "a".repeat(81) })).toEqual({
      name: ["Nome muito longo (até 80 caracteres)."],
    });
  });

  it("conta caracteres como o char_length do Postgres (um emoji conta 1)", () => {
    const emoji = "\u{1F94B}";
    expect(errorsOf(classSchema, { ...baseClass, name: emoji })).toEqual({ name: [NAME_MESSAGE] });
    expect(classSchema.safeParse({ ...baseClass, name: emoji.repeat(2) }).success).toBe(true);
    expect(classSchema.safeParse({ ...baseClass, name: emoji.repeat(80) }).success).toBe(true);
    expect(errorsOf(classSchema, { ...baseClass, name: emoji.repeat(81) })).toEqual({
      name: ["Nome muito longo (até 80 caracteres)."],
    });
  });
});

describe("classSchema: público, idades, professor e capacidade", () => {
  it.each(["", "teens", "Adults"])("recusa o público %j", (audience) => {
    expect(errorsOf(classSchema, { ...baseClass, audience })).toEqual({
      audience: ["Escolha o público da turma."],
    });
  });

  it("idades de 0 a 99 (CHECKs classes_min_age_range e classes_max_age_range)", () => {
    expect(classSchema.safeParse({ ...baseClass, minAge: "0", maxAge: "99" }).success).toBe(true);
    for (const age of ["-1", "100", "2.5", "abc", "1e1", "6 anos"]) {
      expect(errorsOf(classSchema, { ...baseClass, minAge: age }), age).toEqual({
        minAge: ["Idade mínima de 0 a 99 anos."],
      });
      expect(errorsOf(classSchema, { ...baseClass, maxAge: age }), age).toEqual({
        maxAge: ["Idade máxima de 0 a 99 anos."],
      });
    }
  });

  it("só mínima, só máxima ou as duas iguais", () => {
    expect(dataOf(classSchema.safeParse({ ...baseClass, minAge: "16" })).minAge).toBe(16);
    expect(dataOf(classSchema.safeParse({ ...baseClass, maxAge: " 5 " })).maxAge).toBe(5);
    expect(classSchema.safeParse({ ...baseClass, minAge: "10", maxAge: "10" }).success).toBe(true);
  });

  it("idade mínima maior que a máxima (CHECK classes_age_order)", () => {
    expect(errorsOf(classSchema, { ...baseClass, minAge: "12", maxAge: "6" })).toEqual({
      maxAge: ["A idade máxima não pode ser menor que a mínima."],
    });
  });

  it("idade inválida não soma a mensagem de ordem", () => {
    expect(errorsOf(classSchema, { ...baseClass, minAge: "abc", maxAge: "5" })).toEqual({
      minAge: ["Idade mínima de 0 a 99 anos."],
    });
    expect(errorsOf(classSchema, { ...baseClass, minAge: "100", maxAge: "5" })).toEqual({
      minAge: ["Idade mínima de 0 a 99 anos."],
    });
  });

  it("a regra de ordem aparece junto com os erros de outros campos", () => {
    expect(errorsOf(classSchema, { ...baseClass, name: "A", minAge: "10", maxAge: "5" })).toEqual({
      name: [NAME_MESSAGE],
      maxAge: ["A idade máxima não pode ser menor que a mínima."],
    });
  });

  it("professor padrão: uuid ou nenhum", () => {
    expect(
      dataOf(classSchema.safeParse({ ...baseClass, defaultInstructorId: INSTRUCTOR_ID }))
        .defaultInstructorId,
    ).toBe(INSTRUCTOR_ID);
    expect(dataOf(classSchema.safeParse(baseClass)).defaultInstructorId).toBeNull();
    expect(errorsOf(classSchema, { ...baseClass, defaultInstructorId: "abc" })).toEqual({
      defaultInstructorId: ["Professor inválido."],
    });
  });

  it("capacidade opcional de 1 a 500, só informativa (D-S3-8)", () => {
    expect(dataOf(classSchema.safeParse({ ...baseClass, capacity: "1" })).capacity).toBe(1);
    expect(dataOf(classSchema.safeParse({ ...baseClass, capacity: "500" })).capacity).toBe(500);
    for (const capacity of ["0", "501", "-5", "abc", "10.5"]) {
      expect(errorsOf(classSchema, { ...baseClass, capacity }), capacity).toEqual({
        capacity: ["Capacidade de 1 a 500 alunos."],
      });
    }
  });
});

describe("schedulesSchema (grade semanal de save_class)", () => {
  it("devolve dia e duração como número e o horário como HH:MM", () => {
    expect(dataOf(schedulesSchema.safeParse([slot(1, "19:00:00", "90")]))).toEqual([
      { weekday: 1, startsAt: "19:00", durationMinutes: 90 },
    ]);
  });

  it("grade vazia é válida (turma só com aulas extras)", () => {
    expect(dataOf(schedulesSchema.safeParse([]))).toEqual([]);
    expect(dataOf(schedulesSchema.safeParse("[]"))).toEqual([]);
  });

  it.each(["00:00", "23:59", "07:00", " 19:30 ", "06:00:00"])("aceita o horário %j", (time) => {
    expect(schedulesSchema.safeParse([slot(1, time, 60)]).success).toBe(true);
  });

  it.each(["24:00", "23:60", "7:00", "19h00", "19:00:30", "1900", "-01:00"])(
    "recusa o horário %j",
    (time) => {
      expect(issuesOf(schedulesSchema, [slot(1, time, 60)])).toEqual([
        ["0.startsAt", TIME_MESSAGE],
      ]);
    },
  );

  it.each(["", "  "])("horário vazio (%j) pede o início, sem falar em formato", (time) => {
    expect(issuesOf(schedulesSchema, [slot(1, time, 60)])).toEqual([
      ["0.startsAt", TIME_REQUIRED_MESSAGE],
    ]);
  });

  it.each([0, 6, "0", "6"])("aceita o dia %j", (weekday) => {
    expect(schedulesSchema.safeParse([slot(weekday, "19:00", 60)]).success).toBe(true);
  });

  it.each([7, -1, 1.5, "", "abc", "1.0", "7"])("recusa o dia %j", (weekday) => {
    expect(issuesOf(schedulesSchema, [slot(weekday, "19:00", 60)])).toEqual([
      ["0.weekday", "Escolha o dia da semana."],
    ]);
  });

  it.each([15, 300, "15", "300"])("aceita a duração %j", (minutes) => {
    expect(schedulesSchema.safeParse([slot(1, "19:00", minutes)]).success).toBe(true);
  });

  it.each([14, 301, 0, 90.5, "", "abc", "1e2", "-60"])("recusa a duração %j", (minutes) => {
    expect(issuesOf(schedulesSchema, [slot(1, "19:00", minutes)])).toEqual([
      ["0.durationMinutes", DURATION_MESSAGE],
    ]);
  });

  it("mesmo dia e horário duas vezes aponta a repetição", () => {
    expect(issuesOf(schedulesSchema, [slot(1, "19:00", 90), slot(1, "19:00", 60)])).toEqual([
      ["1.startsAt", "Segunda-feira às 19:00 aparece duas vezes na grade. Remova a repetição."],
    ]);
  });

  it("compara o horário já normalizado: 19:00 e 19:00:00 são o mesmo", () => {
    expect(issuesOf(schedulesSchema, [slot(3, "19:00", 90), slot("3", "19:00:00", 90)])).toEqual([
      ["1.startsAt", "Quarta-feira às 19:00 aparece duas vezes na grade. Remova a repetição."],
    ]);
  });

  it("cada repetição a mais é apontada no próprio item", () => {
    const issues = issuesOf(schedulesSchema, [
      slot(0, "07:00", 60),
      slot(0, "07:00", 60),
      slot(0, "07:00", 60),
    ]);
    expect(issues.map(([path]) => path)).toEqual(["1.startsAt", "2.startsAt"]);
  });

  it("mesmo horário em dias diferentes, ou horários diferentes no mesmo dia, pode", () => {
    expect(
      schedulesSchema.safeParse([slot(1, "19:00", 90), slot(3, "19:00", 90), slot(5, "19:00", 90)])
        .success,
    ).toBe(true);
    expect(schedulesSchema.safeParse([slot(1, "07:00", 60), slot(1, "19:00", 90)]).success).toBe(
      true,
    );
  });

  it("horário inválido não soma a mensagem de repetição", () => {
    expect(issuesOf(schedulesSchema, [slot(1, "24:00", 60), slot(1, "24:00", 60)])).toEqual([
      ["0.startsAt", TIME_MESSAGE],
      ["1.startsAt", TIME_MESSAGE],
    ]);
  });

  // 7 dias × 5 horários = 35 horários diferentes.
  const fullWeek = WEEKDAYS.flatMap((weekday) =>
    ["06:00", "07:00", "12:00", "19:00", "20:30"].map((time) => slot(weekday, time, 60)),
  );

  it("até 28 horários", () => {
    expect(schedulesSchema.safeParse(fullWeek.slice(0, 28)).success).toBe(true);
  });

  it("29 horários é demais", () => {
    expect(issuesOf(schedulesSchema, fullWeek.slice(0, 29))).toEqual([
      ["", "A grade pode ter até 28 horários."],
    ]);
  });

  const SCHEDULE_LIST_MESSAGE = translateDbError({ message: "invalid_schedule" });

  it.each([
    ["texto vazio", ""],
    ["JSON quebrado", "[{"],
    ["null", "null"],
    ["objeto", '{"weekday": 1}'],
    ["texto", '"segunda"'],
    ["texto longo em JSON (não passa pelas regras de tamanho)", json("a".repeat(40))],
    ["campo ausente", undefined],
  ])("recusa a grade em formato errado (%s) com a mensagem do banco", (_case, value) => {
    expect(issuesOf(schedulesSchema, value)).toEqual([["", SCHEDULE_LIST_MESSAGE]]);
  });

  it("nunca transforma texto vazio em grade vazia (save_class apagaria a grade inteira)", () => {
    expect(schedulesSchema.safeParse("").success).toBe(false);
    expect(classSchema.safeParse({ ...baseClass, schedules: "" }).success).toBe(false);
  });

  it("item que não é objeto também usa a mensagem da grade", () => {
    expect(issuesOf(schedulesSchema, [1])).toEqual([["0", SCHEDULE_LIST_MESSAGE]]);
  });

  it("no formulário, os erros da grade aparecem no campo schedules", () => {
    expect(
      errorsOf(classSchema, {
        ...baseClass,
        schedules: json([slot(1, "19:00", 90), slot(1, "19:00", 90)]),
      }),
    ).toEqual({
      schedules: ["Segunda-feira às 19:00 aparece duas vezes na grade. Remova a repetição."],
    });
    expect(
      errorsOf(classSchema, { ...baseClass, schedules: json([slot(9, "19:00", 90)]) }),
    ).toEqual({ schedules: ["Escolha o dia da semana."] });
  });

  it("scheduleSchema valida um horário sozinho (linha da grade)", () => {
    expect(dataOf(scheduleSchema.safeParse(slot("5", "06:30", "45")))).toEqual({
      weekday: 5,
      startsAt: "06:30",
      durationMinutes: 45,
    });
  });
});

describe("enrollmentSchema (enroll_student e unenroll_student)", () => {
  const valid = { classId: CLASS_ID, studentId: studentId(1) };

  it("aceita turma e aluno", () => {
    expect(dataOf(enrollmentSchema.safeParse(valid))).toEqual(valid);
  });

  it("recusa ids inválidos com mensagem em português", () => {
    expect(errorsOf(enrollmentSchema, { ...valid, classId: "abc" })).toEqual({
      classId: ["Turma inválida."],
    });
    // Select sem turma escolhida: pede a escolha, não fala em "inválida".
    expect(errorsOf(enrollmentSchema, { ...valid, classId: "" })).toEqual({
      classId: ["Escolha a turma."],
    });
    expect(errorsOf(enrollmentSchema, { ...valid, studentId: "" })).toEqual({
      studentId: ["Aluno inválido."],
    });
    expect(errorsOf(enrollmentSchema, {})).toEqual({
      classId: ["Turma inválida."],
      studentId: ["Aluno inválido."],
    });
  });
});

describe("openSessionSchema (open_session)", () => {
  const fromSchedule: Values = {
    classId: CLASS_ID,
    scheduleId: SCHEDULE_ID,
    sessionDate: "2026-12-18",
    startTime: "",
    durationMinutes: "",
  };
  const extra: Values = {
    ...fromSchedule,
    scheduleId: "",
    startTime: "06:30",
    durationMinutes: "60",
  };

  it("aula da grade: hora e duração vêm do horário", () => {
    expect(dataOf(openSessionSchema.safeParse(fromSchedule))).toEqual({
      classId: CLASS_ID,
      scheduleId: SCHEDULE_ID,
      sessionDate: "2026-12-18",
      startTime: null,
      durationMinutes: null,
    });
  });

  it("aula extra: sem horário da grade, com hora e duração", () => {
    expect(dataOf(openSessionSchema.safeParse(extra))).toEqual({
      classId: CLASS_ID,
      scheduleId: null,
      sessionDate: "2026-12-18",
      startTime: "06:30",
      durationMinutes: 60,
    });
  });

  it("aula extra sem turma escolhida pede a turma", () => {
    expect(errorsOf(openSessionSchema, { ...extra, classId: "" })).toEqual({
      classId: ["Escolha a turma."],
    });
    expect(errorsOf(openSessionSchema, { ...extra, classId: "abc" })).toEqual({
      classId: ["Turma inválida."],
    });
  });

  it("aula extra exige hora e duração (invalid_session na RPC)", () => {
    expect(errorsOf(openSessionSchema, { ...extra, startTime: "" })).toEqual({
      startTime: ["Informe o horário da aula extra."],
    });
    expect(errorsOf(openSessionSchema, { ...extra, durationMinutes: "" })).toEqual({
      durationMinutes: ["Informe a duração da aula extra, de 15 a 300 minutos."],
    });
    expect(errorsOf(openSessionSchema, { ...extra, startTime: "", durationMinutes: "" })).toEqual({
      startTime: ["Informe o horário da aula extra."],
      durationMinutes: ["Informe a duração da aula extra, de 15 a 300 minutos."],
    });
  });

  it("aula extra com hora ou duração inválida mostra uma mensagem só por campo", () => {
    expect(errorsOf(openSessionSchema, { ...extra, startTime: "25:00" })).toEqual({
      startTime: [TIME_MESSAGE],
    });
    expect(errorsOf(openSessionSchema, { ...extra, durationMinutes: "abc" })).toEqual({
      durationMinutes: [DURATION_MESSAGE],
    });
  });

  it("duração da aula extra de 15 a 300 minutos (CHECK class_sessions_duration_range)", () => {
    expect(openSessionSchema.safeParse({ ...extra, durationMinutes: "15" }).success).toBe(true);
    expect(openSessionSchema.safeParse({ ...extra, durationMinutes: "300" }).success).toBe(true);
    for (const durationMinutes of ["14", "301"]) {
      expect(errorsOf(openSessionSchema, { ...extra, durationMinutes })).toEqual({
        durationMinutes: [DURATION_MESSAGE],
      });
    }
  });

  it("horário da grade inválido não pede hora nem duração", () => {
    expect(errorsOf(openSessionSchema, { ...fromSchedule, scheduleId: "abc" })).toEqual({
      scheduleId: ["Horário da grade inválido."],
    });
  });

  it("data da aula obrigatória e existente no calendário", () => {
    expect(errorsOf(openSessionSchema, { ...fromSchedule, sessionDate: "" })).toEqual({
      sessionDate: ["Informe a data da aula."],
    });
    const { sessionDate: _omit, ...withoutDate } = fromSchedule;
    expect(errorsOf(openSessionSchema, withoutDate)).toEqual({
      sessionDate: ["Informe a data da aula."],
    });
    for (const sessionDate of ["2026-02-30", "2026-02-29", "18/12/2026", "2026-12-18T19:00"]) {
      expect(errorsOf(openSessionSchema, { ...fromSchedule, sessionDate }), sessionDate).toEqual({
        sessionDate: ["Data inválida."],
      });
    }
    expect(
      openSessionSchema.safeParse({ ...fromSchedule, sessionDate: "2024-02-29" }).success,
    ).toBe(true);
  });

  it("data da aula de 2000 em diante (open_session recusa as anteriores com invalid_session)", () => {
    expect(MIN_SESSION_DATE).toBe("2000-01-01");
    expect(
      openSessionSchema.safeParse({ ...fromSchedule, sessionDate: MIN_SESSION_DATE }).success,
    ).toBe(true);
    for (const sessionDate of ["1999-12-31", "1900-01-01", "0001-01-01"]) {
      expect(errorsOf(openSessionSchema, { ...fromSchedule, sessionDate }), sessionDate).toEqual({
        sessionDate: ["Confira o ano. A data da aula precisa ser de 2000 em diante."],
      });
    }
    // Data impossível antes de 2000: uma mensagem só, a de data inválida.
    expect(errorsOf(openSessionSchema, { ...fromSchedule, sessionDate: "1999-02-30" })).toEqual({
      sessionDate: ["Data inválida."],
    });
  });

  it("usa a mesma regra de data do cadastro de alunos (de 2000 em diante)", () => {
    const student: Values = {
      fullName: "Maria Silva (fictícia)",
      birthDate: "1900-01-01",
      email: "",
      phone: "",
      enrolledOn: "",
      declaredBelt: "",
      declaredDegree: "",
    };
    for (const date of [
      "2024-02-29",
      "2026-02-29",
      "2026-02-30",
      "2026-04-31",
      "2026-13-01",
      "2026-00-10",
      "1900-01-01",
      "2026-12-18",
      "9999-12-31",
      "18/12/2026",
      "2026-1-5",
      "20261218",
      "2026-12-18T10:00",
    ]) {
      const asSession = openSessionSchema.safeParse({ ...fromSchedule, sessionDate: date }).success;
      const asStudent = studentSchema.safeParse({ ...student, enrolledOn: date }).success;
      expect(asSession, date).toBe(asStudent && date >= MIN_SESSION_DATE);
    }
  });
});

describe("recordAttendanceSchema e attendanceEntriesSchema (record_attendance)", () => {
  const ATTENDANCE_LIST_MESSAGE = translateDbError({ message: "invalid_attendance" });
  const entry = (n: number, status: unknown = "present") => ({ studentId: studentId(n), status });

  it("aceita presente, falta, justificada e null (desmarcar apaga o registro)", () => {
    const entries = [entry(1, "present"), entry(2, "absent"), entry(3, "excused"), entry(4, null)];
    expect(dataOf(recordAttendanceSchema.safeParse({ sessionId: SESSION_ID, entries }))).toEqual({
      sessionId: SESSION_ID,
      entries,
    });
  });

  it("aceita as marcações em JSON", () => {
    expect(dataOf(attendanceEntriesSchema.safeParse(json([entry(1), entry(2, "absent")])))).toEqual(
      [entry(1), entry(2, "absent")],
    );
  });

  it.each([
    ["ausente (desmarcar exige null explícito)", {}],
    ["vazia", { status: "" }],
    ["desconhecida", { status: "late" }],
    ["em maiúsculas", { status: "PRESENT" }],
    ["em português", { status: "presente" }],
    ["numérica", { status: 1 }],
  ])("recusa a marcação %s", (_case, value) => {
    expect(issuesOf(attendanceEntriesSchema, [{ studentId: studentId(1), ...value }])).toEqual([
      ["0.status", "Marcação inválida."],
    ]);
  });

  it("o mesmo aluno duas vezes no envio é recusado (PK por aluno e aula)", () => {
    expect(issuesOf(attendanceEntriesSchema, [entry(1), entry(1, "absent")])).toEqual([
      ["1.studentId", "O mesmo aluno aparece duas vezes na chamada."],
    ]);
  });

  it("maiúsculas não escondem a repetição (o uuid do banco é o mesmo)", () => {
    const id = "9b1d2c3e-4f5a-4b6c-8d7e-0f1a2b3c4d5e";
    const entries = [
      { studentId: id, status: "present" },
      { studentId: id.toUpperCase(), status: "absent" },
    ];
    expect(id.toUpperCase()).not.toBe(id);
    expect(issuesOf(attendanceEntriesSchema, entries)).toEqual([
      ["1.studentId", "O mesmo aluno aparece duas vezes na chamada."],
    ]);
  });

  it("id inválido não soma a mensagem de repetição", () => {
    const invalid = { studentId: "abc", status: "present" };
    expect(issuesOf(attendanceEntriesSchema, [invalid, invalid])).toEqual([
      ["0.studentId", "Aluno inválido."],
      ["1.studentId", "Aluno inválido."],
    ]);
  });

  it("de 1 a 300 marcações por envio", () => {
    expect(issuesOf(attendanceEntriesSchema, [])).toEqual([["", "Marque pelo menos um aluno."]]);
    const many = Array.from({ length: 301 }, (_, i) => entry(i + 1));
    expect(attendanceEntriesSchema.safeParse(many.slice(0, 300)).success).toBe(true);
    expect(issuesOf(attendanceEntriesSchema, many)).toEqual([
      ["", "Registre até 300 alunos por vez."],
    ]);
  });

  it.each([
    ["JSON quebrado", "[{"],
    ["texto vazio", ""],
    ["texto longo em JSON (não passa pelas regras de tamanho)", json("a".repeat(400))],
    ["objeto solto", { studentId: studentId(1), status: "present" }],
    ["campo ausente", undefined],
  ])("recusa a lista em formato errado (%s) com a mensagem do banco", (_case, value) => {
    expect(issuesOf(attendanceEntriesSchema, value)).toEqual([["", ATTENDANCE_LIST_MESSAGE]]);
  });

  it("item que não é objeto também usa a mensagem do banco", () => {
    expect(issuesOf(attendanceEntriesSchema, [1])).toEqual([["0", ATTENDANCE_LIST_MESSAGE]]);
  });

  it("o cliente nunca manda drop_in: campos extras são descartados (a RPC calcula o avulso)", () => {
    const data = dataOf(
      attendanceEntriesSchema.safeParse([{ ...entry(1), dropIn: true, drop_in: true }]),
    );
    expect(data).toEqual([entry(1)]);
  });

  it("aula inválida", () => {
    expect(issuesOf(recordAttendanceSchema, { sessionId: "abc", entries: [entry(1)] })).toEqual([
      ["sessionId", "Aula inválida."],
    ]);
  });
});

describe("cancelSessionSchema (cancel_session)", () => {
  const REASON_MESSAGE = "Informe o motivo do cancelamento (de 3 a 300 caracteres).";

  it("aceita o motivo sem os espaços das pontas", () => {
    expect(
      dataOf(cancelSessionSchema.safeParse({ sessionId: SESSION_ID, reason: "  Chuva forte  " })),
    ).toEqual({ sessionId: SESSION_ID, reason: "Chuva forte" });
  });

  it("motivo de 3 a 300 caracteres, contados depois de tirar os espaços", () => {
    const accepts = (reason: string) =>
      cancelSessionSchema.safeParse({ sessionId: SESSION_ID, reason }).success;
    expect(accepts("abc")).toBe(true);
    expect(accepts("a".repeat(300))).toBe(true);
    expect(accepts(`  ${"a".repeat(300)}  `)).toBe(true);
    for (const reason of ["", "ab", "   ab   ", "      "]) {
      expect(errorsOf(cancelSessionSchema, { sessionId: SESSION_ID, reason }), reason).toEqual({
        reason: [REASON_MESSAGE],
      });
    }
    expect(
      errorsOf(cancelSessionSchema, { sessionId: SESSION_ID, reason: "a".repeat(301) }),
    ).toEqual({ reason: ["Motivo muito longo (até 300 caracteres)."] });
  });

  it("conta caracteres como o char_length do Postgres", () => {
    const emoji = "\u{1F327}";
    const accepts = (reason: string) =>
      cancelSessionSchema.safeParse({ sessionId: SESSION_ID, reason }).success;
    expect(accepts(emoji.repeat(3))).toBe(true);
    expect(accepts(emoji.repeat(2))).toBe(false);
  });

  it("motivo ausente e aula inválida", () => {
    expect(errorsOf(cancelSessionSchema, { sessionId: SESSION_ID })).toEqual({
      reason: ["Informe o motivo do cancelamento."],
    });
    expect(errorsOf(cancelSessionSchema, { sessionId: "", reason: "Feriado" })).toEqual({
      sessionId: ["Aula inválida."],
    });
  });

  it("a mensagem do formulário é a mesma da RPC (reason_required)", () => {
    expect(translateDbError({ message: "reason_required" })).toBe(REASON_MESSAGE);
  });
});

describe("sessionInstructorSchema (set_session_instructor)", () => {
  it("professor pelo id", () => {
    expect(
      dataOf(
        sessionInstructorSchema.safeParse({ sessionId: SESSION_ID, instructorId: INSTRUCTOR_ID }),
      ),
    ).toEqual({ sessionId: SESSION_ID, instructorId: INSTRUCTOR_ID });
  });

  it.each([
    ["vazio", { instructorId: "" }],
    ["null", { instructorId: null }],
    ["ausente", {}],
  ])("%s tira o professor da aula (null)", (_case, value) => {
    expect(
      dataOf(sessionInstructorSchema.safeParse({ sessionId: SESSION_ID, ...value })).instructorId,
    ).toBeNull();
  });

  it("recusa ids inválidos", () => {
    expect(
      errorsOf(sessionInstructorSchema, { sessionId: SESSION_ID, instructorId: "abc" }),
    ).toEqual({ instructorId: ["Professor inválido."] });
    expect(errorsOf(sessionInstructorSchema, { sessionId: "abc", instructorId: "" })).toEqual({
      sessionId: ["Aula inválida."],
    });
  });
});

describe("mensagens das exceções da Sprint 03 (src/lib/errors.ts)", () => {
  const keys = [
    "class_archived",
    "class_name_taken",
    "invalid_schedule",
    "student_not_eligible",
    "already_enrolled",
    "not_enrolled",
    "invalid_session",
    "session_in_future",
    "schedule_inactive",
    "schedule_weekday_mismatch",
    "correction_window_expired",
    "session_cancelled",
    "session_closed",
    "session_has_attendance",
    "reason_required",
    "invalid_attendance",
    "invalid_period",
  ];

  it.each(keys)("%s tem mensagem própria em português", (key) => {
    const message = translateDbError({ message: key });
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
    expect(message).toMatch(/^[A-ZÀ-Ú].*\.$/);
  });

  it("as mensagens são todas diferentes entre si", () => {
    const messages = keys.map((key) => translateDbError({ message: key }));
    expect(new Set(messages).size).toBe(keys.length);
  });

  it("o prazo da mensagem é o mesmo do domínio (48 h)", () => {
    expect(translateDbError({ message: "correction_window_expired" })).toContain(
      `${CORRECTION_WINDOW_HOURS} horas`,
    );
  });
});

describe("seq da marcação (SEC-AO-03): mensagem nossa, nunca a padrão do Zod", () => {
  it("valores inválidos de seq", async () => {
    const { attendanceEntrySchema } = await import("@/lib/validations/classes");
    const base = {
      studentId: "11111111-0000-4000-8000-000000000001",
      status: "present",
      tabId: "22222222-0000-4000-8000-000000000002",
    };
    for (const seq of [1e300, 0, 1.5, -1]) {
      const result = attendanceEntrySchema.safeParse({ ...base, seq });
      expect(result.success).toBe(false);
      for (const issue of result.error?.issues ?? [])
        expect(issue.message).not.toMatch(/[Tt]oo|expected|Invalid/);
    }
  });
});
