import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07a — as Server Actions do portal (src/features/portal/actions.ts):
// - a academia vem SEMPRE da URL (requireAcademy): um academy_id ou p_academy_id no formulário é
//   ignorado;
// - o papel é conferido antes da RPC (só para a mensagem; o banco decide);
// - o convite devolve o link e a mensagem pronta, sem outro dado pessoal;
// - o aceite exige a caixa marcada e a versão dos termos em vigor, e vai ao portal da academia;
// - o `next` do login no convite passa pelo safeNextPath (sem redirecionamento aberto).

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const OTHER_ACADEMY_ID = "11111111-0000-4000-8000-0000000000bb";
const STUDENT = "22222222-0000-4000-8000-000000000001";
const GUARDIAN = "44444444-0000-4000-8000-000000000001";
const INVITATION = "55555555-0000-4000-8000-000000000001";
const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  user: true,
  rpc: vi.fn(),
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
  /** O responsável como está no cadastro agora. */
  guardian: null as { fullName: string; email: string | null } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mocks.revalidated.push(path),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/env", () => ({
  siteUrl: (path: string) => new URL(path, "https://beltflow.test").toString(),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: mocks.role, permissions: [] },
      user: { id: "u", email: "dono@beltflow.test", fullName: "Dono" },
    };
  },
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Manaus" }),
  getGuardian: async () => mocks.guardian,
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async (next?: string) => {
    if (!mocks.user) throw new Error(`NEXT_REDIRECT /login?next=${encodeURIComponent(next ?? "")}`);
    return { id: "u", email: "aluno@beltflow.test", fullName: "Aluno" };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      return mocks.rpcResult;
    },
  }),
}));

const actions = await import("@/features/portal/actions");
const { PORTAL_TERMS_VERSION } = await import("@/components/portal/terms");
const { portalInviteMessage } = await import("@/features/portal/form-data");
const { safeNextPath } = await import("@/lib/validations/schemas");
const { translateDbError } = await import("@/lib/errors");

const idle = { status: "idle" as const };

/** Formulário com campos que tentam escolher a academia (devem ser ignorados). */
function hostileForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set("academy_id", OTHER_ACADEMY_ID);
  form.set("p_academy_id", OTHER_ACADEMY_ID);
  form.set("academySlug", "academia-b");
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return form;
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.user = true;
  mocks.rpc.mockReset();
  mocks.rpcResult = { data: null, error: null };
  mocks.revalidated = [];
  mocks.guardian = null;
});

describe("convidar para o portal", () => {
  it("usa a academia da URL e ignora academy_id do formulário; devolve link e mensagem", async () => {
    mocks.rpcResult = { data: [{ invitation_id: INVITATION, token: TOKEN }], error: null };
    const result = await actions.createPortalInvitationAction(
      ACADEMY.slug,
      "student",
      STUDENT,
      idle,
      hostileForm({ email: "outro@exemplo.com" }),
    );
    expect(mocks.rpc).toHaveBeenCalledWith("create_portal_invitation", {
      p_academy_id: ACADEMY.id,
      p_kind: "student",
      p_target_id: STUDENT,
    });
    expect(result.status).toBe("success");
    const link = `https://beltflow.test/invite/portal/${TOKEN}`;
    expect(result.data).toEqual({
      invitationId: INVITATION,
      inviteUrl: link,
      message: `Oi! A Academia A usa o BeltFlow. Por ele, você acompanha a sua frequência, a sua graduação e as suas mensalidades. Link: ${link}`,
      expiresAt: null,
    });
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/students/${STUDENT}`);
  });

  it("a mensagem pronta só tem o nome da academia e o link (nem nome nem e-mail)", () => {
    expect(portalInviteMessage("  Academia A ", "student", "https://x.test/l")).toBe(
      "Oi! A Academia A usa o BeltFlow. Por ele, você acompanha a sua frequência, a sua graduação e as suas mensalidades. Link: https://x.test/l",
    );
  });

  it.each(["instructor", "financial"])(
    "%s não convida (D-S7-4) e não chega ao banco",
    async (role) => {
      mocks.role = role;
      const result = await actions.createPortalInvitationAction(
        ACADEMY.slug,
        "guardian",
        GUARDIAN,
        idle,
        hostileForm(),
      );
      expect(result).toMatchObject({
        status: "error",
        message: translateDbError({ message: "forbidden" }),
      });
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it("tipo e id fora do formato não chegam ao banco", async () => {
    for (const [kind, id] of [
      ["admin", STUDENT],
      ["student", "x"],
    ] as const) {
      const result = await actions.createPortalInvitationAction(
        ACADEMY.slug,
        kind,
        id,
        idle,
        hostileForm(),
      );
      expect(result.status).toBe("error");
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("recusa do banco vira mensagem traduzida (menor sem conta)", async () => {
    mocks.rpcResult = { data: null, error: { message: "portal_minor_no_account" } };
    const result = await actions.createPortalInvitationAction(
      ACADEMY.slug,
      "student",
      STUDENT,
      idle,
      hostileForm(),
    );
    expect(result).toEqual({
      status: "error",
      message: translateDbError({ message: "portal_minor_no_account" }),
    });
  });

  it("no limite de 30 por hora, diz a hora em que volta, no fuso da academia", async () => {
    mocks.rpcResult = { data: null, error: { message: "rate_limited" } };
    const { message } = await actions.createPortalInvitationAction(
      ACADEMY.slug,
      "student",
      STUDENT,
      idle,
      hostileForm(),
    );
    const back = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Manaus",
      hour: "2-digit",
      minute: "2-digit",
    }).format((Math.floor(Date.now() / 3_600_000) + 1) * 3_600_000);
    expect(message).toContain("A academia já criou 30 convites nesta hora, o limite.");
    expect(message).toContain(`${back}.`);
  });

  it("slug de outra academia: 404 antes de qualquer coisa", async () => {
    await expect(
      actions.createPortalInvitationAction("academia-b", "student", STUDENT, idle, hostileForm()),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("revogar convite e acesso", () => {
  it("revogar o convite manda só o id do convite (o banco confere a academia dele)", async () => {
    const result = await actions.revokePortalInvitationAction(
      ACADEMY.slug,
      idle,
      hostileForm({ invitationId: INVITATION }),
    );
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_portal_invitation", {
      p_invitation_id: INVITATION,
    });
  });

  it("revogar o acesso usa a academia da URL", async () => {
    await actions.revokePortalAccessAction(ACADEMY.slug, "guardian", GUARDIAN, idle, hostileForm());
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_portal_access", {
      p_academy_id: ACADEMY.id,
      p_kind: "guardian",
      p_target_id: GUARDIAN,
    });
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/guardians/${GUARDIAN}/edit`);
  });

  it("o professor não revoga", async () => {
    mocks.role = "instructor";
    expect(
      (
        await actions.revokePortalInvitationAction(
          ACADEMY.slug,
          idle,
          hostileForm({ invitationId: INVITATION }),
        )
      ).status,
    ).toBe("error");
    expect(
      (
        await actions.revokePortalAccessAction(
          ACADEMY.slug,
          "student",
          STUDENT,
          idle,
          hostileForm(),
        )
      ).status,
    ).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("confirmar o vínculo do responsável", () => {
  it("o responsável vem da URL, o aluno do formulário", async () => {
    const result = await actions.verifyGuardianLinkAction(
      ACADEMY.slug,
      GUARDIAN,
      idle,
      hostileForm({ studentId: STUDENT }),
    );
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("verify_guardian_link", {
      p_student_id: STUDENT,
      p_guardian_id: GUARDIAN,
    });
  });

  it("vale para o e-mail que estava na pergunta: trocado no meio, recusa e mostra o novo", async () => {
    const verify = (email: string) =>
      actions.verifyGuardianLinkAction(
        ACADEMY.slug,
        GUARDIAN,
        idle,
        hostileForm({ studentId: STUDENT, email }),
      );
    mocks.guardian = { fullName: "Patrícia", email: "nova@exemplo.test" };
    const refused = await verify("antiga@exemplo.test");
    expect(refused.status).toBe("error");
    expect(refused.message).toContain("Agora é nova@exemplo.test. Confira de novo.");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidated).toEqual([`/app/${ACADEMY.slug}/guardians/${GUARDIAN}/edit`]);
    expect((await verify("nova@exemplo.test")).status).toBe("success");
    // Sem e-mail no cadastro, a pergunta diz "do cadastro".
    mocks.guardian = { fullName: "Patrícia", email: null };
    expect((await verify("")).status).toBe("success");
  });

  it("ninguém confere o próprio vínculo (a recusa do banco chega traduzida)", async () => {
    mocks.rpcResult = { data: null, error: { message: "cannot_verify_own_link" } };
    const result = await actions.verifyGuardianLinkAction(
      ACADEMY.slug,
      GUARDIAN,
      idle,
      hostileForm({ studentId: STUDENT }),
    );
    expect(result).toEqual({
      status: "error",
      message: translateDbError({ message: "cannot_verify_own_link" }),
    });
  });

  it.each(["instructor", "financial"])("%s não confere", async (role) => {
    mocks.role = role;
    const result = await actions.verifyGuardianLinkAction(
      ACADEMY.slug,
      GUARDIAN,
      idle,
      hostileForm({ studentId: STUDENT }),
    );
    expect(result.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("aceitar o convite do portal", () => {
  const acceptForm = (accept: string | null, version: string | null) => {
    const form = new FormData();
    if (accept !== null) form.set("accept_terms", accept);
    if (version !== null) form.set("terms_version", version);
    return form;
  };

  it("com a caixa marcada e a versão em vigor, aceita e vai à entrada do portal (E2E-07A-01)", async () => {
    mocks.rpcResult = { data: "academia-a", error: null };
    const accepted = actions.acceptPortalInvitationAction(
      TOKEN,
      idle,
      acceptForm("on", PORTAL_TERMS_VERSION),
    );
    // Nunca direto para /portal/<slug>: o responsável ainda não conferido daria 404 lá.
    await expect(accepted).rejects.toThrow(/^NEXT_REDIRECT \/portal\?bem-vindo=1$/);
    expect(mocks.rpc).toHaveBeenCalledWith("accept_portal_invitation", {
      p_token: TOKEN,
      p_terms_version: PORTAL_TERMS_VERSION,
    });
  });

  it.each([
    ["sem a caixa", null, PORTAL_TERMS_VERSION],
    ["versão antiga", "on", "2025-01-velha"],
    ["sem versão", "on", null],
  ])("%s: recusa sem chegar ao banco", async (_label, accept, version) => {
    const result = await actions.acceptPortalInvitationAction(
      TOKEN,
      idle,
      acceptForm(accept, version),
    );
    expect(result.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("token fora do formato: convite inválido", async () => {
    const result = await actions.acceptPortalInvitationAction(
      "../../app",
      idle,
      acceptForm("on", PORTAL_TERMS_VERSION),
    );
    expect(result).toEqual({ status: "error", message: "Convite inválido." });
  });

  it("anônimo vai ao login e volta para o convite", async () => {
    mocks.user = false;
    await expect(
      actions.acceptPortalInvitationAction(TOKEN, idle, acceptForm("on", PORTAL_TERMS_VERSION)),
    ).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/invite/portal/${TOKEN}`)}`);
  });

  it("e-mail de outra conta: a recusa chega traduzida, e a tela sabe oferecer a troca de conta", async () => {
    const refused = async (message: string) => {
      mocks.rpcResult = { data: null, error: { message } };
      return actions.acceptPortalInvitationAction(
        TOKEN,
        idle,
        acceptForm("on", PORTAL_TERMS_VERSION),
      );
    };
    expect(await refused("portal_invitation_email_mismatch")).toEqual({
      status: "error",
      message: translateDbError({ message: "portal_invitation_email_mismatch" }),
      data: { otherAccount: true },
    });
    // Nas outras recusas, outra conta não resolve.
    expect((await refused("portal_invitation_closed")).data).toBeUndefined();
  });

  it("slug fora do formato na resposta: vai à entrada do portal", async () => {
    mocks.rpcResult = { data: "//evil.example", error: null };
    await expect(
      actions.acceptPortalInvitationAction(TOKEN, idle, acceptForm("on", PORTAL_TERMS_VERSION)),
    ).rejects.toThrow(/^NEXT_REDIRECT \/portal\?bem-vindo=1$/);
  });
});

describe("safeNextPath do convite do portal (sem redirecionamento aberto)", () => {
  it("o caminho do convite volta inteiro", () => {
    expect(safeNextPath(`/invite/portal/${TOKEN}`)).toBe(`/invite/portal/${TOKEN}`);
    expect(safeNextPath("/portal/academia-a?aluno=x")).toBe("/portal/academia-a?aluno=x");
  });

  it.each([
    "https://evil.example/invite/portal/x",
    "//evil.example/invite/portal/x",
    "/\\evil.example",
    "/\t/evil.example",
    "invite/portal/x",
    "javascript:alert(1)",
  ])("%s cai no destino padrão", (value) => {
    expect(safeNextPath(value)).toBe("/app");
  });
});
