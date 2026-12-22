import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionState } from "@/lib/forms";

// Revisão antes do piloto: as ações da Equipe. O link do convite aparece uma vez só; o convite
// pendente que o banco recusa repetir precisa estar na lista para ser revogado; e a troca de papel
// que não deu certo volta com o papel escolhido.

const MEMBERSHIP = "22222222-0000-4000-8000-000000000001";
const TEAM = "/app/academia-demo/team";
const TOKEN = "A".repeat(43);

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    calls: [] as [string, unknown][],
    result: { data: null as unknown, error: null as { message: string } | null },
    revalidated: [] as string[],
    role: "owner",
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mocks.revalidated.push(p) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: "a", name: "Academia Demo", slug },
    membership: { role: mocks.role },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.calls.push([name, args]);
      return mocks.result;
    },
  }),
}));

const { changeMemberRoleAction, inviteMemberAction, removeMemberAction, revokeInvitationAction } =
  await import("@/features/team/actions");

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const idle = { status: "idle" } as const satisfies ActionState;

beforeEach(() => {
  mocks.calls = [];
  mocks.result = { data: null, error: null };
  mocks.revalidated = [];
  mocks.role = "owner";
});

describe("convidar", () => {
  const fields = { email: "professora@beltflow.test", role: "instructor" };
  const invite = () => inviteMemberAction("academia-demo", idle, form(fields));

  it("dá o link e avisa que ele não aparece de novo", async () => {
    mocks.result = { data: TOKEN, error: null };
    expect(await invite()).toEqual({
      status: "success",
      message:
        "Convite criado para professora@beltflow.test. Copie o link agora e envie para a pessoa: o link não aparece de novo.",
      data: { inviteUrl: `http://localhost:3000/invite/${TOKEN}` },
    });
    expect(mocks.revalidated).toEqual([TEAM]);
  });

  it("já existe um pendente: diz o que fazer, e a lista se atualiza para ele aparecer", async () => {
    mocks.result = { data: null, error: { message: "invitation_pending" } };
    const state = await invite();
    expect(state).toMatchObject({ status: "error", values: fields });
    expect(state.message).toContain("revogue o convite em Convites pendentes e crie outro");
    expect(state.message).not.toContain("peça ao dono");
    expect(mocks.revalidated).toEqual([TEAM]);
  });

  it("o administrador não revoga convite de administrador: a mensagem dá a saída dele", async () => {
    mocks.role = "admin";
    mocks.result = { data: null, error: { message: "invitation_pending" } };
    expect((await invite()).message).toMatch(
      /crie outro\. Se for um convite de administrador, peça ao dono\.$/,
    );
  });

  it("outro erro não mexe na lista", async () => {
    mocks.result = { data: null, error: { message: "already_member" } };
    expect(await invite()).toMatchObject({ status: "error", values: fields });
    expect(mocks.revalidated).toEqual([]);
  });
});

describe("trocar o papel", () => {
  const change = (role: string) =>
    changeMemberRoleAction("academia-demo", idle, form({ membershipId: MEMBERSHIP, role }));

  it("troca", async () => {
    expect(await change("financial")).toMatchObject({ status: "success" });
    expect(mocks.calls).toEqual([
      ["change_member_role", { p_membership_id: MEMBERSHIP, p_role: "financial" }],
    ]);
  });

  it("no erro, volta com o papel escolhido", async () => {
    mocks.result = { data: null, error: { message: "forbidden" } };
    expect(await change("financial")).toEqual({
      status: "error",
      message: "Você não tem permissão para esta ação.",
      values: { role: "financial" },
    });
  });

  it("dono não se dá por aqui: nem chega ao banco", async () => {
    expect(await change("owner")).toMatchObject({ status: "error" });
    expect(mocks.calls).toEqual([]);
  });
});

// A tela estava velha: a outra pessoa aceitou, ou alguém já tinha removido. A recusa atualiza a lista.
describe("a lista mudou com a tela aberta", () => {
  const revoke = () =>
    revokeInvitationAction("academia-demo", idle, form({ invitationId: MEMBERSHIP }));
  const remove = () =>
    removeMemberAction("academia-demo", idle, form({ membershipId: MEMBERSHIP }));
  const change = () =>
    changeMemberRoleAction(
      "academia-demo",
      idle,
      form({ membershipId: MEMBERSHIP, role: "financial" }),
    );

  it.each([
    [
      "revogar um convite já aceito",
      "invitation_closed",
      revoke,
      "Este convite já foi usado, revogado ou expirou. Se a pessoa aceitou, ela aparece em Membros.",
    ],
    [
      "remover quem já saiu",
      "membership_inactive",
      remove,
      "Esta pessoa já tinha saído da equipe.",
    ],
    [
      "trocar o papel de quem já saiu",
      "membership_inactive",
      change,
      "Este vínculo não está ativo.",
    ],
  ])("%s: diz o que houve e atualiza a lista", async (_, key, run, message) => {
    mocks.result = { data: null, error: { message: key } };
    expect(await run()).toMatchObject({ status: "error", message });
    expect(mocks.revalidated).toEqual([TEAM]);
  });

  it.each([
    ["revogar", revoke],
    ["remover", remove],
    ["trocar o papel", change],
  ])("%s: outro erro não mexe na lista; o sucesso atualiza", async (_, run) => {
    mocks.result = { data: null, error: { message: "forbidden" } };
    expect(await run()).toMatchObject({ status: "error" });
    expect(mocks.revalidated).toEqual([]);
    mocks.result = { data: null, error: null };
    expect(await run()).toMatchObject({ status: "success" });
    expect(mocks.revalidated).toEqual([TEAM]);
  });
});
