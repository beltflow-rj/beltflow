import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: os convites da equipe que ninguém aceitou, com quem convidou
// (src/lib/data/invitations.ts). Os de dono estão em platform-owner-invitations.test.ts.

const mocks = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as { message: string } | null },
  columns: "",
}));

/** Consulta falsa do PostgREST: qualquer filtro devolve ela mesma; o await dá o resultado. */
function query(): unknown {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then") return (resolve: (value: unknown) => void) => resolve(mocks.result);
        return () => proxy;
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: (columns: string) => {
        mocks.columns = columns;
        return query();
      },
    }),
  }),
}));

const { getTeamInvitations } = await import("@/lib/data/invitations");

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const row = (profiles: { full_name: string } | null) => ({
  id: "55555555-0000-4000-8000-000000000001",
  email: "professora@beltflow.test",
  role: "instructor",
  expires_at: "2026-12-29T12:00:00Z",
  profiles,
});

beforeEach(() => {
  mocks.result = { data: [], error: null };
  mocks.columns = "";
});

describe("getTeamInvitations", () => {
  it("diz quem convidou; null quando a RLS não mostra o nome ou ele está vazio", async () => {
    mocks.result.data = [row({ full_name: "Ana Dona" }), row(null), row({ full_name: "" })];
    const invitations = await getTeamInvitations(ACADEMY);
    expect(invitations.map((i) => i.invitedByName)).toEqual(["Ana Dona", null, null]);
    expect(invitations[0]).toEqual({
      id: "55555555-0000-4000-8000-000000000001",
      email: "professora@beltflow.test",
      role: "instructor",
      expiresAt: "2026-12-29T12:00:00Z",
      invitedByName: "Ana Dona",
    });
    // O banco guarda só o hash do link, e nem ele sai daqui.
    expect(mocks.columns).not.toContain("token");
  });

  it("falha do banco lança, em vez de dizer que não há convites", async () => {
    mocks.result = { data: null, error: { message: "falha" } };
    await expect(getTeamInvitations(ACADEMY)).rejects.toThrow("Falha ao carregar os convites.");
  });
});
