import { describe, expect, it, vi } from "vitest";

// Sprint 07a — a situação do acesso ao portal do lado da equipe (src/lib/data/portal-access.ts):
// sem acesso, convite pendente com a validade (vencido também, para a tela oferecer um novo) e
// ativo desde o aceite do convite que ligou ESTA conta.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/data/students", () => ({ getAcademySettings: async () => ({}) }));

const { portalAccessFrom } = await import("@/lib/data/portal-access");

const PROFILE = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_PROFILE = "aaaaaaaa-0000-4000-8000-000000000002";
const inv = (over: Partial<Parameters<typeof portalAccessFrom>[1][number]> = {}) => ({
  id: "55555555-0000-4000-8000-000000000001",
  expires_at: "2026-12-26T12:00:00Z",
  accepted_at: null,
  accepted_by: null,
  revoked_at: null,
  ...over,
});

describe("portalAccessFrom", () => {
  it("sem conta e sem convite: sem acesso", () => {
    expect(portalAccessFrom(null, [])).toEqual({ state: "none" });
  });

  it("convite sem aceite e sem revogação: pendente, com a validade", () => {
    expect(portalAccessFrom(null, [inv()])).toEqual({
      state: "pending",
      invitationId: "55555555-0000-4000-8000-000000000001",
      expiresAt: "2026-12-26T12:00:00Z",
    });
  });

  it("convite revogado ou aceito por outra conta (acesso revogado depois): sem acesso", () => {
    expect(
      portalAccessFrom(null, [
        inv({ revoked_at: "2026-12-20T00:00:00Z" }),
        inv({ accepted_at: "2026-12-01T00:00:00Z", accepted_by: OTHER_PROFILE }),
      ]),
    ).toEqual({ state: "none" });
  });

  it("conta ligada: ativo desde o aceite do convite DESTA conta", () => {
    expect(
      portalAccessFrom(PROFILE, [
        inv({ accepted_at: "2026-12-15T10:00:00Z", accepted_by: PROFILE }),
        inv({ accepted_at: "2026-11-01T10:00:00Z", accepted_by: OTHER_PROFILE }),
      ]),
    ).toEqual({ state: "active", since: "2026-12-15T10:00:00Z" });
  });

  it("conta ligada sem convite aceito por ela: ativo, sem data", () => {
    expect(portalAccessFrom(PROFILE, [inv()])).toEqual({ state: "active", since: null });
  });
});
