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
