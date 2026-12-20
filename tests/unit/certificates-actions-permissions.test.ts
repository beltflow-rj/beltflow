import { describe, expect, it } from "vitest";

import {
  type AcademyRole,
  can,
  canApproveGraduation,
  canIssueCertificate,
  canRevokeCertificate,
  GRADUATION_APPROVE,
} from "@/lib/permissions/roles";

// Matriz da Sprint 06a (docs/sprints/sprint-06/CONTRACT_06A.md, seção 2). O db-mirror confere a
// mesma matriz contra as RPCs, a RLS e o Storage da migration dos certificados.

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
const me = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const PERMISSION_SETS: string[][] = [[], [GRADUATION_APPROVE], ["outra.permissao"]];

const EXPECTED = {
  seeCertificates: ["owner", "admin", "instructor"],
  seeCertificateSettings: ["owner", "admin"],
  editCertificateSettings: ["owner"],
} as const satisfies Record<string, readonly AcademyRole[]>;

describe("can.* dos certificados", () => {
  for (const [permission, roles] of Object.entries(EXPECTED) as [
    keyof typeof EXPECTED,
    readonly AcademyRole[],
  ][]) {
    for (const role of ROLES) {
      const expected = roles.includes(role);
      it(`${permission} → ${role}: ${expected ? "permitido" : "negado"}`, () => {
        expect(can[permission](role)).toBe(expected);
      });
    }
  }

  it("o financeiro não vê certificado nem o modelo (D-S4-13)", () => {
    expect(can.seeCertificates("financial")).toBe(false);
    expect(can.seeCertificateSettings("financial")).toBe(false);
    for (const permissions of PERMISSION_SETS)
      expect(canIssueCertificate("financial", permissions)).toBe(false);
  });

  it("quem edita o modelo vê o modelo; quem vê o modelo vê os certificados", () => {
    for (const role of ROLES) {
      if (can.editCertificateSettings(role)) expect(can.seeCertificateSettings(role)).toBe(true);
      if (can.seeCertificateSettings(role)) expect(can.seeCertificates(role)).toBe(true);
    }
  });
});

describe("canIssueCertificate", () => {
  it("emite quem aprova graduação: o dono, ou o professor com a marca", () => {
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS)
        expect(canIssueCertificate(role, permissions), `${role} ${permissions}`).toBe(
          canApproveGraduation(role, permissions),
        );
    expect(canIssueCertificate("owner", [])).toBe(true);
    expect(canIssueCertificate("instructor", [])).toBe(false);
    expect(canIssueCertificate("instructor", [GRADUATION_APPROVE])).toBe(true);
    expect(canIssueCertificate("admin", [GRADUATION_APPROVE])).toBe(false);
  });

  it("quem emite vê os certificados", () => {
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS)
        if (canIssueCertificate(role, permissions)) expect(can.seeCertificates(role)).toBe(true);
  });
});

describe("canRevokeCertificate", () => {
  it("o dono cancela qualquer certificado", () => {
    expect(canRevokeCertificate("owner", [], other, me)).toBe(true);
    expect(canRevokeCertificate("owner", [], me, me)).toBe(true);
  });

  it("o professor com a marca cancela só os que emitiu", () => {
    expect(canRevokeCertificate("instructor", [GRADUATION_APPROVE], me, me)).toBe(true);
    expect(canRevokeCertificate("instructor", [GRADUATION_APPROVE], other, me)).toBe(false);
  });

  it("sem a marca, o professor não cancela nem o que emitiu quando a tinha", () => {
    expect(canRevokeCertificate("instructor", [], me, me)).toBe(false);
  });

  it("admin e financeiro nunca cancelam", () => {
    for (const role of ["admin", "financial"] as const)
      for (const permissions of PERMISSION_SETS)
        for (const issuedBy of [me, other])
          expect(canRevokeCertificate(role, permissions, issuedBy, me)).toBe(false);
  });

  it("cancelar nunca vai além de emitir", () => {
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS)
        for (const issuedBy of [me, other])
          if (canRevokeCertificate(role, permissions, issuedBy, me))
            expect(canIssueCertificate(role, permissions)).toBe(true);
  });
});
