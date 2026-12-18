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

export const can = {
  editStudents: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeNotes: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seePhotos: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  archiveStudents: (r: AcademyRole) => MANAGERS.includes(r),
  editGuardians: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  linkGuardians: (r: AcademyRole) => MANAGERS.includes(r),
  manageInstructors: (r: AcademyRole) => MANAGERS.includes(r),
  editSettings: (r: AcademyRole) => MANAGERS.includes(r),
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
