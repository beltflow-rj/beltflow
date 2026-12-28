import "server-only";

import {
  addDaysIso,
  ATTENDANCE_RATE_DAYS,
  type AttendanceCounts,
  type AttendanceStatus,
  type ClassAudience,
  endTimeHHMM,
  formatTimeHHMM,
  formatTimeInZone,
  isCalendarDate,
  lastNDaysRange,
  msUntil,
  sessionEndsAt,
  type SessionStatus,
  sessionWindowEndsAt,
  todayIn,
  weekdayOf,
} from "@/lib/classes/domain";
import type { DropInCandidate } from "@/lib/classes/results";
import {
  buildRoll,
  inMainRoll,
  type RollCounts,
  type RollReadOnlyReason,
  type RollStudent,
  rollPermissions,
  type StatusChange,
  statusOn,
} from "@/lib/classes/roll";
import { studentSearchTerm } from "@/lib/classes/search";
import {
  type DayScheduleInput,
  type DaySessionInput,
  dayScreenSlots,
  type EmptyDayReason,
  emptyDayReason,
  MISSED_ROLLS_DAYS,
  missedRollSlots,
  type ScreenSlot,
  type SlotAction,
  slotAction,
  type SlotInstructor,
  zonedInstant,
} from "@/lib/classes/slots";
import {
  attendanceCountsBySession,
  type InstructorOption,
  isUuid,
  listInstructorOptions,
  ROLL_STUDENT_STATUSES,
  searchEligibleStudents,
  type SupabaseServerClient,
  toInstructor,
} from "@/lib/data/classes";
import { listNoClassPeriods } from "@/lib/data/days";
import { getAcademySettings } from "@/lib/data/students";
import { isOffSlot, type NoClassPeriod, periodFor } from "@/lib/days/domain";
import { fetchAllRows } from "@/lib/paging";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { isMinor, type StudentStatus } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// DAL das aulas (class_sessions), da chamada (attendance) e da frequência (Sprint 03). Regras:
// - datas e horas no fuso da academia (academy_settings.timezone);
// - o financeiro NUNCA consulta a tabela attendance (o RLS devolveria 0 linhas e a tela
//   mostraria zeros falsos): as contagens só vêm para can.seeAttendanceDetails, e a frequência
//   dele vem só da RPC student_attendance_summary (D-S3-10);
// - academy_id filtrado em toda consulta, além do RLS.

const SLOTS_ERROR = "Falha ao carregar as aulas do dia.";
const OPEN_SESSIONS_ERROR = "Falha ao carregar as chamadas em aberto.";
const MISSED_ROLLS_ERROR = "Falha ao carregar as aulas sem chamada.";
const ROLL_ERROR = "Falha ao carregar a chamada.";
const ATTENDANCE_ERROR = "Falha ao carregar a frequência do aluno.";
const SEARCH_ERROR = "Falha ao buscar alunos.";

/** Quantas aulas a seção "Últimas aulas" da ficha do aluno mostra. */
export const STUDENT_RECENT_ATTENDANCE = 10;

// ---------------------------------------------------------------- tipos

/** Aula do dia na tela "Chamada" e no card "Chamadas de hoje" do início. */
export type DaySlot = ScreenSlot & {
  /** Lista principal da chamada daquela aula (inMainRoll): quem leva falta ao fechar. */
  enrolledCount: number;
  /**
   * Contagens da aula, só para quem vê o detalhe das presenças e só com aula aberta; senão null.
   * markedOfRoll = alunos da lista principal com marcação ("8 de 12 marcados"); present,
   * absent e excused contam todas as marcações (avulso conta como presença).
   */
  counts: { markedOfRoll: number; present: number; absent: number; excused: number } | null;
  /** O que oferecer (ver SlotAction em src/lib/classes/slots.ts). */
  action: SlotAction;
};

/** Aulas de uma data e, quando não há nenhuma, o motivo (para o texto da tela vazia). */
export type DaySlots = {
  slots: DaySlot[];
  /** Os horários que a grade teria, fora de `slots` porque a turma está sem aula no dia (Sprint 19b). */
  off: DaySlot[];
  /** Os registros que tiraram os horários de `off`. */
  offPeriods: NoClassPeriod[];
  /** null quando há aula; "no_class": havia, e todas saíram; senão, por que o dia está vazio (ver emptyDayReason). */
  emptyReason: EmptyDayReason | "no_class" | null;
};

/** Aula ainda aberta de um dia anterior (seção "Chamadas em aberto"). */
export type OpenSessionItem = {
  sessionId: string;
  classId: string;
  className: string;
  sessionDate: string;
  startsAt: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  instructor: SlotInstructor | null;
  /** "continue" (editável), "view" (só leitura) ou "none" (sem acesso à página da chamada). */
  action: Extract<SlotAction, "continue" | "view" | "none">;
};

/** Aula da grade de um dia anterior em que ninguém abriu a chamada (seção "Aulas sem chamada"). */
export type MissedRoll = {
  /** Dia e horário da grade: o mesmo horário volta toda semana. */
  key: string;
  classId: string;
  className: string;
  scheduleId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  /** O horário já saiu da grade (a turma mudou de hora): open_session o recusa, e a aula abre como extra. */
  offGrid: boolean;
  /** "HH:MM" da chamada que a turma já tem neste dia e que pode ser desta mesma aula (ver MissedSlot). */
  maybeDoneAt: string | null;
  /** Professor padrão da turma, se ainda estiver ativo (o que open_session usaria). */
  instructor: SlotInstructor | null;
  /** "open" (abrir a chamada ou dizer que não houve) ou "expired" (professor depois das 72 h). */
  action: Extract<SlotAction, "open" | "expired">;
};

/** Um horário da grade num dia, para "Não houve aula". */
export type ScheduledSlot = {
  className: string;
  /** "HH:MM", a hora da grade. */
  startTime: string;
  durationMinutes: number;
  /** Já saiu da grade (ver MissedRoll). */
  offGrid: boolean;
  /** A aula que já existe para ele nesse dia; null quando ninguém abriu a chamada. */
  session: { id: string; status: SessionStatus } | null;
};

export type SessionRoll = {
  session: {
    id: string;
    classId: string;
    /** null = aula extra. */
    scheduleId: string | null;
    isExtra: boolean;
    sessionDate: string;
    /** Instante ISO do início. */
    startsAt: string;
    /** Instante ISO do fim (início + duração). */
    endsAt: string;
    /** "HH:MM" no fuso da academia. */
    startTime: string;
    endTime: string;
    durationMinutes: number;
    status: SessionStatus;
    /**
     * Aberta e ainda antes do início, quando a página foi feita: "Esta aula começa às 19:00." Só
     * aviso; abrir, marcar e fechar antes do início continuam permitidos.
     */
    startsLater: boolean;
    cancelReason: string | null;
    closedAt: string | null;
    /**
     * Última mudança da aula (instante ISO): fechar, cancelar, reabrir ou trocar o professor. As
     * marcações não mexem nele, e é por ele que a tela sabe que a aula mudou sem ela ver.
     */
    changedAt: string;
    /** Professor da aula (pode estar inativo: aparece pelo nome, mas não entra no select). */
    instructor: SlotInstructor | null;
  };
  class: {
    id: string;
    name: string;
    archived: boolean;
    audience: ClassAudience;
    minAge: number | null;
    maxAge: number | null;
  };
  timezone: string;
  /** Hoje no fuso da academia. */
  today: string;
  /**
   * Instante do servidor (ms) em que este retrato começou a ser lido do banco. A chamada no
   * navegador compara com o instante de cada gravação confirmada: vale o mais novo.
   */
  renderedAt: number;
  /** Fim do prazo do professor (fim da aula + 72 h), instante ISO. Dono e admin não têm prazo. */
  correctionWindowEndsAt: string;
  /** Registrar e corrigir marcações, incluir e remover avulso. */
  canEdit: boolean;
  /** "Fechar chamada": editável e ainda aberta. */
  canClose: boolean;
  /** "Cancelar aula": editável e aberta. Com marcação na tela, ela diz por que não dá. */
  canCancel: boolean;
  /** "Reabrir aula": cancelada, com os papéis e o prazo do cancelamento. */
  canReopen: boolean;
  /** Trocar o professor da aula. */
  canChangeInstructor: boolean;
  /** Por que está só leitura: "cancelled", "correction_window_expired" ou "forbidden"; null se editável. */
  readOnlyReason: RollReadOnlyReason | null;
  /** Lista principal (inMainRoll): quem leva falta ao fechar. */
  main: RollStudent[];
  /** Grupo "Afastados": hoje ou na hora da aula. Nunca levam falta ao fechar. */
  onLeave: RollStudent[];
  /** Presenças avulsas. */
  dropIns: RollStudent[];
  /** Marcados que saíram depois (arquivados, inativos ou cancelados): podem ser corrigidos. */
  others: RollStudent[];
  counts: RollCounts;
  /** Professores ATIVOS para o select (vazio = "Sem professor"). */
  instructorOptions: InstructorOption[];
};

export type StudentAttendanceItem = {
  sessionId: string;
  classId: string;
  className: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  status: AttendanceStatus;
  dropIn: boolean;
};

export type StudentAttendance = {
  /** Período da frequência: os últimos 30 dias até hoje, inclusive. */
  range: { from: string; to: string };
  /**
   * Frequência em % inteiro (presenças ÷ (presenças + faltas)), só das aulas com a chamada
   * fechada; null sem presença nem falta nelas.
   */
  rate: number | null;
  /**
   * Presenças, faltas e justificadas no período, das mesmas aulas: só para quem vê o detalhe; null
   * para o financeiro.
   */
  counts: AttendanceCounts | null;
  /**
   * Últimas STUDENT_RECENT_ATTENDANCE marcações (qualquer data, também de chamada ainda aberta):
   * null para o financeiro.
   */
  recent: StudentAttendanceItem[] | null;
};

// ---------------------------------------------------------------- aulas do dia

const SESSION_COLUMNS =
  "id, class_id, schedule_id, session_date, starts_at, duration_minutes, status, cancel_reason, created_at, instructors(id, full_name, active), classes!inner(id, name, archived_at)";

/**
 * As aulas de `days` dias a partir de `from` e a grade desses dias, também com os horários que saíram dela de `from` em
 * diante: sem eles, a turma que mudou de hora viraria outra aula (missedRollSlots e dayScreenSlots).
 */
async function readGrid(
  supabase: SupabaseServerClient,
  academyId: string,
  timeZone: string,
  { from, days }: { from: string; days: number },
  errorMessage: string,
): Promise<{ sessions: DaySessionInput[]; schedules: DayScheduleInput[] }> {
  const weekdays = Array.from({ length: Math.min(days, 7) }, (_, i) =>
    weekdayOf(addDaysIso(from, i)),
  );
  // Quem saiu antes do período não esteve em nenhum dia dele.
  const grid = `active.eq.true,updated_at.gte.${zonedInstant(from, "00:00", timeZone).toISOString()}`;
  const [sessions, schedules] = await Promise.all([
    fetchAllRows(
      (first, last) =>
        supabase
          .from("class_sessions")
          .select(SESSION_COLUMNS, { count: "exact" })
          .eq("academy_id", academyId)
          .gte("session_date", from)
          .lte("session_date", addDaysIso(from, days - 1))
          .order("starts_at")
          .order("id")
          .range(first, last),
      errorMessage,
    ),
    fetchAllRows(
      (first, last) =>
        supabase
          .from("class_schedules")
          .select(
            "id, class_id, weekday, starts_at, duration_minutes, active, created_at, updated_at, classes!inner(id, name, archived_at, instructors(id, full_name, active))",
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          .in("weekday", weekdays)
          .or(grid)
          .is("classes.archived_at", null)
          .order("id")
          .range(first, last),
      errorMessage,
    ),
  ]);
  return {
    sessions: sessions.map((s) => ({
      id: s.id,
      classId: s.class_id,
      className: s.classes.name,
      classArchived: s.classes.archived_at !== null,
      scheduleId: s.schedule_id,
      sessionDate: s.session_date,
      startsAt: s.starts_at,
      durationMinutes: s.duration_minutes,
      status: s.status,
      cancelReason: s.cancel_reason,
      instructor: toInstructor(s.instructors),
      createdAt: s.created_at,
    })),
    schedules: schedules.map((s) => ({
      id: s.id,
      classId: s.class_id,
      className: s.classes.name,
      classArchived: s.classes.archived_at !== null,
      weekday: s.weekday,
      startsAt: s.starts_at,
      durationMinutes: s.duration_minutes,
      active: s.active,
      defaultInstructor: toInstructor(s.classes.instructors),
      // Dia (no fuso da academia) em que o horário entrou na grade: antes dele, não há "Não aberta".
      createdOn: todayIn(timeZone, new Date(s.created_at)),
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    })),
  };
}

/**
 * Alunos de cada turma que podem estar na lista principal na data (matrícula cobrindo a data e
 * treinando hoje), com a situação de hoje. Falta a situação na hora de cada aula (inMainRoll).
 */
async function rollMembersOn(
  supabase: SupabaseServerClient,
  academyId: string,
  classIds: readonly string[],
  isoDate: string,
): Promise<Map<string, Map<string, StudentStatus>>> {
  const members = new Map<string, Map<string, StudentStatus>>();
  if (classIds.length === 0) return members;
  const onRoll = new Set<StudentStatus>(ROLL_STUDENT_STATUSES);
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("class_enrollments")
        .select("id, class_id, student_id, students(id, status, archived_at)", { count: "exact" })
        .eq("academy_id", academyId)
        .in("class_id", [...classIds])
        .lte("starts_on", isoDate)
        .or(`ends_on.is.null,ends_on.gte.${isoDate}`)
        .order("id")
        .range(from, to),
    SLOTS_ERROR,
  );
  // Map: rematricular no mesmo dia pode sobrepor matrículas do mesmo aluno.
  for (const row of rows) {
    // Quem conta se separa aqui, e não no banco: filtrar pelo aluno o fazia cruzar as matrículas com a academia inteira só
    // para contar o total, e logo depois da planilha a Visão geral demorava (ver INVOICE_COLUMNS em finance.ts).
    if (row.students.archived_at !== null || !onRoll.has(row.students.status)) continue;
    const byStudent = members.get(row.class_id) ?? new Map<string, StudentStatus>();
    byStudent.set(row.student_id, row.students.status);
    members.set(row.class_id, byStudent);
  }
  return members;
}

/**
 * Mudanças de situação dos alunos da academia a partir de `since`, por aluno, da mais antiga para
 * a mais nova: é o que statusOn precisa para as aulas que começaram dali em diante.
 */
async function statusChangesSince(
  supabase: SupabaseServerClient,
  academyId: string,
  since: string,
  errorMessage: string,
): Promise<Map<string, StatusChange[]>> {
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("student_status_events")
        // Sem "reason": ninguém tem SELECT nessa coluna.
        .select("id, student_id, from_status, changed_at", { count: "exact" })
        .eq("academy_id", academyId)
        .gte("changed_at", since)
        .order("changed_at")
        .order("id")
        .range(from, to),
    errorMessage,
  );
  const changes = new Map<string, StatusChange[]>();
  for (const row of rows) {
    const list = changes.get(row.student_id) ?? [];
    list.push({ from: row.from_status, changedAt: row.changed_at });
    changes.set(row.student_id, list);
  }
  return changes;
}

/**
 * Aulas de uma data (AAAA-MM-DD local da academia), da grade e já abertas, com o que cada papel
 * pode fazer (contrato da Sprint 03, seção 5.4; regras em dayScreenSlots e slotAction). As
 * contagens de presença só vêm para can.seeAttendanceDetails(role).
 */
export async function listDaySlots(
  academyId: string,
  timeZone: string,
  isoDate: string,
  opts: { role: AcademyRole; now?: Date },
): Promise<DaySlots> {
  if (!isCalendarDate(isoDate)) throw new RangeError(`Data inválida: ${JSON.stringify(isoDate)}.`);
  const now = opts.now ?? new Date();
  const supabase = await createClient();
  const [{ sessions, schedules }, periods] = await Promise.all([
    readGrid(supabase, academyId, timeZone, { from: isoDate, days: 1 }, SLOTS_ERROR),
    listNoClassPeriods(academyId, { from: isoDate, to: isoDate }),
  ]);
  const merged = dayScreenSlots({ isoDate, timeZone, sessions, schedules, now });
  if (merged.length === 0)
    return {
      slots: [],
      off: [],
      offPeriods: [],
      emptyReason: emptyDayReason(schedules, isoDate),
    };

  const withCounts = can.seeAttendanceDetails(opts.role);
  const sessionIds = merged.flatMap((s) => (s.session ? [s.session.id] : []));
  const firstStart = new Date(Math.min(...merged.map((s) => Date.parse(s.startsAt)))).toISOString();
  const [members, changes, marks] = await Promise.all([
    rollMembersOn(supabase, academyId, [...new Set(merged.map((s) => s.classId))], isoDate),
    statusChangesSince(supabase, academyId, firstStart, SLOTS_ERROR),
    withCounts
      ? attendanceCountsBySession(supabase, academyId, sessionIds, SLOTS_ERROR)
      : Promise.resolve(null),
  ]);
  const today = todayIn(timeZone, now);

  const all = merged.map((slot) => {
    const roll = new Set<string>();
    for (const [id, status] of members.get(slot.classId) ?? []) {
      if (inMainRoll(status, statusOn(status, changes.get(id), slot.startsAt))) roll.add(id);
    }
    const sessionMarks = slot.session ? marks?.get(slot.session.id) : undefined;
    return {
      ...slot,
      enrolledCount: roll.size,
      counts:
        marks && slot.session
          ? {
              markedOfRoll: sessionMarks
                ? [...sessionMarks.studentIds].filter((id) => roll.has(id)).length
                : 0,
              present: sessionMarks?.present ?? 0,
              absent: sessionMarks?.absent ?? 0,
              excused: sessionMarks?.excused ?? 0,
            }
          : null,
      action: slotAction(slot, { role: opts.role, today, now }),
    };
  });
  const off = all.filter((slot) => isOffSlot(slot, periods, sessions));
  const slots = all.filter((slot) => !off.includes(slot));
  const used = new Set(off.map((slot) => periodFor(periods, slot.classId, isoDate)));
  return {
    slots,
    off,
    offPeriods: periods.filter((period) => used.has(period)),
    emptyReason: slots.length === 0 ? "no_class" : null,
  };
}

/**
 * Aulas ainda ABERTAS dos `days` dias anteriores a `isoDate` (de isoDate − days até isoDate − 1),
 * da mais recente para a mais antiga: a seção "Chamadas em aberto".
 */
export async function listOpenSessionsBefore(
  academyId: string,
  isoDate: string,
  opts: { role: AcademyRole; days?: number; now?: Date },
): Promise<OpenSessionItem[]> {
  const days = opts.days ?? 7;
  if (!isCalendarDate(isoDate)) throw new RangeError(`Data inválida: ${JSON.stringify(isoDate)}.`);
  if (!Number.isInteger(days) || days < 1) throw new RangeError("days precisa ser 1 ou mais.");
  const now = opts.now ?? new Date();
  const supabase = await createClient();
  const [rows, { timezone }] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("class_sessions")
          .select(SESSION_COLUMNS, { count: "exact" })
          .eq("academy_id", academyId)
          .eq("status", "open")
          .gte("session_date", addDaysIso(isoDate, -days))
          .lte("session_date", addDaysIso(isoDate, -1))
          .order("starts_at", { ascending: false })
          .order("id")
          .range(from, to),
      OPEN_SESSIONS_ERROR,
    ),
    getAcademySettings(academyId),
  ]);
  const today = todayIn(timezone, now);
  return rows.map((s) => {
    const startTime = formatTimeInZone(s.starts_at, timezone);
    const action = slotAction(
      {
        date: s.session_date,
        startsAt: s.starts_at,
        durationMinutes: s.duration_minutes,
        session: { id: s.id, status: s.status, cancelReason: s.cancel_reason },
      },
      { role: opts.role, today, now },
    );
    return {
      sessionId: s.id,
      classId: s.class_id,
      className: s.classes.name,
      sessionDate: s.session_date,
      startsAt: s.starts_at,
      startTime,
      endTime: endTimeHHMM(startTime, s.duration_minutes),
      durationMinutes: s.duration_minutes,
      instructor: toInstructor(s.instructors),
      // Aula existente: slotAction só devolve "continue", "view" ou "none".
      action: action === "continue" || action === "view" ? action : "none",
    };
  });
}

/**
 * As chamadas ABERTAS das turmas na data, com quem já está marcado em cada uma (OpenRolls em class-view.ts). Só para quem
 * vê o detalhe das presenças: ao financeiro, o RLS devolveria todos sem marcação.
 */
export async function openRollsOn(
  academyId: string,
  isoDate: string,
  classIds: readonly string[],
): Promise<Map<string, Map<string, AttendanceStatus>[]>> {
  const rolls = new Map<string, Map<string, AttendanceStatus>[]>();
  if (classIds.length === 0) return rolls;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("class_sessions")
    .select("class_id, attendance(student_id, status)")
    .eq("academy_id", academyId)
    .eq("session_date", isoDate)
    .eq("status", "open")
    .in("class_id", [...classIds]);
  if (error) throw new Error(OPEN_SESSIONS_ERROR);
  for (const s of data) {
    const list = rolls.get(s.class_id) ?? [];
    list.push(new Map(s.attendance.map((a) => [a.student_id, a.status])));
    rolls.set(s.class_id, list);
  }
  return rolls;
}

/**
 * A partir de que dia uma aula sem chamada conta: o dia (no fuso da academia) em que ela abriu a primeira
 * chamada, fora as canceladas, e nunca antes de `from`; null quando ainda não abriu nenhuma. Vale o dia em que
 * foi aberta, e não a data da aula: registrar hoje uma aula da semana passada não traz a semana inteira.
 */
async function firstRollDay(
  supabase: SupabaseServerClient,
  academyId: string,
  timeZone: string,
  from: string,
): Promise<string | null> {
  const opened = () =>
    supabase
      .from("class_sessions")
      .select("created_at")
      .eq("academy_id", academyId)
      .neq("status", "cancelled");
  // Quem já usava o app antes do período responde na primeira linha do índice de datas; a mais antiga de
  // todas obrigaria a ler a história inteira a cada visita.
  const before = await opened()
    .lt("created_at", zonedInstant(from, "00:00", timeZone).toISOString())
    .order("session_date")
    .limit(1)
    .maybeSingle();
  if (before.error) throw new Error(MISSED_ROLLS_ERROR);
  if (before.data) return from;
  const first = await opened().order("created_at").limit(1).maybeSingle();
  if (first.error) throw new Error(MISSED_ROLLS_ERROR);
  return first.data ? todayIn(timeZone, new Date(first.data.created_at)) : null;
}

/**
 * Aulas da grade dos `days` dias antes de hoje em que ninguém abriu a chamada, da mais recente para a mais
 * antiga: a seção "Aulas sem chamada". A regra é a de missedRollSlots, contada desde a primeira chamada da
 * academia (firstRollDay). Só para quem faz a chamada: os outros papéis recebem a lista vazia.
 */
export async function listMissedRolls(
  academyId: string,
  today: string,
  opts: { role: AcademyRole; now?: Date; days?: number },
): Promise<MissedRoll[]> {
  const days = opts.days ?? MISSED_ROLLS_DAYS;
  if (!isCalendarDate(today)) throw new RangeError(`Data inválida: ${JSON.stringify(today)}.`);
  if (!Number.isInteger(days) || days < 1) throw new RangeError("days precisa ser 1 ou mais.");
  if (!can.takeAttendance(opts.role)) return [];
  const now = opts.now ?? new Date();
  const from = addDaysIso(today, -days);
  const [supabase, { timezone }] = await Promise.all([
    createClient(),
    getAcademySettings(academyId),
  ]);
  const to = addDaysIso(today, -1);
  const [since, grid, periods] = await Promise.all([
    firstRollDay(supabase, academyId, timezone, from),
    readGrid(supabase, academyId, timezone, { from, days }, MISSED_ROLLS_ERROR),
    listNoClassPeriods(academyId, { from, to }),
  ]);
  if (since === null) return [];
  const inGrid = new Set(grid.schedules.flatMap((s) => (s.active ? [s.id] : [])));
  // O dia sem aula não deixou chamada por fazer.
  const missed = missedRollSlots({ from: since, to, timeZone: timezone, ...grid }).filter(
    (slot) => !isOffSlot(slot, periods, grid.sessions),
  );
  return missed.flatMap((slot) => {
    const action = slotAction(slot, { role: opts.role, today, now });
    // Horário da grade de um dia que já passou: slotAction só devolve "open" ou "expired".
    if (slot.scheduleId === null || (action !== "open" && action !== "expired")) return [];
    return {
      key: `${slot.date}:${slot.scheduleId}`,
      classId: slot.classId,
      className: slot.className,
      scheduleId: slot.scheduleId,
      sessionDate: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      durationMinutes: slot.durationMinutes,
      offGrid: !inGrid.has(slot.scheduleId),
      maybeDoneAt: slot.maybeDoneAt,
      instructor: slot.instructor,
      action,
    };
  });
}

/**
 * Um horário desta turma e academia, na grade ou que já saiu dela, e a aula que já existe para ele na data, pela
 * ligação de mergeDaySlots: o mesmo horário da grade ou uma aula da turma no mesmo instante (a extra, que
 * open_session devolveria). null quando o horário não é desta turma ou desta academia, ou não acontece nesse dia da
 * semana (a aula extra não confere o dia, e o horário que saiu abre como extra).
 */
export async function getScheduledSlot(
  academyId: string,
  slot: { classId: string; scheduleId: string; sessionDate: string },
): Promise<ScheduledSlot | null> {
  const supabase = await createClient();
  const [schedule, sessions, { timezone }] = await Promise.all([
    supabase
      .from("class_schedules")
      .select("starts_at, duration_minutes, active, classes!inner(name)")
      .eq("academy_id", academyId)
      .eq("class_id", slot.classId)
      .eq("id", slot.scheduleId)
      .eq("weekday", weekdayOf(slot.sessionDate))
      .maybeSingle(),
    supabase
      .from("class_sessions")
      .select("id, schedule_id, starts_at, status")
      .eq("academy_id", academyId)
      .eq("class_id", slot.classId)
      .eq("session_date", slot.sessionDate),
    getAcademySettings(academyId),
  ]);
  if (schedule.error || sessions.error) throw new Error(MISSED_ROLLS_ERROR);
  if (!schedule.data) return null;
  const startsAt = zonedInstant(slot.sessionDate, schedule.data.starts_at, timezone).getTime();
  const session = sessions.data.find(
    (s) => s.schedule_id === slot.scheduleId || Date.parse(s.starts_at) === startsAt,
  );
  return {
    className: schedule.data.classes.name,
    startTime: formatTimeHHMM(schedule.data.starts_at),
    durationMinutes: schedule.data.duration_minutes,
    offGrid: !schedule.data.active,
    session: session ? { id: session.id, status: session.status } : null,
  };
}

// ---------------------------------------------------------------- chamada de uma aula

const ROLL_STUDENT_COLUMNS = "id, full_name, registration_number, birth_date, status, archived_at";

function toRollStudentInput(s: {
  id: string;
  full_name: string;
  registration_number: number;
  birth_date: string;
  status: RollStudent["studentStatus"];
  archived_at: string | null;
}) {
  return {
    id: s.id,
    fullName: s.full_name,
    registrationNumber: s.registration_number,
    birthDate: s.birth_date,
    status: s.status,
    archived: s.archived_at !== null,
  };
}

/**
 * Tudo o que a página da chamada precisa: a aula, a turma, os grupos de alunos com as
 * marcações, as contagens, o que o papel pode fazer agora e os professores ativos para o select.
 * null quando a aula não existe nesta academia OU quando o papel não vê o detalhe das presenças
 * (o financeiro): a página responde notFound() nos dois casos.
 */
export async function getSessionRoll(
  academyId: string,
  sessionId: string,
  opts: { role: AcademyRole; now?: Date },
): Promise<SessionRoll | null> {
  if (!can.seeAttendanceDetails(opts.role) || !isUuid(sessionId)) return null;
  const now = opts.now ?? new Date();
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("class_sessions")
    .select(
      "id, class_id, schedule_id, session_date, starts_at, duration_minutes, status, cancel_reason, closed_at, updated_at, instructors(id, full_name, active), classes!inner(id, name, archived_at, audience, min_age, max_age)",
    )
    .eq("academy_id", academyId)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(ROLL_ERROR);
  if (!s) return null;

  const [enrolled, marks, changes, instructorOptions, { timezone }] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("class_enrollments")
          .select(`id, students(${ROLL_STUDENT_COLUMNS})`, { count: "exact" })
          .eq("academy_id", academyId)
          .eq("class_id", s.class_id)
          .lte("starts_on", s.session_date)
          .or(`ends_on.is.null,ends_on.gte.${s.session_date}`)
          .order("id")
          .range(from, to),
      ROLL_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("attendance")
          .select(`student_id, status, drop_in, recorded_at, students(${ROLL_STUDENT_COLUMNS})`, {
            count: "exact",
          })
          .eq("academy_id", academyId)
          .eq("session_id", s.id)
          .order("student_id")
          .range(from, to),
      ROLL_ERROR,
    ),
    statusChangesSince(supabase, academyId, s.starts_at, ROLL_ERROR),
    listInstructorOptions(academyId),
    getAcademySettings(academyId),
  ]);

  const roll = buildRoll({
    sessionDate: s.session_date,
    enrolled: enrolled.map((e) => ({
      ...toRollStudentInput(e.students),
      statusOnClass: statusOn(e.students.status, changes.get(e.students.id), s.starts_at),
    })),
    marks: marks.map((m) => ({
      student: toRollStudentInput(m.students),
      status: m.status,
      dropIn: m.drop_in,
      // close_session grava as faltas e o fechamento na mesma transação: os dois instantes são iguais.
      fromClosing: m.status === "absent" && m.recorded_at === s.closed_at,
    })),
  });
  const session = {
    startsAt: s.starts_at,
    durationMinutes: s.duration_minutes,
    status: s.status,
  };
  const permissions = rollPermissions(opts.role, session, now);
  const startTime = formatTimeInZone(s.starts_at, timezone);

  return {
    session: {
      id: s.id,
      classId: s.class_id,
      scheduleId: s.schedule_id,
      isExtra: s.schedule_id === null,
      sessionDate: s.session_date,
      startsAt: s.starts_at,
      endsAt: sessionEndsAt(s.starts_at, s.duration_minutes).toISOString(),
      startTime,
      endTime: endTimeHHMM(startTime, s.duration_minutes),
      durationMinutes: s.duration_minutes,
      status: s.status,
      startsLater: s.status === "open" && msUntil(s.starts_at, now) > 0,
      cancelReason: s.cancel_reason,
      closedAt: s.closed_at,
      changedAt: s.updated_at,
      instructor: toInstructor(s.instructors),
    },
    class: {
      id: s.classes.id,
      name: s.classes.name,
      archived: s.classes.archived_at !== null,
      audience: s.classes.audience,
      minAge: s.classes.min_age,
      maxAge: s.classes.max_age,
    },
    timezone,
    today: todayIn(timezone, now),
    renderedAt: now.getTime(),
    correctionWindowEndsAt: sessionWindowEndsAt(s.starts_at, s.duration_minutes).toISOString(),
    ...permissions,
    main: roll.main,
    onLeave: roll.onLeave,
    dropIns: roll.dropIns,
    others: roll.others,
    counts: roll.counts,
    instructorOptions,
  };
}

/**
 * Alunos para "Incluir avulso": podem treinar (não arquivados; experimental, ativo ou trancado),
 * NÃO estão na lista da aula (matrícula cobrindo a data) nem já foram marcados nela; por nome
 * ou matrícula, até STUDENT_SEARCH_LIMIT. null quando a aula não existe nesta academia; lista
 * vazia quando não há o que buscar (studentSearchTerm). Só para quem faz chamada (a ação confere).
 */
export async function searchDropInCandidates(
  academyId: string,
  sessionId: string,
  query: string,
): Promise<DropInCandidate[] | null> {
  if (!isUuid(sessionId)) return null;
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("class_sessions")
    .select("id, class_id, session_date")
    .eq("academy_id", academyId)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(SEARCH_ERROR);
  if (!s) return null;
  if (!studentSearchTerm(query)) return [];

  const [enrolled, marked] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("class_enrollments")
          .select("id, student_id", { count: "exact" })
          .eq("academy_id", academyId)
          .eq("class_id", s.class_id)
          .lte("starts_on", s.session_date)
          .or(`ends_on.is.null,ends_on.gte.${s.session_date}`)
          .order("id")
          .range(from, to),
      SEARCH_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("attendance")
          .select("student_id", { count: "exact" })
          .eq("academy_id", academyId)
          .eq("session_id", s.id)
          .order("student_id")
          .range(from, to),
      SEARCH_ERROR,
    ),
  ]);
  const exclude = new Set([...enrolled, ...marked].map((r) => r.student_id));
  const rows = await searchEligibleStudents(supabase, academyId, query, exclude);
  return rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    registrationNumber: r.registration_number,
    minor: isMinor(r.birth_date, s.session_date),
  }));
}

// ---------------------------------------------------------------- frequência do aluno

type SummaryRange = { from: string; to: string };

/**
 * student_attendance_summary nos últimos ATTENDANCE_RATE_DAYS dias até hoje (o único período
 * que o financeiro pode pedir; os outros papéis usam o mesmo, D-S3-10). Na virada da meia-noite
 * o "hoje" do servidor e o do banco podem divergir e o financeiro recebe `forbidden`: recalcula o
 * período uma vez e tenta de novo.
 */
async function attendanceSummary(
  supabase: SupabaseServerClient,
  studentId: string,
  timeZone: string,
  now: Date,
): Promise<{ range: SummaryRange; counts: AttendanceCounts | null; rate: number | null }> {
  const call = (range: SummaryRange) =>
    supabase.rpc("student_attendance_summary", {
      p_student_id: studentId,
      p_from: range.from,
      p_to: range.to,
    });
  let range = lastNDaysRange(todayIn(timeZone, now), ATTENDANCE_RATE_DAYS);
  let result = await call(range);
  if (result.error?.message === "forbidden") {
    range = lastNDaysRange(todayIn(timeZone), ATTENDANCE_RATE_DAYS);
    result = await call(range);
  }
  if (result.error) throw new Error(ATTENDANCE_ERROR);
  // O percentual vem pronto do banco (private.attendance_rate), para todos os papéis. O financeiro
  // recebe as contagens nulas (D-S3-10), o que os tipos gerados não dizem: daí o tipo explícito.
  const row:
    | { present: number | null; absent: number | null; excused: number | null; rate: number | null }
    | undefined = result.data?.[0];
  const counts =
    row && row.present !== null && row.absent !== null && row.excused !== null
      ? { present: row.present, absent: row.absent, excused: row.excused }
      : null;
  return { range, counts, rate: row?.rate ?? null };
}

/** Últimas marcações do aluno (qualquer data), da aula mais recente para a mais antiga. */
async function recentAttendance(
  supabase: SupabaseServerClient,
  academyId: string,
  studentId: string,
  timeZone: string,
): Promise<StudentAttendanceItem[]> {
  const { data, error } = await supabase
    .from("class_sessions")
    .select(
      "id, class_id, session_date, starts_at, duration_minutes, classes!inner(id, name), attendance!inner(status, drop_in)",
    )
    .eq("academy_id", academyId)
    .eq("attendance.student_id", studentId)
    .order("starts_at", { ascending: false })
    .order("id")
    .limit(STUDENT_RECENT_ATTENDANCE);
  if (error) throw new Error(ATTENDANCE_ERROR);
  return (data ?? []).flatMap((s) => {
    const mark = s.attendance[0];
    if (!mark) return [];
    const startTime = formatTimeInZone(s.starts_at, timeZone);
    return [
      {
        sessionId: s.id,
        classId: s.class_id,
        className: s.classes.name,
        sessionDate: s.session_date,
        startTime,
        endTime: endTimeHHMM(startTime, s.duration_minutes),
        status: mark.status,
        dropIn: mark.drop_in,
      },
    ];
  });
}

/**
 * Frequência da ficha do aluno: o percentual dos últimos 30 dias para todos os papéis; as
 * contagens e as últimas aulas só para quem vê o detalhe (o financeiro vê SÓ o percentual,
 * D-S3-10, e a tabela attendance nem é consultada para ele). null quando o aluno não existe
 * nesta academia.
 */
export async function getStudentAttendance(
  academyId: string,
  studentId: string,
  opts: { role: AcademyRole; now?: Date },
): Promise<StudentAttendance | null> {
  if (!can.seeAttendanceRate(opts.role) || !isUuid(studentId)) return null;
  const supabase = await createClient();
  const { data: student, error } = await supabase
    .from("students")
    .select("id")
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error(ATTENDANCE_ERROR);
  if (!student) return null;

  const { timezone } = await getAcademySettings(academyId);
  const details = can.seeAttendanceDetails(opts.role);
  const [summary, recent] = await Promise.all([
    attendanceSummary(supabase, studentId, timezone, opts.now ?? new Date()),
    details ? recentAttendance(supabase, academyId, studentId, timezone) : Promise.resolve(null),
  ]);
  return {
    range: summary.range,
    rate: summary.rate,
    counts: details ? summary.counts : null,
    recent,
  };
}
