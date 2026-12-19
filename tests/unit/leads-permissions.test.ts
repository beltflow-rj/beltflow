import { describe, expect, it } from "vitest";

import { type AcademyRole, can } from "@/lib/permissions/roles";

// Sprint 07b, seção 6 do plano: quem da equipe vê e trabalha os interessados, quem apaga, quem liga
// a turma no site e quem publica o site. A equipe BeltFlow edita o conteúdo (editSite) fora desta
// matriz (D-S7-6).

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
const allowed = (check: (r: AcademyRole) => boolean) => ROLES.filter((r) => check(r));

describe("can.* do CRM e do site (Sprint 07b)", () => {
  it("seeLeads e manageLeads: dono e admin; professor e financeiro não (D-S7-11)", () => {
    expect(allowed(can.seeLeads)).toEqual(["owner", "admin"]);
    expect(allowed(can.manageLeads)).toEqual(["owner", "admin"]);
  });

  it("deleteLead: só o dono (excluir, liberar e descartar a quarentena)", () => {
    expect(allowed(can.deleteLead)).toEqual(["owner"]);
  });

  it("showOnSite: dono e admin", () => {
    expect(allowed(can.showOnSite)).toEqual(["owner", "admin"]);
  });

  it("publishSite: só o dono", () => {
    expect(allowed(can.publishSite)).toEqual(["owner"]);
  });

  it("quem trabalha ou apaga um lead também vê os leads", () => {
    for (const role of ROLES) {
      if (can.manageLeads(role) || can.deleteLead(role)) expect(can.seeLeads(role)).toBe(true);
    }
  });
});
