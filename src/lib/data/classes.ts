import "server-only";

import {
  ageOn,
  type ClassAudience,
  endTimeHHMM,
  formatTimeHHMM,
  formatTimeInZone,
  isOutsideAgeRange,
  type SessionStatus,
  todayIn,
} from "@/lib/classes/domain";
import type { ClassFormSource } from "@/lib/classes/form-data";
import type { EnrollmentCandidate } from "@/lib/classes/results";
import { STUDENT_SEARCH_LIMIT, studentSearchTerm } from "@/lib/classes/search";
import type { SlotInstructor } from "@/lib/classes/slots";
import { getAcademySettings } from "@/lib/data/students";
import { fetchAllRows, PAGE_ROWS } from "@/lib/paging";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import type { StudentStatus } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// DAL de turmas, grade semanal e matrículas na turma (Sprint 03). Todas as consultas rodam com a
// sessão do usuário (o RLS decide o que cada papel vê) e filtram academy_id além do RLS. As
// aulas, a chamada e a frequência ficam em src/lib/data/attendance.ts, que usa os auxiliares
// exportados no fim deste arquivo.

export type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** Status de aluno que pode entrar em turma e em chamada (enroll_student, record_attendance). */
export const ELIGIBLE_STUDENT_STATUSES = [
  "experimental",
  "active",
  "on_leave",
] as const satisfies readonly StudentStatus[];

/** Status da lista principal da chamada: quem leva falta ao fechar (close_session). */
export const ROLL_STUDENT_STATUSES = [
  "experimental",
  "active",
] as const satisfies readonly StudentStatus[];

/** Quantas aulas recentes a página da turma mostra. */
export const CLASS_RECENT_SESSIONS = 10;

const CLASSES_ERROR = "Falha ao carregar as turmas.";
const CLASS_ERROR = "Falha ao carregar a turma.";
const ENROLLMENTS_ERROR = "Falha ao carregar as matrículas.";
const SEARCH_ERROR = "Falha ao buscar alunos.";

// ---------------------------------------------------------------- tipos

/** Horário ativo da grade, na hora local da academia. */
export type ClassSchedule = {
  id: string;
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
  /** "HH:MM". */
  startTime: string;
  /** "HH:MM" (passa da meia-noite como um relógio). */
  endTime: string;
  durationMinutes: number;
};

export type ClassListItem = {
  id: string;
  name: string;
  audience: ClassAudience;
  minAge: number | null;
  maxAge: number | null;
  /** Só informativa (D-S3-8). */
  capacity: number | null;
  archived: boolean;
  /** Professor padrão (com `active`: um inativo continua aparecendo pelo nome). */
  defaultInstructor: SlotInstructor | null;
  /** Grade ATIVA, de segunda a domingo e por horário. */
  schedules: ClassSchedule[];
  /** Matrículas abertas de alunos não arquivados que podem treinar (experimental, ativo, trancado). */
  enrolledCount: number;
};

export type ClassOption = { id: string; name: string };
export type InstructorOption = { id: string; fullName: string };

export type ClassEnrollment = {
  enrollmentId: string;
  studentId: string;
  fullName: string;
  registrationNumber: number;
  studentStatus: StudentStatus;
  archived: boolean;
  /** Início da matrícula ("desde"). */
  startsOn: string;
  /** Idade hoje, no fuso da academia. */
  age: number;
  /** Fora da faixa etária da turma hoje (só aviso, D-S3-6). */
  outOfAgeRange: boolean;
};

export type AttendanceStatusCounts = { present: number; absent: number; excused: number };

export type ClassSessionSummary = {
  id: string;
  /** null = aula extra. */
  scheduleId: string | null;
  isExtra: boolean;
  sessionDate: string;
  /** Instante ISO do início. */
  startsAt: string;
  /** "HH:MM" no fuso da academia. */
  startTime: string;
  endTime: string;
  durationMinutes: number;
  status: SessionStatus;
  cancelReason: string | null;
  instructor: SlotInstructor | null;
  /** Só para quem vê o detalhe das presenças (can.seeAttendanceDetails); senão null. */
  counts: AttendanceStatusCounts | null;
};

export type ClassDetail = {
  id: string;
  name: string;
  audience: ClassAudience;
  minAge: number | null;
  maxAge: number | null;
  capacity: number | null;
  archived: boolean;
  defaultInstructor: SlotInstructor | null;
  schedules: ClassSchedule[];
  /** Matrículas abertas (inclusive de alunos arquivados ou inativos, com os indicadores). */
  enrollments: ClassEnrollment[];
  /** As CLASS_RECENT_SESSIONS aulas mais recentes, da mais nova para a mais antiga. */
  recentSessions: ClassSessionSummary[];
  /** Hoje no fuso da academia (a idade e a faixa etária usam esta data). */
  today: string;
  timezone: string;
};

/**
 * Turma em que o aluno está matriculado. Vai para o navegador (ficha do aluno): só o que a tela
 * usa. Há uma matrícula aberta por aluno e turma (class_enrollments_open_unique), então a turma
 * identifica a linha, e o id da matrícula fica no servidor.
 */
export type StudentEnrollment = {
  classId: string;
  className: string;
  classArchived: boolean;
  startsOn: string;
};

export type EnrollableClass = {
  id: string;
  name: string;
  minAge: number | null;
  maxAge: number | null;
  /** O aluno está fora da faixa etária da turma hoje (só aviso, D-S3-6). */
  outOfAgeRange: boolean;
};

// ---------------------------------------------------------------- auxiliares (uso do DAL)

export function isUuid(value: unknown): value is string {
  return uuidSchema.safeParse(value).success;
}

export function toInstructor(
  row: { id: string; full_name: string; active: boolean } | null | undefined,
): SlotInstructor | null {
  return row ? { id: row.id, fullName: row.full_name, active: row.active } : null;
}

/** Segunda primeiro, domingo por último. */
const weekOrder = (weekday: number) => (weekday + 6) % 7;

export const byPtName = (a: string, b: string) =>
  a.localeCompare(b, "pt-BR", { sensitivity: "base" });

/** Horários ATIVOS, de segunda a domingo e por hora. */
export function toSchedules(
  rows: readonly {
    id: string;
    weekday: number;
    starts_at: string;
    duration_minutes: number;
    active: boolean;
  }[],
): ClassSchedule[] {
  return rows
    .filter((r) => r.active)
    .map((r) => {
      const startTime = formatTimeHHMM(r.starts_at);
      return {
        id: r.id,
        weekday: r.weekday,
        startTime,
        endTime: endTimeHHMM(startTime, r.duration_minutes),
        durationMinutes: r.duration_minutes,
      };
    })
    .sort(
      (a, b) =>
        weekOrder(a.weekday) - weekOrder(b.weekday) || a.startTime.localeCompare(b.startTime),
    );
}

/** Contagem de marcações por aula e status. NUNCA chame para quem não vê o detalhe (financeiro). */
export async function attendanceCountsBySession(
  supabase: SupabaseServerClient,
  academyId: string,
  sessionIds: readonly string[],
  errorMessage: string,
): Promise<Map<string, AttendanceStatusCounts & { studentIds: Set<string> }>> {
  const counts = new Map<string, AttendanceStatusCounts & { studentIds: Set<string> }>();
  if (sessionIds.length === 0) return counts;
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("attendance")
        .select("session_id, student_id, status", { count: "exact" })
        .eq("academy_id", academyId)
        .in("session_id", [...sessionIds])
        .order("session_id")
        .order("student_id")
        .range(from, to),
    errorMessage,
  );
  for (const row of rows) {
    let entry = counts.get(row.session_id);
    if (!entry) {
      entry = { present: 0, absent: 0, excused: 0, studentIds: new Set() };
      counts.set(row.session_id, entry);
    }
    entry[row.status] += 1;
    entry.studentIds.add(row.student_id);
  }
  return counts;
}

/**
 * Busca alunos que podem entrar em turma ou chamada (não arquivados; experimental, ativo ou
 * trancado) por nome sem acento ou matrícula, fora de `exclude`, até STUDENT_SEARCH_LIMIT.
 * Mesma regra de busca da lista de alunos (studentSearchTerm).
 */
export async function searchEligibleStudents(
  supabase: SupabaseServerClient,
  academyId: string,
  query: string,
  exclude: ReadonlySet<string>,
) {
  const search = studentSearchTerm(query);
  if (!search) return [];
  let q = supabase
    .from("students")
    .select("id, full_name, registration_number, birth_date")
    .eq("academy_id", academyId)
    .is("archived_at", null)
    .in("status", [...ELIGIBLE_STUDENT_STATUSES]);
  q =
    search.registrationNumber !== null
      ? q.or(
          `search_name.ilike.%${search.term}%,registration_number.eq.${search.registrationNumber}`,
        )
      : q.ilike("search_name", `%${search.term}%`);
  // Os excluídos podem estar entre os primeiros resultados: pede a mais para ainda sobrarem 10.
  const { data, error } = await q
    .order("full_name")
    .order("registration_number")
    .limit(Math.min(STUDENT_SEARCH_LIMIT + exclude.size, PAGE_ROWS));
  if (error) throw new Error(SEARCH_ERROR);
  return (data ?? []).filter((s) => !exclude.has(s.id)).slice(0, STUDENT_SEARCH_LIMIT);
}

// ---------------------------------------------------------------- turmas

const CLASS_COLUMNS =
  "id, name, audience, min_age, max_age, capacity, archived_at, instructors(id, full_name, active), class_schedules(id, weekday, starts_at, duration_minutes, active)";

/** Matrículas abertas por turma, só de alunos não arquivados que podem treinar. */
async function openEnrollmentCounts(
  supabase: SupabaseServerClient,
  academyId: string,
): Promise<Map<string, number>> {
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("class_enrollments")
        .select("id, class_id, students(status, archived_at)", { count: "exact" })
        .eq("academy_id", academyId)
        .is("ends_on", null)
        .order("id")
        .range(from, to),
    CLASSES_ERROR,
  );
  const counts = new Map<string, number>();
  // Quem pode treinar se separa aqui, e não no banco, que cruzaria tudo de novo só para contar (ver INVOICE_COLUMNS).
  const eligible = new Set<StudentStatus>(ELIGIBLE_STUDENT_STATUSES);
  // Uma matrícula aberta por aluno e turma (class_enrollments_open_unique): contar linhas basta.
  for (const { class_id, students: s } of rows)
    if (s.archived_at === null && eligible.has(s.status))
      counts.set(class_id, (counts.get(class_id) ?? 0) + 1);
  return counts;
}

/**
 * Turmas da academia com a grade ativa, o professor padrão e quantos alunos estão matriculados.
 * `archived: true` lista SÓ as arquivadas (como a lista de alunos); o padrão, só as ativas.
 */
export async function listClasses(
  academyId: string,
  opts: { archived?: boolean } = {},
): Promise<ClassListItem[]> {
  const supabase = await createClient();
  const archived = opts.archived ?? false;
  const [rows, counts] = await Promise.all([
    fetchAllRows((from, to) => {
      let query = supabase
        .from("classes")
        .select(CLASS_COLUMNS, { count: "exact" })
        .eq("academy_id", academyId)
        .eq("class_schedules.active", true);
      query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
      return query.order("name").order("id").range(from, to);
    }, CLASSES_ERROR),
    openEnrollmentCounts(supabase, academyId),
  ]);
  return rows
    .map((c) => ({
      id: c.id,
      name: c.name,
      audience: c.audience,
      minAge: c.min_age,
      maxAge: c.max_age,
      capacity: c.capacity,
      archived: c.archived_at !== null,
      defaultInstructor: toInstructor(c.instructors),
      schedules: toSchedules(c.class_schedules),
      enrolledCount: counts.get(c.id) ?? 0,
    }))
    .sort((a, b) => byPtName(a.name, b.name));
}

/** Resultado de uma consulta de um registro só (maybeSingle). */
type SingleRow = PromiseLike<{ data: unknown; error: unknown }>;

async function found(query: SingleRow, errorMessage: string): Promise<boolean> {
  const { data, error } = await query;
  if (error) throw new Error(errorMessage);
  return data !== null && data !== undefined;
}

// Ids que vêm do cliente (formulário, .bind() ou argumento de Server Action) são conferidos
// contra a academia da URL ANTES da RPC. A RPC autoriza na academia do próprio registro; sem esta
// conferência, quem é de duas academias mexeria na B pela URL da A, e "não encontrado" ×
// "sem permissão" diria se um id de outra academia existe. Uma consulta por chave primária.

/** A turma existe nesta academia (arquivada ou não)? */
export async function classExists(academyId: string, classId: string): Promise<boolean> {
  if (!isUuid(classId)) return false;
  const supabase = await createClient();
  return found(
    supabase
      .from("classes")
      .select("id")
      .eq("academy_id", academyId)
      .eq("id", classId)
      .maybeSingle(),
    CLASS_ERROR,
  );
}

/** O nome da turma desta academia, para dizer de qual uma resposta fala. null: não é daqui. */
export async function classNameOf(academyId: string, classId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("classes")
    .select("name")
    .eq("academy_id", academyId)
    .eq("id", classId)
    .maybeSingle();
  if (error) throw new Error(CLASS_ERROR);
  return data?.name ?? null;
}

/** Todas estas turmas são desta academia (arquivadas ou não)? */
export async function classesExist(
  academyId: string,
  classIds: readonly string[],
): Promise<boolean> {
  if (classIds.length === 0) return true;
  if (!classIds.every(isUuid)) return false;
  const supabase = await createClient();
  // As da academia, e não as pedidas: com os ids no endereço, muitas turmas marcadas passariam do tamanho aceito.
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("classes")
        .select("id", { count: "exact" })
        .eq("academy_id", academyId)
        .order("id")
        .range(from, to),
    CLASSES_ERROR,
  );
  const known = new Set(rows.map((c) => c.id));
  return classIds.every((id) => known.has(id));
}

/** A aula existe nesta academia (qualquer status)? */
export async function sessionExists(academyId: string, sessionId: string): Promise<boolean> {
  if (!isUuid(sessionId)) return false;
  const supabase = await createClient();
  return found(
    supabase
      .from("class_sessions")
      .select("id")
      .eq("academy_id", academyId)
      .eq("id", sessionId)
      .maybeSingle(),
    "Falha ao carregar a aula.",
  );
}

/** O aluno existe nesta academia (arquivado ou não)? */
export async function studentExists(academyId: string, studentId: string): Promise<boolean> {
  if (!isUuid(studentId)) return false;
  const supabase = await createClient();
  return found(
    supabase
      .from("students")
      .select("id")
      .eq("academy_id", academyId)
      .eq("id", studentId)
      .maybeSingle(),
    "Falha ao carregar o aluno.",
  );
}

/** Turmas NÃO arquivadas para selects (ex.: "Aula extra"): só id e nome. */
export async function listClassOptions(academyId: string): Promise<ClassOption[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("classes")
        .select("id, name", { count: "exact" })
        .eq("academy_id", academyId)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    CLASSES_ERROR,
  );
  return rows.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => byPtName(a.name, b.name));
}

/** Turma que o cadastro do aluno oferece. A idade só dá um aviso (D-S3-6). */
export type EnrollmentClass = {
  id: string;
  name: string;
  minAge: number | null;
  maxAge: number | null;
};

/** Turmas NÃO arquivadas, com a faixa etária, para matricular o aluno novo já no cadastro. */
export async function listEnrollmentClasses(academyId: string): Promise<EnrollmentClass[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("classes")
        .select("id, name, min_age, max_age", { count: "exact" })
        .eq("academy_id", academyId)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    CLASSES_ERROR,
  );
  return rows
    .map((c) => ({ id: c.id, name: c.name, minAge: c.min_age, maxAge: c.max_age }))
    .sort((a, b) => byPtName(a.name, b.name));
}

/** As turmas NÃO arquivadas com a grade ativa, para marcar a aula experimental num dia que existe. */
export async function listTrialClassOptions(
  academyId: string,
): Promise<(ClassOption & { schedules: ClassSchedule[] })[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("classes")
        .select("id, name, class_schedules(id, weekday, starts_at, duration_minutes, active)", {
          count: "exact",
        })
        .eq("academy_id", academyId)
        .eq("class_schedules.active", true)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    CLASSES_ERROR,
  );
  return rows
    .map((c) => ({ id: c.id, name: c.name, schedules: toSchedules(c.class_schedules) }))
    .sort((a, b) => byPtName(a.name, b.name));
}

/** Professores ATIVOS para selects (professor padrão da turma, professor da aula). */
export async function listInstructorOptions(academyId: string): Promise<InstructorOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("instructors")
    .select("id, full_name")
    .eq("academy_id", academyId)
    .eq("active", true)
    .order("full_name")
    .limit(PAGE_ROWS);
  if (error) throw new Error("Falha ao carregar professores.");
  return (data ?? [])
    .map((i) => ({ id: i.id, fullName: i.full_name }))
    .sort((a, b) => byPtName(a.fullName, b.fullName));
}

/** A turma com a grade ativa. A página e a conferência da tela velha leem igual. */
async function fetchClassRow(supabase: SupabaseServerClient, academyId: string, classId: string) {
  const { data, error } = await supabase
    .from("classes")
    .select(CLASS_COLUMNS)
    .eq("academy_id", academyId)
    .eq("id", classId)
    .eq("class_schedules.active", true)
    .maybeSingle();
  if (error) throw new Error(CLASS_ERROR);
  return data;
}

/**
 * Só o que o formulário de edição grava da turma, para saveClassAction conferir se a tela de quem
 * está salvando ainda vale (classVersion). null quando a turma não existe nesta academia.
 */
export async function getClassFormSource(
  academyId: string,
  classId: string,
): Promise<ClassFormSource | null> {
  if (!isUuid(classId)) return null;
  const c = await fetchClassRow(await createClient(), academyId, classId);
  if (!c) return null;
  return {
    name: c.name,
    audience: c.audience,
    minAge: c.min_age,
    maxAge: c.max_age,
    capacity: c.capacity,
    defaultInstructor: toInstructor(c.instructors),
    schedules: toSchedules(c.class_schedules),
  };
}

/**
 * Turma com a grade ativa, as matrículas abertas e as últimas aulas. As contagens de presença
 * das aulas só vêm para quem vê o detalhe (can.seeAttendanceDetails); para o financeiro a
 * tabela attendance nem é consultada. null quando a turma não existe nesta academia.
 */
export async function getClass(
  academyId: string,
  classId: string,
  opts: { role: AcademyRole },
): Promise<ClassDetail | null> {
  if (!isUuid(classId)) return null;
  const supabase = await createClient();
  const c = await fetchClassRow(supabase, academyId, classId);
  if (!c) return null;

  const [enrollments, sessions, { timezone }] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("class_enrollments")
          .select(
            "id, student_id, starts_on, students(id, full_name, registration_number, birth_date, status, archived_at)",
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          .eq("class_id", classId)
          .is("ends_on", null)
          .order("id")
          .range(from, to),
      CLASS_ERROR,
    ),
    supabase
      .from("class_sessions")
      .select(
        "id, schedule_id, session_date, starts_at, duration_minutes, status, cancel_reason, instructors(id, full_name, active)",
      )
      .eq("academy_id", academyId)
      .eq("class_id", classId)
      .order("starts_at", { ascending: false })
      .order("id")
      .limit(CLASS_RECENT_SESSIONS),
    getAcademySettings(academyId),
  ]);
  if (sessions.error) throw new Error(CLASS_ERROR);
  const sessionRows = sessions.data ?? [];
  const counts = can.seeAttendanceDetails(opts.role)
    ? await attendanceCountsBySession(
        supabase,
        academyId,
        sessionRows.map((s) => s.id),
        CLASS_ERROR,
      )
    : null;
  const today = todayIn(timezone);

  return {
    id: c.id,
    name: c.name,
    audience: c.audience,
    minAge: c.min_age,
    maxAge: c.max_age,
    capacity: c.capacity,
    archived: c.archived_at !== null,
    defaultInstructor: toInstructor(c.instructors),
    schedules: toSchedules(c.class_schedules),
    enrollments: enrollments
      .map((e) => ({
        enrollmentId: e.id,
        studentId: e.students.id,
        fullName: e.students.full_name,
        registrationNumber: e.students.registration_number,
        studentStatus: e.students.status,
        archived: e.students.archived_at !== null,
        startsOn: e.starts_on,
        age: ageOn(e.students.birth_date, today),
        outOfAgeRange: isOutsideAgeRange(e.students.birth_date, today, c.min_age, c.max_age),
      }))
      .sort(
        (a, b) => byPtName(a.fullName, b.fullName) || a.registrationNumber - b.registrationNumber,
      ),
    recentSessions: sessionRows.map((s) => {
      const startTime = formatTimeInZone(s.starts_at, timezone);
      const sessionCounts = counts?.get(s.id);
      return {
        id: s.id,
        scheduleId: s.schedule_id,
        isExtra: s.schedule_id === null,
        sessionDate: s.session_date,
        startsAt: s.starts_at,
        startTime,
        endTime: endTimeHHMM(startTime, s.duration_minutes),
        durationMinutes: s.duration_minutes,
        status: s.status,
        cancelReason: s.cancel_reason,
        instructor: toInstructor(s.instructors),
        counts: counts
          ? {
              present: sessionCounts?.present ?? 0,
              absent: sessionCounts?.absent ?? 0,
              excused: sessionCounts?.excused ?? 0,
            }
          : null,
      };
    }),
    today,
    timezone,
  };
}

// ---------------------------------------------------------------- matrículas

/** Turmas em que o aluno está matriculado agora (matrículas abertas), por nome da turma. */
export async function listStudentEnrollments(
  academyId: string,
  studentId: string,
): Promise<StudentEnrollment[]> {
  if (!isUuid(studentId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("class_enrollments")
    .select("class_id, starts_on, classes!inner(id, name, archived_at)")
    .eq("academy_id", academyId)
    .eq("student_id", studentId)
    .is("ends_on", null)
    .limit(PAGE_ROWS);
  if (error) throw new Error(ENROLLMENTS_ERROR);
  return (data ?? [])
    .map((e) => ({
      classId: e.classes.id,
      className: e.classes.name,
      classArchived: e.classes.archived_at !== null,
      startsOn: e.starts_on,
    }))
    .sort((a, b) => byPtName(a.className, b.className));
}

/** Em quantas turmas o aluno já entrou, contando as que deixou. */
export async function countJoinedClasses(academyId: string, studentId: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("class_enrollments")
    .select("class_id")
    .eq("academy_id", academyId)
    .eq("student_id", studentId)
    .limit(PAGE_ROWS);
  if (error) throw new Error(ENROLLMENTS_ERROR);
  return new Set(data.map((e) => e.class_id)).size;
}

/**
 * Turmas NÃO arquivadas em que o aluno ainda não está matriculado (select "Matricular em
 * turma" da ficha), com o aviso de faixa etária calculado para hoje. Lista vazia quando o aluno
 * não existe nesta academia.
 */
export async function listEnrollableClasses(
  academyId: string,
  studentId: string,
): Promise<EnrollableClass[]> {
  if (!isUuid(studentId)) return [];
  const supabase = await createClient();
  const [student, classes, enrolled, { timezone }] = await Promise.all([
    supabase
      .from("students")
      .select("birth_date")
      .eq("academy_id", academyId)
      .eq("id", studentId)
      .maybeSingle(),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("classes")
          .select("id, name, min_age, max_age", { count: "exact" })
          .eq("academy_id", academyId)
          .is("archived_at", null)
          .order("name")
          .order("id")
          .range(from, to),
      ENROLLMENTS_ERROR,
    ),
    supabase
      .from("class_enrollments")
      .select("class_id")
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .is("ends_on", null)
      .limit(PAGE_ROWS),
    getAcademySettings(academyId),
  ]);
  if (student.error || enrolled.error) throw new Error(ENROLLMENTS_ERROR);
  if (!student.data) return [];
  const birthDate = student.data.birth_date;
  const today = todayIn(timezone);
  const taken = new Set((enrolled.data ?? []).map((e) => e.class_id));
  return classes
    .filter((c) => !taken.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      minAge: c.min_age,
      maxAge: c.max_age,
      outOfAgeRange: isOutsideAgeRange(birthDate, today, c.min_age, c.max_age),
    }))
    .sort((a, b) => byPtName(a.name, b.name));
}

/**
 * Alunos para "Matricular aluno" na turma: podem treinar (não arquivados; experimental, ativo
 * ou trancado), sem matrícula aberta nesta turma, por nome ou matrícula; até
 * STUDENT_SEARCH_LIMIT, com o aviso de faixa etária para hoje. null quando a turma não existe
 * nesta academia; lista vazia quando não há o que buscar (studentSearchTerm).
 */
export async function searchEnrollmentCandidates(
  academyId: string,
  classId: string,
  query: string,
): Promise<EnrollmentCandidate[] | null> {
  if (!isUuid(classId)) return null;
  const supabase = await createClient();
  const { data: c, error } = await supabase
    .from("classes")
    .select("id, min_age, max_age")
    .eq("academy_id", academyId)
    .eq("id", classId)
    .maybeSingle();
  if (error) throw new Error(SEARCH_ERROR);
  if (!c) return null;
  if (!studentSearchTerm(query)) return [];

  const [enrolled, { timezone }] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("class_enrollments")
          .select("id, student_id", { count: "exact" })
          .eq("academy_id", academyId)
          .eq("class_id", classId)
          .is("ends_on", null)
          .order("id")
          .range(from, to),
      SEARCH_ERROR,
    ),
    getAcademySettings(academyId),
  ]);
  const exclude = new Set(enrolled.map((e) => e.student_id));
  const rows = await searchEligibleStudents(supabase, academyId, query, exclude);
  const today = todayIn(timezone);
  return rows.map((s) => ({
    id: s.id,
    fullName: s.full_name,
    registrationNumber: s.registration_number,
    age: ageOn(s.birth_date, today),
    outOfAgeRange: isOutsideAgeRange(s.birth_date, today, c.min_age, c.max_age),
  }));
}
