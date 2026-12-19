import { describe, expect, it } from "vitest";

import {
  attendancePayload,
  openSessionArgs,
  recordAttendanceArgs,
  saveClassArgs,
  schedulesPayload,
} from "@/lib/classes/payloads";
import {
  attendanceEntriesSchema,
  classSchema,
  openSessionSchema,
  recordAttendanceSchema,
} from "@/lib/validations/classes";

// As RPCs recusam qualquer chave a mais nos itens JSON (invalid_schedule, invalid_attendance):
// os testes passam pelo mesmo caminho das Server Actions (texto do formulário → Zod → payload).

const ACADEMY = "d0000000-0000-4000-8000-000000000001";
const CLASS = "aaaaaaaa-0000-4000-8000-000000000001";
const SCHEDULE = "bbbbbbbb-0000-4000-8000-000000000001";
const INSTRUCTOR = "cccccccc-0000-4000-8000-000000000001";
const SESSION = "dddddddd-0000-4000-8000-000000000001";
const STUDENT_1 = "eeeeeeee-0000-4000-8000-000000000001";
const STUDENT_2 = "eeeeeeee-0000-4000-8000-000000000002";

// Mesmos padrões que save_class e record_attendance conferem no banco.
const DB_WEEKDAY = /^[0-6]$/;
const DB_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DB_DURATION = /^[0-9]{1,3}$/;

function classForm(schedules: unknown, over: Record<string, string> = {}) {
  return {
    name: "  Adulto — Fundamentos ",
    audience: "adults",
    minAge: "16",
    maxAge: "",
    defaultInstructorId: INSTRUCTOR,
    capacity: "",
    schedules: JSON.stringify(schedules),
    ...over,
  };
}

describe("grade (save_class.p_schedules)", () => {
  it("cada item tem exatamente weekday, starts_at e duration_minutes, com os tipos do banco", () => {
    const d = classSchema.parse(
      classForm([
        // Chaves a mais (id da linha do formulário, active) somem; números chegam como texto.
        { weekday: "1", startsAt: "19:00:00", durationMinutes: "90", id: "x", active: true },
        { weekday: 3, startsAt: "07:05", durationMinutes: 60 },
      ]),
    );
    const payload = schedulesPayload(d.schedules);
    expect(payload).toEqual([
      { weekday: 1, starts_at: "19:00", duration_minutes: 90 },
      { weekday: 3, starts_at: "07:05", duration_minutes: 60 },
    ]);
    for (const item of payload) {
      expect(Object.keys(item)).toEqual(["weekday", "starts_at", "duration_minutes"]);
      // jsonb_typeof = number / string, e o texto de cada valor como o banco lê (->>).
      expect(typeof item.weekday).toBe("number");
      expect(typeof item.duration_minutes).toBe("number");
      expect(String(item.weekday)).toMatch(DB_WEEKDAY);
      expect(item.starts_at).toMatch(DB_TIME);
      expect(String(item.duration_minutes)).toMatch(DB_DURATION);
    }
    // O JSON que vai para o PostgREST.
    expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
  });

  it("grade vazia continua sendo uma lista (desativa todos os horários de propósito)", () => {
    expect(schedulesPayload(classSchema.parse(classForm([])).schedules)).toEqual([]);
  });
});

describe("saveClassArgs", () => {
  it("cria com p_class_id nulo, nome aparado e opcionais vazios como null", () => {
    const d = classSchema.parse(
      classForm([{ weekday: 5, startsAt: "19:00", durationMinutes: 90 }]),
    );
    expect(saveClassArgs(ACADEMY, null, d)).toEqual({
      p_academy_id: ACADEMY,
      p_class_id: null,
      p_name: "Adulto — Fundamentos",
      p_audience: "adults",
      p_min_age: 16,
      p_max_age: null,
      p_default_instructor_id: INSTRUCTOR,
      p_capacity: null,
      p_schedules: [{ weekday: 5, starts_at: "19:00", duration_minutes: 90 }],
    });
  });

  it("edita com o id da turma; sem professor padrão vai null", () => {
    const d = classSchema.parse(
      classForm([], { defaultInstructorId: "", capacity: "30", maxAge: "40" }),
    );
    const args = saveClassArgs(ACADEMY, CLASS, d);
    expect(args.p_class_id).toBe(CLASS);
    expect(args.p_default_instructor_id).toBeNull();
    expect(args.p_capacity).toBe(30);
    expect(args.p_max_age).toBe(40);
    expect(Object.keys(args).sort()).toEqual(
      [
        "p_academy_id",
        "p_audience",
        "p_capacity",
        "p_class_id",
        "p_default_instructor_id",
        "p_max_age",
        "p_min_age",
        "p_name",
        "p_schedules",
      ].sort(),
    );
  });
});

describe("open_session", () => {
  it("horário da grade: hora e duração vão nulas (a RPC usa as da grade)", () => {
    const d = openSessionSchema.parse({
      classId: CLASS,
      scheduleId: SCHEDULE,
      sessionDate: "2026-12-18",
      startTime: "08:00",
      durationMinutes: "45",
    });
    expect(openSessionArgs(d)).toEqual({
      p_class_id: CLASS,
      p_schedule_id: SCHEDULE,
      p_session_date: "2026-12-18",
      p_start_time: null,
      p_duration_minutes: null,
    });
  });

  it("aula extra: sem horário da grade, com hora e duração do formulário", () => {
    const d = openSessionSchema.parse({
      classId: CLASS,
      scheduleId: "",
      sessionDate: "2026-12-18",
      startTime: "10:30:00",
      durationMinutes: "60",
    });
    expect(openSessionArgs(d)).toEqual({
      p_class_id: CLASS,
      p_schedule_id: null,
      p_session_date: "2026-12-18",
      p_start_time: "10:30",
      p_duration_minutes: 60,
    });
  });
});

describe("chamada (record_attendance.p_entries)", () => {
  it("cada item tem exatamente student_id e status; nunca drop_in", () => {
    const entries = attendanceEntriesSchema.parse([
      { studentId: STUDENT_1.toUpperCase(), status: "present", dropIn: true },
      { studentId: STUDENT_2, status: null },
    ]);
    const payload = attendancePayload(entries);
    expect(payload).toEqual([
      { student_id: STUDENT_1, status: "present" },
      { student_id: STUDENT_2, status: null },
    ]);
    for (const item of payload) expect(Object.keys(item)).toEqual(["student_id", "status"]);
    // status null vira null em JSON (apaga a marcação), não some.
    expect(JSON.stringify(payload[1])).toBe(`{"student_id":"${STUDENT_2}","status":null}`);
  });

  it("recordAttendanceArgs monta a chamada da RPC a partir do schema da ação", () => {
    const d = recordAttendanceSchema.parse({
      sessionId: SESSION,
      entries: [{ studentId: STUDENT_1, status: "excused" }],
    });
    expect(recordAttendanceArgs(d.sessionId, d.entries)).toEqual({
      p_session_id: SESSION,
      p_entries: [{ student_id: STUDENT_1, status: "excused" }],
    });
  });
});
