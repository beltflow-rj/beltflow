import { describe, expect, it } from "vitest";

import {
  type AcademyRole,
  assignableRoles,
  canManageRole,
  canManageTeam,
} from "@/lib/permissions/roles";

const ALL: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

// Matriz esperada — deve ser idêntica a private.can_manage_role no banco.
const EXPECTED: Record<AcademyRole, AcademyRole[]> = {
  owner: ["admin", "instructor", "financial"],
  admin: ["instructor", "financial"],
  instructor: [],
  financial: [],
};

describe("canManageRole", () => {
  for (const actor of ALL) {
    for (const target of ALL) {
      const expected = EXPECTED[actor].includes(target);
      it(`${actor} → ${target}: ${expected ? "permitido" : "negado"}`, () => {
        expect(canManageRole(actor, target)).toBe(expected);
      });
    }
  }

  it("ninguém gerencia o papel de dono", () => {
    for (const actor of ALL) expect(canManageRole(actor, "owner")).toBe(false);
  });
});

describe("assignableRoles / canManageTeam", () => {
  it("lista apenas papéis gerenciáveis", () => {
    expect(assignableRoles("owner")).toEqual(["admin", "instructor", "financial"]);
    expect(assignableRoles("admin")).toEqual(["instructor", "financial"]);
    expect(assignableRoles("instructor")).toEqual([]);
    expect(canManageTeam("financial")).toBe(false);
  });
});
