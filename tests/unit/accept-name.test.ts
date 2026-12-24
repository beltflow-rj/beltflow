import { beforeEach, describe, expect, it, vi } from "vitest";

// Ensaio de 24/12/2026 (PD-1): conta criada no painel do Supabase nasce sem nome, e na academia a pessoa
// virava "Sem nome". Os dois aceites (equipe e portal) gravam o nome antes de aceitar.

const TOKEN = "A".repeat(43);
const mocks = vi.hoisted(() => ({
  fullName: "",
  /** O que chegou ao banco, na ordem. */
  calls: [] as unknown[],
  updateError: null as { message: string } | null,
  rpcError: null as { message: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {},
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/env", () => ({ siteUrl: (path: string) => path }));
vi.mock("@/lib/data/academies", () => ({ requireAcademy: async () => {} }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u1", email: "a@beltflow.test", fullName: mocks.fullName }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => ({
      update: (row: unknown) => ({
        eq: async (column: string, value: string) => {
          mocks.calls.push([table, row, column, value]);
          return { error: mocks.updateError };
        },
      }),
    }),
    rpc: async (name: string) => {
      mocks.calls.push(name);
      return mocks.rpcError
        ? { data: null, error: mocks.rpcError }
        : { data: "academia-a", error: null };
    },
  }),
}));

const { acceptInvitationAction } = await import("@/features/invitations/actions");
const { acceptPortalInvitationAction } = await import("@/features/portal/actions");
const { PORTAL_TERMS_VERSION } = await import("@/components/portal/terms");

const DOORS = [
  {
    name: "equipe",
    accept: acceptInvitationAction,
    rpc: "accept_invitation",
    to: "/app/academia-a",
  },
  {
    name: "portal",
    accept: acceptPortalInvitationAction,
    rpc: "accept_portal_invitation",
    to: "/portal?bem-vindo=1",
  },
];
const form = (fullName?: string) => {
  const data = new FormData();
  data.set("accept_terms", "on");
  data.set("terms_version", PORTAL_TERMS_VERSION);
  if (fullName !== undefined) data.set("fullName", fullName);
  return data;
};
const idle = { status: "idle" as const };
const saved = (name: string) => ["profiles", { full_name: name }, "id", "u1"];

beforeEach(() => {
  mocks.fullName = "";
  mocks.calls = [];
  mocks.updateError = null;
  mocks.rpcError = null;
});

describe.each(DOORS)("aceite do convite ($name)", ({ accept, rpc, to }) => {
  it("conta sem nome: aceita e depois grava o nome na própria conta", async () => {
    await expect(accept(TOKEN, idle, form("  Rafael Costa "))).rejects.toThrow(
      `NEXT_REDIRECT ${to}`,
    );
    expect(mocks.calls).toEqual([rpc, saved("Rafael Costa")]);
  });

  it.each(["", "  ", "R"])("conta sem nome e nome %j: pede, e não aceita", async (name) => {
    const state = await accept(TOKEN, idle, form(name));
    expect(state).toMatchObject({
      status: "error",
      fieldErrors: { fullName: ["Informe seu nome completo."] },
    });
    expect(mocks.calls).toEqual([]);
  });

  it("falha ao gravar o nome: o acesso já vale, e a pessoa entra", async () => {
    mocks.updateError = { message: "x" };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(accept(TOKEN, idle, form("Rafael Costa"))).rejects.toThrow(`NEXT_REDIRECT ${to}`);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("convite recusado (conta de outra pessoa): não troca o nome dela, e o digitado continua no campo", async () => {
    mocks.rpcError = { message: "x" };
    expect(await accept(TOKEN, idle, form("Rafael Costa"))).toMatchObject({
      status: "error",
      values: { fullName: "Rafael Costa" },
    });
    expect(mocks.calls).toEqual([rpc]);
  });

  it("conta que já tem nome: aceita sem mexer nele", async () => {
    mocks.fullName = "Rafael Costa";
    await expect(accept(TOKEN, idle, form())).rejects.toThrow(`NEXT_REDIRECT ${to}`);
    expect(mocks.calls).toEqual([rpc]);
  });
});
