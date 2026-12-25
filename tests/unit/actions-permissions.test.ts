import { describe, expect, it } from "vitest";

import { ALERT_KINDS, type AlertKind } from "@/lib/actions/domain";
import {
  type AcademyRole,
  alertKindsFor,
  alertKindsForMembership,
  can,
  GRADUATION_APPROVE,
} from "@/lib/permissions/roles";

// Sprint 08a — a matriz das Ações (plano, tabela 6; D-S8-3). O espelho do banco
// (private.alert_kinds_for e o require_role das RPCs) é conferido no db-mirror quando a migration
// existir; aqui fica a tabela do plano escrita à mão, linha por linha.

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

describe("can.* da Sprint 08a", () => {
  it.each([
    ["seeActions", ["owner", "admin", "instructor", "financial"]],
    ["configureActions", ["owner"]],
    ["seeResults", ["owner", "admin"]],
    ["setContactOptOut", ["owner", "admin"]],
  ] as const)("%s: %j", (permission, roles) => {
    expect(ROLES.filter((r) => can[permission](r))).toEqual(roles);
  });
});

describe("can.* da Sprint 15", () => {
  it('seeNeverCame ("Ainda não vieram", D-S15-3): só dono e administrador', () => {
    expect(ROLES.filter((r) => can.seeNeverCame(r))).toEqual(["owner", "admin"]);
  });

  it("quem vê a lista também lê as presenças no banco: sem isso, ela voltaria sempre vazia", () => {
    for (const role of ROLES.filter((r) => can.seeNeverCame(r)))
      expect(can.seeAttendanceDetails(role), role).toBe(true);
  });
});

describe("alertKindsFor = tabela 6 do plano", () => {
  // [tipo, dono, admin, professor, professor que aprova, financeiro]
  const TABLE: [AlertKind, boolean, boolean, boolean, boolean, boolean][] = [
    ["absence_short", true, true, true, true, false],
    ["absence_long", true, true, true, true, false],
    ["invoice_overdue", true, true, false, false, true],
    ["lead_unattended", true, true, false, false, false],
    ["graduation_ready", true, false, false, true, false],
    ["certificate_pending", true, true, true, true, false],
    ["class_low_attendance", true, true, false, false, false],
  ];

  it("cobre todos os tipos", () => {
    expect(TABLE.map(([kind]) => kind)).toEqual([...ALERT_KINDS]);
  });

  it.each(TABLE)("%s", (kind, owner, admin, instructor, approver, financial) => {
    expect(alertKindsFor("owner", false).includes(kind)).toBe(owner);
    expect(alertKindsFor("owner", true).includes(kind)).toBe(owner);
    expect(alertKindsFor("admin", false).includes(kind)).toBe(admin);
    // A marca de aprovador não muda nada para o admin nem para o financeiro.
    expect(alertKindsFor("admin", true).includes(kind)).toBe(admin);
    expect(alertKindsFor("instructor", false).includes(kind)).toBe(instructor);
    expect(alertKindsFor("instructor", true).includes(kind)).toBe(approver);
    expect(alertKindsFor("financial", false).includes(kind)).toBe(financial);
    expect(alertKindsFor("financial", true).includes(kind)).toBe(financial);
  });

  it("devolve na ordem de ALERT_KINDS, sem repetição", () => {
    for (const role of ROLES)
      for (const approver of [false, true]) {
        const kinds = alertKindsFor(role, approver);
        expect(kinds).toEqual(ALERT_KINDS.filter((k) => kinds.includes(k)));
        expect(new Set(kinds).size).toBe(kinds.length);
      }
  });

  it("todo papel que vê Ações vê pelo menos um tipo", () => {
    for (const role of ROLES.filter((r) => can.seeActions(r)))
      expect(alertKindsFor(role, false).length).toBeGreaterThan(0);
  });

  it("papel desconhecido não vê nada", () => {
    expect(alertKindsFor("student" as AcademyRole, true)).toEqual([]);
  });

  it("alertKindsForMembership: a marca graduation.approve dá ao professor o pronto para avaliação", () => {
    expect(alertKindsForMembership("instructor", [])).not.toContain("graduation_ready");
    expect(alertKindsForMembership("instructor", [GRADUATION_APPROVE])).toContain(
      "graduation_ready",
    );
    expect(alertKindsForMembership("admin", [GRADUATION_APPROVE])).not.toContain(
      "graduation_ready",
    );
    expect(alertKindsForMembership("owner", [])).toContain("graduation_ready");
  });
});
