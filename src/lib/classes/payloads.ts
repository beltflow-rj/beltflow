import type { AttendanceStatus } from "@/lib/classes/domain";
import { sqlNullable } from "@/lib/forms";
import type {
  AttendanceEntry,
  ClassData,
  OpenSessionData,
  ScheduleData,
} from "@/lib/validations/classes";
import type { Database } from "@/types/database";

// Saída dos schemas Zod (camelCase) → argumentos das RPCs, chave por chave. As RPCs recusam
// qualquer chave a mais nos itens JSON (invalid_schedule, invalid_attendance), então cada item é
// montado de novo aqui, nunca copiado com spread. drop_in nunca é enviado: o banco calcula.
// Testado em tests/unit/classes-payloads.test.ts.

type RpcArgs<Name extends keyof Database["public"]["Functions"]> =
  Database["public"]["Functions"][Name]["Args"];

/** Item de save_class.p_schedules: exatamente estas três chaves. */
export type SchedulePayload = { weekday: number; starts_at: string; duration_minutes: number };

/** Item de record_attendance.p_entries: exatamente estas duas chaves. */
export type AttendancePayload = {
  student_id: string;
  status: AttendanceStatus | null;
  tab_id?: string;
  seq?: number;
};

export function schedulesPayload(schedules: readonly ScheduleData[]): SchedulePayload[] {
  return schedules.map((s) => ({
    weekday: s.weekday,
    starts_at: s.startsAt,
    duration_minutes: s.durationMinutes,
  }));
}

export function attendancePayload(entries: readonly AttendanceEntry[]): AttendancePayload[] {
  return entries.map((e) =>
    e.tabId !== undefined && e.seq !== undefined
      ? {
          student_id: e.studentId.toLowerCase(),
          status: e.status,
          tab_id: e.tabId.toLowerCase(),
          seq: e.seq,
        }
      : { student_id: e.studentId.toLowerCase(), status: e.status },
  );
}

/** save_class: cria quando `classId` é null, senão edita. A academia vem do servidor. */
export function saveClassArgs(
  academyId: string,
  classId: string | null,
  d: ClassData,
): RpcArgs<"save_class"> {
  return {
    p_academy_id: academyId,
    p_class_id: sqlNullable(classId),
    p_name: d.name,
    p_audience: d.audience,
    p_min_age: sqlNullable(d.minAge),
    p_max_age: sqlNullable(d.maxAge),
    p_default_instructor_id: sqlNullable(d.defaultInstructorId),
    p_capacity: sqlNullable(d.capacity),
    p_schedules: schedulesPayload(d.schedules),
  };
}

/**
 * open_session. Com horário da grade, a RPC usa a hora e a duração dele: hora e duração vão
 * nulas. Na aula extra (sem horário da grade), vão as do formulário (o schema exige as duas).
 */
export function openSessionArgs(d: OpenSessionData): RpcArgs<"open_session"> {
  const fromSchedule = d.scheduleId !== null;
  return {
    p_class_id: d.classId,
    p_schedule_id: sqlNullable(d.scheduleId),
    p_session_date: d.sessionDate,
    p_start_time: sqlNullable(fromSchedule ? null : d.startTime),
    p_duration_minutes: sqlNullable(fromSchedule ? null : d.durationMinutes),
  };
}

export function recordAttendanceArgs(
  sessionId: string,
  entries: readonly AttendanceEntry[],
): RpcArgs<"record_attendance"> {
  return { p_session_id: sessionId, p_entries: attendancePayload(entries) };
}
