import { type SessionStatus, sessionWindowEndsAt } from "@/lib/classes/domain";
import type { Database } from "@/types/database";

export type AcademyRole = Database["public"]["Enums"]["academy_role"];
export type MembershipStatus = Database["public"]["Enums"]["membership_status"];

export const ROLE_LABELS: Record<AcademyRole, string> = {
  owner: "Dono / Mestre",
  admin: "Administrador",
  instructor: "Professor",
  financial: "Financeiro",
};

export const STATUS_LABELS: Record<MembershipStatus, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  removed: "Removido",
};

/**
 * Espelho de private.can_manage_role (SQL). O banco é a fonte de verdade;
 * esta função só decide o que a interface oferece. Testado em tests/unit.
 */
export function canManageRole(actor: AcademyRole, target: AcademyRole): boolean {
  switch (actor) {
    case "owner":
      return target === "admin" || target === "instructor" || target === "financial";
    case "admin":
      return target === "instructor" || target === "financial";
    default:
      return false;
  }
}

export function assignableRoles(actor: AcademyRole): AcademyRole[] {
  return (["admin", "instructor", "financial"] as const).filter((r) => canManageRole(actor, r));
}

export function canManageTeam(actor: AcademyRole): boolean {
  return assignableRoles(actor).length > 0;
}

// ---------------------------------------------------------------------------
// Sprint 02 — alunos, responsáveis, professores e configurações.
// Espelho das checagens das RPCs (supabase/migrations/20261219000100_students.sql).
// ---------------------------------------------------------------------------
export type StudentStatus = Database["public"]["Enums"]["student_status"];

const STAFF_WRITERS: AcademyRole[] = ["owner", "admin", "instructor"];
const MANAGERS: AcademyRole[] = ["owner", "admin"];
const EVERY_ROLE: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

export const can = {
  editStudents: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeNotes: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seePhotos: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  archiveStudents: (r: AcademyRole) => MANAGERS.includes(r),
  editGuardians: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  linkGuardians: (r: AcademyRole) => MANAGERS.includes(r),
  manageInstructors: (r: AcademyRole) => MANAGERS.includes(r),
  editSettings: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 03 (turmas e chamada): RPCs de cada permissão no bloco do fim do arquivo.
  manageClasses: (r: AcademyRole) => MANAGERS.includes(r),
  manageEnrollments: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  takeAttendance: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeAttendanceDetails: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeAttendanceRate: (r: AcademyRole) => EVERY_ROLE.includes(r),
};

/** Status para os quais o papel pode mudar um aluno que está em `from`. */
export function allowedStatusTargets(role: AcademyRole, from: StudentStatus): StudentStatus[] {
  if (!can.editStudents(role)) return [];
  const all: StudentStatus[] = ["experimental", "active", "on_leave", "inactive", "cancelled"];
  return all.filter((to) => {
    if (to === from) return false;
    if (role === "instructor" && (to === "cancelled" || from === "cancelled")) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Sprint 03 — turmas, grade, matrícula na turma, chamada e frequência.
// Espelho das checagens das RPCs e da RLS
// (supabase/migrations/20261220000100_classes_attendance.sql):
//   manageClasses         save_class, set_class_archived              dono, admin
//   manageEnrollments     enroll_student, unenroll_student            dono, admin, professor (D-S3-2)
//   takeAttendance        open_session, record_attendance,
//                         close_session, cancel_session,
//                         set_session_instructor                      dono, admin, professor
//   seeAttendanceDetails  RLS attendance_select                       dono, admin, professor (D-S3-10)
//   seeAttendanceRate     student_attendance_summary                  todos os papéis (D-S3-10); o
//                         financeiro só os últimos 30 dias até hoje (canChooseAttendancePeriod)
// ---------------------------------------------------------------------------

/** O que canEditSession precisa saber da aula (colunas de class_sessions). */
export type EditableSession = {
  startsAt: string | Date;
  durationMinutes: number;
  status: SessionStatus;
};

/**
 * O papel pode mexer na chamada desta aula agora (registrar ou corrigir presenças, fechar,
 * trocar o professor)? Aula cancelada não aceita chamada. Dono e admin mexem a qualquer
 * tempo; o professor só até 48 h depois do FIM da aula, inclusive (private.session_window_open,
 * D-S3-4), com a aula aberta ou já fechada. O banco confere de novo: isto só decide o que a
 * interface oferece.
 */
export function canEditSession(
  role: AcademyRole,
  session: EditableSession,
  now: Date = new Date(),
): boolean {
  if (session.status === "cancelled" || !can.takeAttendance(role)) return false;
  if (MANAGERS.includes(role)) return true;
  return now.getTime() <= sessionWindowEndsAt(session.startsAt, session.durationMinutes).getTime();
}

/**
 * O papel escolhe o período de student_attendance_summary? Quem vê o detalhe das presenças
 * (dono, admin e professor) pede qualquer período de até 366 dias. Quem só vê o percentual (o
 * financeiro, D-S3-10) recebe apenas lastNDaysRange(hoje, ATTENDANCE_RATE_DAYS): outro período
 * dá `forbidden`. Com o período à escolha (um dia só, ou janelas de 30 dias que deslizam), as
 * contagens remontariam a chamada dia a dia.
 */
export function canChooseAttendancePeriod(role: AcademyRole): boolean {
  return can.seeAttendanceDetails(role);
}
