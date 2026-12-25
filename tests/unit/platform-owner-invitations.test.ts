import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type ActionState, initialActionState } from "@/lib/forms";

// Revisão antes do piloto: o dono que ainda não entrou. A Plataforma mostra a situação do convite dele
// e gera outro (link perdido, vencido ou no e-mail errado); a falha de leitura não vira lista vazia
// nem "página não encontrada"; e quem não é da BeltFlow não vê nem faz nada disso.

const LOST = "11111111-0000-4000-8000-000000000001";
const LATE = "11111111-0000-4000-8000-000000000002";
const BARE = "11111111-0000-4000-8000-000000000003";
const CLOSED = "11111111-0000-4000-8000-000000000004";
const OWNED = "11111111-0000-4000-8000-000000000005";
const TOKEN = "A".repeat(43);

type Result = { data: unknown; error: { message: string } | null };

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    admin: async (): Promise<boolean> => true,
    academies: { data: [], error: null } as { data: unknown; error: { message: string } | null },
    rpc: {} as Record<string, { data: unknown; error: { message: string } | null }>,
    calls: [] as [string, unknown][],
    revalidated: [] as string[],
    /** A resposta da ação, como se a pessoa já tivesse enviado o formulário. */
    answer: null as object | null,
    /** A resposta em que o passo foi aberto: aqui não há navegador para tocar no botão. */
    openedAt: null as object | null,
    /** As academias com o convite trocado nesta visita. */
    replaced: [] as string[],
  };
});

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) =>
      react.useState(
        initial === null ? mocks.openedAt : Array.isArray(initial) ? mocks.replaced : initial,
      ),
    useActionState: (...args: Parameters<typeof react.useActionState>) => {
      const [state, run, pending] = react.useActionState(...args);
      return [mocks.answer ?? state, run, pending];
    },
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mocks.revalidated.push(p) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u", email: "equipe@beltflow.test", fullName: "Equipe" }),
  checkPlatformAdmin: () => mocks.admin(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ order: async () => mocks.academies }) }),
    rpc: async (name: string, args?: unknown) => {
      mocks.calls.push([name, args]);
      return mocks.rpc[name] ?? { data: [], error: null };
    },
  }),
}));
vi.mock("@/components/app/authed-shell", () => ({
  AuthedShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/certificates/degree-certificates-toggle", () => ({
  DegreeCertificatesToggle: () => null,
}));

const { default: PlatformPage } = await import("../../src/app/platform/page");
const { CreateAcademyForm } = await import("../../src/app/platform/create-academy-form");
const { ReplacedInvitesProvider } = await import("../../src/app/platform/replaced-invites");
const { goneRowResult } = await import("@/components/app/row-results");
const { ReissueOwnerInvitation } = await import("../../src/app/platform/owner-invitation");
const { createAcademyAction, reissueOwnerInvitationAction } =
  await import("@/features/platform/actions");
const { platformOwnerInvitations } = await import("@/lib/data/invitations");

const academy = (id: string, name: string, status = "active") => ({
  id,
  name,
  slug: `academia-${id.slice(-1)}`,
  status,
  created_at: "2026-12-10T12:00:00Z",
  degree_certificates: false,
});
const ok = (data: unknown): Result => ({ data, error: null });
const fail = (message: string): Result => ({ data: null, error: { message } });

/** O texto que se lê, sem as marcas do HTML. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1")
    .trim();
const open = async () => renderToStaticMarkup(await PlatformPage());
/** A linha de uma academia no cartão dos donos que ainda não entraram. */
function ownerRow(html: string, name: string): string | null {
  const card = /Donos que ainda não entraram<\/h2>.*?<ul[^>]*>(.*?)<\/ul>/s.exec(html)?.[1] ?? "";
  return card.split("<li ").find((item) => item.includes(`>${name}</p>`)) ?? null;
}

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const idle = { status: "idle" } as const satisfies ActionState;

beforeEach(() => {
  mocks.admin = async () => true;
  mocks.academies = ok([
    academy(LOST, "Academia Link Perdido"),
    academy(LATE, "Academia Atrasada"),
    academy(BARE, "Academia Sem Convite"),
    academy(CLOSED, "Academia Suspensa", "suspended"),
    academy(OWNED, "Academia Com Dono"),
  ]);
  mocks.rpc = {
    platform_owner_invitations: ok([
      {
        academy_id: LOST,
        state: "pending",
        email: "mestre@beltflow.test",
        expires_at: "2026-12-29T12:00:00+00:00",
      },
      {
        academy_id: LATE,
        state: "expired",
        email: "atrasado@beltflow.test",
        expires_at: "2026-12-15T12:00:00+00:00",
      },
      { academy_id: BARE, state: "none", email: null, expires_at: null },
      {
        academy_id: CLOSED,
        state: "pending",
        email: "suspenso@beltflow.test",
        expires_at: "2026-12-29T12:00:00+00:00",
      },
    ]),
  };
  mocks.calls = [];
  mocks.revalidated = [];
  mocks.answer = null;
  mocks.openedAt = null;
  mocks.replaced = [];
});

describe("a página da Plataforma", () => {
  it("cada academia sem dono mostra a situação do convite e o botão de gerar outro", async () => {
    const html = await open();
    const rows = {
      "Academia Link Perdido": "Convite pendente Para mestre@beltflow.test, vale até 29/12/2026.",
      "Academia Atrasada": "Convite vencido Para atrasado@beltflow.test, venceu em 15/12/2026.",
      "Academia Sem Convite": "Sem convite",
    };
    for (const [name, situation] of Object.entries(rows)) {
      const row = ownerRow(html, name);
      expect(text(row ?? ""), name).toContain(`${name} ${situation}`);
      expect(row, name).toContain(`aria-label="Gerar novo convite para o dono de ${name}"`);
    }
    expect(ownerRow(html, "Academia Com Dono")).toBeNull();
  });

  it("na suspensa nenhum convite funciona: em vez do botão, o caminho para reativar", async () => {
    const row = ownerRow(await open(), "Academia Suspensa") ?? "";
    expect(row).not.toContain("Gerar novo convite");
    expect(text(row)).toContain("Reative a assinatura antes de gerar outro.");
    expect(row).toContain('href="/platform/academies/academia-4/subscription"');
  });

  it("com todos os donos dentro, o cartão some", async () => {
    mocks.rpc = { platform_owner_invitations: ok([]) };
    expect(await open()).not.toContain("Donos que ainda não entraram");
  });

  // Antes: a falha mostrava "0 academias", ou "Página não encontrada".
  it("falha de leitura vai para a tela de erro, e não vira lista vazia nem 404", async () => {
    mocks.academies = fail("canceling statement due to statement timeout");
    await expect(open()).rejects.toThrow("Falha ao carregar as academias.");
    mocks.academies = ok([]);
    mocks.rpc = {
      platform_owner_invitations: fail("canceling statement due to statement timeout"),
    };
    await expect(open()).rejects.toThrow("Falha ao carregar os convites de dono.");
    mocks.admin = async () => {
      throw new Error("Falha ao conferir o acesso à plataforma.");
    };
    await expect(open()).rejects.toThrow("Falha ao conferir o acesso à plataforma.");
  });

  it("quem não é da BeltFlow: a página não existe, e nada é lido", async () => {
    mocks.admin = async () => false;
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.calls).toEqual([]);
  });

  it("resposta fora do formato lança, em vez de esconder uma academia sem dono", async () => {
    mocks.rpc = { platform_owner_invitations: ok([{ academy_id: LOST, state: "accepted" }]) };
    await expect(platformOwnerInvitations()).rejects.toThrow(
      "Falha ao carregar os convites de dono.",
    );
  });
});

describe("o convite novo na tela", () => {
  const show = (answer: ActionState<unknown> | null = null) => {
    mocks.answer = answer;
    return renderToStaticMarkup(
      createElement(ReissueOwnerInvitation, {
        academyId: LOST,
        academyName: "Academia Link Perdido",
        email: "mestre@beltflow.test",
      }),
    );
  };

  it("o link aparece com o e-mail de quem ele é, e o aviso de que não aparece de novo", () => {
    const inviteUrl = `http://localhost:3000/invite/${TOKEN}`;
    const html = show({
      status: "success",
      message: "Convite novo. O link não aparece de novo.",
      data: { inviteUrl, ownerEmail: "certo@beltflow.test" },
    });
    expect(html).toContain("Link do convite para certo@beltflow.test");
    expect(html).toContain(`value="${inviteUrl}"`);
    expect(html).toContain("O link vale por 7 dias e só pode ser usado uma vez.");
    expect(html).toContain("O link não aparece de novo.");
    expect(show()).not.toContain("/invite/");
  });

  it("antes de gerar: o e-mail vem preenchido, e a tela diz que o link anterior para de valer", () => {
    expect(show()).not.toContain("E-mail do dono");
    mocks.openedAt = initialActionState;
    const html = show();
    expect(html).toContain('value="mestre@beltflow.test"');
    expect(text(html)).toContain(
      "O convite vale por 7 dias, só para este e-mail. Se outro link já foi enviado, ele deixa de funcionar na hora.",
    );
  });

  it("o erro deixa o passo aberto, com o que foi digitado", () => {
    mocks.openedAt = initialActionState;
    const html = show({
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { ownerEmail: ["E-mail inválido."] },
      values: { ownerEmail: "certo@" },
    });
    expect(html).toContain('value="certo@"');
    expect(html).toContain("E-mail inválido.");
  });
});

describe("gerar outro convite", () => {
  const reissue = (ownerEmail = " Certo@BeltFlow.test ", academyId = LOST) =>
    reissueOwnerInvitationAction(academyId, idle, form({ ownerEmail }));

  it("devolve o link novo e atualiza a página", async () => {
    mocks.rpc.reissue_owner_invitation = ok([{ academy_id: LOST, invitation_token: TOKEN }]);
    expect(await reissue()).toEqual({
      status: "success",
      message:
        "Convite novo para certo@beltflow.test. Copie o link agora e envie ao dono: o link não aparece de novo.",
      data: {
        inviteUrl: `http://localhost:3000/invite/${TOKEN}`,
        ownerEmail: "certo@beltflow.test",
      },
    });
    expect(mocks.calls).toEqual([
      ["reissue_owner_invitation", { p_academy_id: LOST, p_email: "certo@beltflow.test" }],
    ]);
    expect(mocks.revalidated).toEqual(["/platform"]);
  });

  it.each([
    ["academy_has_owner", "Esta academia já tem dono ativo. Não é preciso outro convite."],
    [
      "academy_suspended",
      "Esta academia está suspensa ou com o contrato encerrado, e o convite não funcionaria. Se estiver só suspensa, reative a assinatura antes.",
    ],
  ])("%s: diz o que houve, com o e-mail digitado de volta", async (key, message) => {
    mocks.rpc.reissue_owner_invitation = fail(key);
    expect(await reissue("certo@beltflow.test")).toEqual({
      status: "error",
      message,
      values: { ownerEmail: "certo@beltflow.test" },
    });
    // A lista estava velha. Se a linha sair dela, a mensagem passa para o RowResults.
    expect(mocks.revalidated).toEqual(["/platform"]);
  });

  it("outro erro não mexe na lista", async () => {
    mocks.rpc.reissue_owner_invitation = fail("already_member");
    expect(await reissue()).toMatchObject({ status: "error" });
    expect(mocks.revalidated).toEqual([]);
  });

  it("e-mail torto, academia torta ou quem não é da BeltFlow: nem chega ao banco", async () => {
    expect(await reissue("certo@")).toMatchObject({
      status: "error",
      fieldErrors: { ownerEmail: expect.any(Array) },
    });
    expect(await reissue("certo@beltflow.test", "x")).toMatchObject({ status: "error" });
    mocks.admin = async () => false;
    expect(await reissue()).toEqual({
      status: "error",
      message: "Você não tem permissão para esta ação.",
    });
    expect(mocks.calls).toEqual([]);
  });
});

describe("criar academia", () => {
  const values = {
    name: "Academia Nova",
    slug: "academia-nova",
    ownerEmail: "mestre@beltflow.test",
  };
  const create = () => createAcademyAction(idle, form(values));

  it("dá o link do dono e avisa que ele não aparece de novo", async () => {
    mocks.rpc.create_academy = ok([{ academy_id: LOST, invitation_token: TOKEN }]);
    expect(await create()).toMatchObject({
      status: "success",
      message:
        'Academia "Academia Nova" criada. Copie o link agora e envie ao dono: o link não aparece de novo.',
      data: { inviteUrl: `http://localhost:3000/invite/${TOKEN}`, academyId: LOST },
    });
  });

  // Antes: o link criado seguia na tela com "Copie o link agora", já morto pelo convite novo.
  it("com o convite trocado na lista, o link que nasceu com a academia sai da tela", () => {
    mocks.answer = {
      status: "success",
      message: "Copie o link agora.",
      data: {
        inviteUrl: "http://localhost:3000/invite/x",
        ownerEmail: "a@b.test",
        academyId: LOST,
      },
    };
    const show = () =>
      renderToStaticMarkup(
        createElement(ReplacedInvitesProvider, null, createElement(CreateAcademyForm)),
      );
    mocks.replaced = [BARE];
    expect(show()).toContain("/invite/x");
    expect(show()).toContain("Copie o link agora.");
    mocks.replaced = [LOST, BARE];
    expect(show()).not.toContain("/invite/x");
    expect(show()).not.toContain("Copie o link agora.");
    expect(text(show())).toContain("O link que estava aqui pode não valer mais: use o mais novo");
  });

  it("identificador em uso: pode ser esta mesma, então a lista se atualiza e diz onde olhar", async () => {
    mocks.rpc.create_academy = fail("slug_taken");
    const state = await create();
    expect(state).toMatchObject({ status: "error", values });
    expect(state.message).toContain("gere o convite por lá");
    expect(mocks.revalidated).toEqual(["/platform"]);
  });

  it("falha ao conferir quem é: lança, e não diz que falta permissão", async () => {
    mocks.admin = async () => {
      throw new Error("Falha ao conferir o acesso à plataforma.");
    };
    await expect(create()).rejects.toThrow("Falha ao conferir o acesso à plataforma.");
  });
});

describe("a resposta de uma linha que saiu da lista", () => {
  const state = { status: "error", message: "Academia: já tem dono." } as const;
  it("aparece fora da linha só quando ela não está mais lá", () => {
    expect(goneRowResult({ id: LOST, state }, [BARE])).toBe(state);
    expect(goneRowResult({ id: LOST, state }, [LOST, BARE])).toBeNull();
    expect(goneRowResult(null, [])).toBeNull();
  });
});
