import { describe, expect, it } from "vitest";

import { type AcademyRole, can } from "@/lib/permissions/roles";

// Sprint 07a, seção 6 do plano: quem da equipe convida, vê a situação do acesso ao portal e
// confere o vínculo do responsável. O portal em si não usa esta matriz (requirePortal).

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
const allowed = (check: (r: AcademyRole) => boolean) => ROLES.filter((r) => check(r));

describe("can.* do portal (Sprint 07a)", () => {
  it("managePortalAccess: dono e admin; o professor não convida (D-S7-4)", () => {
    expect(allowed(can.managePortalAccess)).toEqual(["owner", "admin"]);
  });

  it("seePortalAccess: dono, admin e professor; o financeiro não", () => {
    expect(allowed(can.seePortalAccess)).toEqual(["owner", "admin", "instructor"]);
  });

  it("verifyGuardianLink: dono e admin", () => {
    expect(allowed(can.verifyGuardianLink)).toEqual(["owner", "admin"]);
  });

  it("quem convida também vê a situação", () => {
    for (const role of ROLES)
      if (can.managePortalAccess(role)) expect(can.seePortalAccess(role)).toBe(true);
  });
});
