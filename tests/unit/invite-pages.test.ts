import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto (D7): quem abre um convite sem sessão quase sempre ainda não tem conta.
// Nos dois convites (equipe e portal), "Criar conta" vem primeiro, na ação laranja, e "Já tenho
// conta" fica em segundo. Os dois voltam para o convite pelo `next`. E o que cada situação do convite
// diz: quem mandou o link é uma pessoa, falha do banco não é convite inexistente, e quem já aceitou
// tem por onde entrar.

const mocks = vi.hoisted(() => ({
  user: null as { id: string; email: string; fullName: string } | null,
  rpcCalls: [] as string[],
  preview: null as Record<string, unknown> | null,
  error: null as { message: string } | null,
  /** O que a conta conectada vê no portal (portal_contexts); "down": não deu para ler. */
  contexts: [] as Record<string, unknown>[] | "down",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string) => {
      mocks.rpcCalls.push(name);
      if (name === "portal_contexts")
        return mocks.contexts === "down"
          ? { data: null, error: { message: "timeout" } }
          : { data: mocks.contexts, error: null };
      if (mocks.error) return { data: null, error: mocks.error };
      return { data: mocks.preview ? [mocks.preview] : [], error: null };
    },
  }),
}));
vi.mock("@/features/invitations/actions", () => ({
  acceptInvitationAction: async () => ({ status: "idle" }),
}));
vi.mock("@/features/portal/actions", () => ({
  acceptPortalInvitationAction: async () => ({ status: "idle" }),
}));

const { default: InvitePage, metadata: inviteMetadata } =
  await import("../../src/app/invite/[token]/page");
const { default: PortalInvitePage, metadata: portalInviteMetadata } =
  await import("../../src/app/invite/portal/[token]/page");

const TOKEN = "A".repeat(43);

/** Cada página tem o seu tipo de rota; aqui as duas recebem só o token. */
type Page = (props: never) => Promise<ReactNode>;
const PAGES = [
  { name: "equipe", page: InvitePage as Page, path: "/invite", metadata: inviteMetadata },
  {
    name: "portal",
    page: PortalInvitePage as Page,
    path: "/invite/portal",
    metadata: portalInviteMetadata,
  },
];

async function open(page: Page, token = TOKEN): Promise<string> {
  const props = { params: Promise.resolve({ token }), searchParams: Promise.resolve({}) };
  return renderToStaticMarkup(await page(props as never));
}

/** Os botões-link do cartão, na ordem da tela: texto, destino e variante do botão. */
function buttons(html: string) {
  return [...html.matchAll(/<a ([^>]*data-slot="button"[^>]*)>(.*?)<\/a>/gs)].map((m) => ({
    text: (m[2] ?? "").replace(/<[^>]+>/g, "").trim(),
    href: /href="([^"]*)"/.exec(m[1] ?? "")?.[1],
    variant: /data-variant="([^"]*)"/.exec(m[1] ?? "")?.[1],
  }));
}

/** O texto que se lê, sem as marcas do HTML. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

beforeEach(() => {
  mocks.user = null;
  mocks.rpcCalls = [];
  mocks.preview = null;
  mocks.error = null;
  mocks.contexts = [];
});

describe.each(PAGES)("convite da $name aberto sem conta", ({ page, path }) => {
  it("Criar conta é a ação principal e vem primeiro; Já tenho conta é a segunda", async () => {
    const next = encodeURIComponent(`${path}/${TOKEN}`);
    expect(buttons(await open(page))).toEqual([
      { text: "Criar conta", href: `/signup?next=${next}`, variant: "action" },
      { text: "Já tenho conta", href: `/login?next=${next}`, variant: "outline" },
    ]);
    // Sem sessão, o convite não é consultado: a tela não conta nada dele.
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("diz para usar o e-mail do convite, criando a conta ou entrando", async () => {
    const read = text(await open(page));
    expect(read).toMatch(/crie a sua conta/);
    expect(read).toMatch(/mesmo e-mail/);
    // O app não manda e-mail: ninguém "recebeu" convite em e-mail nenhum.
    expect(read).not.toMatch(/recebeu|enviad/);
  });

  it("link quebrado: nenhum botão de conta", async () => {
    const html = await open(page, "curto-demais");
    expect(html).toContain("Link de convite inválido.");
    expect(buttons(html)).toEqual([]);
  });
});

const PREVIEWS = {
  equipe: {
    academy_name: "Academia Demo",
    role: "instructor",
    email_hint: "pr***@beltflow.test",
  },
  portal: { academy_name: "Academia Demo", kind: "guardian", email_hint: "pr***@beltflow.test" },
};
const show = (name: string, status: string, over: Record<string, unknown> = {}) => {
  mocks.preview = { ...PREVIEWS[name as keyof typeof PREVIEWS], status, ...over };
};

describe("convite aberto com a conta conectada", () => {
  beforeEach(() => {
    mocks.user = { id: "u1", email: "professora@beltflow.test", fullName: "Paula Prof" };
  });

  it("equipe: Aceitar convite, sem oferecer criar conta nem entrar", async () => {
    show("equipe", "pending");
    const html = await open(InvitePage);
    expect(mocks.rpcCalls).toEqual(["get_invitation_preview"]);
    expect(html).toContain("Aceitar convite");
    expect(html).not.toMatch(/Criar conta|Já tenho conta/);
  });

  // Conta criada no painel do Supabase nasce sem nome, e na Equipe a pessoa virava "Sem nome".
  it.each(PAGES)("$name: conta sem nome, o aceite pede; com nome, não", async (p) => {
    show(p.name, "pending");
    expect(await open(p.page)).not.toContain("Seu nome");
    mocks.user = { id: "u1", email: "professora@beltflow.test", fullName: "" };
    const html = await open(p.page);
    expect(html).toContain("Seu nome");
    expect(html).toMatch(/<input[^>]*name="fullName"/);
  });

  // O e-mail parecido (as mesmas duas letras e o mesmo provedor) passa pela máscara: a saída fica sempre à mão.
  it.each(PAGES)(
    "$name: com a conta que pode ser a certa, sair e entrar com outra é só um texto",
    async ({ name, page, path }) => {
      show(name, "pending");
      const html = await open(page);
      expect(text(html)).not.toContain("Este convite é para outro e-mail");
      expect(text(html).match(/Sair e entrar com outra conta/g)).toHaveLength(1);
      expect(html).toContain(`name="next" value="${path}/${TOKEN}"`);
      // Com a conta errada com certeza, vale o aviso, com o botão dele, e não os dois.
      mocks.user = { id: "u2", email: "superadmin@beltflow.test", fullName: "Equipe" };
      const other = text(await open(page));
      expect(other.match(/Sair e entrar com outra conta/g)).toHaveLength(1);
    },
  );

  it.each(PAGES)(
    "$name: aceito, vencido ou trocado, a tela diz de quem é a conta e deixa sair",
    async ({ name, page, path }) => {
      for (const status of ["accepted", "expired", "revoked"]) {
        show(name, status);
        const html = await open(page);
        expect(text(html), status).toContain("Você está conectado como professora@beltflow.test.");
        expect(text(html), status).toContain("Sair e entrar com outra conta");
        expect(html, status).toContain(`name="next" value="${path}/${TOKEN}"`);
      }
    },
  );

  // "Criar outro link" derruba o de antes: quem toca na mensagem velha já tem a nova no WhatsApp.
  it("portal, link que não vale mais: manda usar a mensagem mais nova antes de pedir outra", async () => {
    show("portal", "revoked");
    expect(text(await open(PortalInvitePage))).toContain(
      "Este link não vale mais. Se a academia mandou outro depois, use a mensagem mais nova. Se não mandou, peça um novo.",
    );
  });

  // Em 320 px, um e-mail sem hífen alargava a tela inteira, e o cartão cortava os termos.
  it.each(PAGES)("$name: o e-mail comprido quebra a linha", async (p) => {
    const long = "mariaaparecidadossantosalbuquerquecavalcanti@academia.test";
    mocks.user = { id: "u1", email: long, fullName: "Maria" };
    show(p.name, "pending", { email_hint: "ma***@academia.test" });
    const paragraph =
      /<div data-slot="card-description" class="([^"]*)">(?:(?!<\/div>).)*conectado/s;
    expect(paragraph.exec(await open(p.page))![1]).toContain("wrap-anywhere");
  });

  it.each(PAGES)("$name: diz para quem o convite foi feito, não que foi enviado", async (p) => {
    show(p.name, "pending");
    const read = text(await open(p.page));
    expect(read).toContain("O convite foi feito para pr***@beltflow.test");
    expect(read).not.toMatch(/enviad/);
  });

  it.each(PAGES)("$name: falha do banco vai para a tela de erro; sem convite, avisa", async (p) => {
    await expect(open(p.page)).resolves.toContain("Convite não encontrado.");
    mocks.error = { message: "canceling statement due to statement timeout" };
    await expect(open(p.page)).rejects.toThrow("Falha ao carregar o convite");
  });

  // O fundador abre o convite do dono no computador dele, ainda conectado como BeltFlow: antes, a
  // tela da equipe só tinha "Aceitar convite", que o banco recusava, e nenhum "Sair".
  it.each(PAGES)("$name: com a conta errada, avisa e oferece sair e voltar", async (p) => {
    show(p.name, "pending");
    expect(text(await open(p.page))).not.toContain("Este convite é para outro e-mail");

    mocks.user = { id: "u2", email: "superadmin@beltflow.test", fullName: "Equipe" };
    const html = await open(p.page);
    expect(text(html)).toContain(
      "Este convite é para outro e-mail. Para aceitar, saia e entre (ou crie a conta) com o e-mail pr***@beltflow.test.",
    );
    expect(html).toMatch(
      /<form[^>]*method="post"[^>]*action="\/auth\/sign-out"|action="\/auth\/sign-out"[^>]*method="post"/,
    );
    expect(html).toContain(`name="next" value="${p.path}/${TOKEN}"`);
    expect(text(html)).toContain("Sair e entrar com outra conta");
  });

  // A máscara é igual nas duas contas: só o banco sabe que não é a mesma (wrong_account, Sprint 19b).
  it.each(PAGES)(
    "$name: com a conta errada dita pelo banco, a saída vem no lugar do aceite",
    async ({ name, page, path }) => {
      show(name, "pending", { wrong_account: true });
      const html = await open(page);
      expect(text(html)).toContain(
        "Este convite é para outro e-mail. Para aceitar, saia e entre (ou crie a conta) com o e-mail pr***@beltflow.test.",
      );
      expect(text(html).match(/Sair e entrar com o e-mail do convite/g)).toHaveLength(1);
      expect(html).toContain(`name="next" value="${path}/${TOKEN}"`);
      expect(text(html)).not.toMatch(/Aceitar|Sair e entrar com outra conta/);
      expect(html).not.toContain('name="fullName"');
      // A certa (false) e a que ainda não confirmou o e-mail (null) seguem o caminho de antes.
      for (const wrong_account of [false, null]) {
        show(name, "pending", { wrong_account });
        const same = text(await open(page));
        expect(same).toContain("Aceitar convite");
        expect(same).not.toContain("Este convite é para outro e-mail");
      }
    },
  );

  it("já aceito: o botão leva para dentro, no app ou no portal", async () => {
    show("equipe", "accepted");
    const team = await open(InvitePage);
    expect(text(team)).toContain("Este convite já foi aceito.");
    expect(buttons(team)).toMatchObject([{ text: "Entrar no app", href: "/app" }]);

    show("portal", "accepted");
    const portal = await open(PortalInvitePage);
    expect(text(portal)).toContain("Este convite já foi aceito. Entre no portal pela sua conta.");
    expect(buttons(portal)).toMatchObject([{ text: "Ir para o portal", href: "/portal" }]);
  });

  // Antes: "Peça um novo ao responsável pela academia", que no convite de dono é a própria pessoa.
  // E no da equipe, quem mandou pode ter saído: é a saída dele que derruba o convite.
  it.each([
    [
      "owner",
      "Este convite venceu. Peça outro a quem mandou este link.",
      "Este convite foi cancelado. Se você recebeu um link mais novo, use o mais novo. Se não, peça outro a quem mandou este.",
    ],
    [
      "instructor",
      "Este convite para a equipe de Academia Demo venceu. Peça outro à academia.",
      "Este convite para a equipe de Academia Demo foi cancelado. Se você recebeu um link mais novo, use o mais novo. Se não, peça outro à academia.",
    ],
  ])(
    "equipe, vencido ou cancelado (%s): pede outro a quem pode dar",
    async (role, expiredText, revokedText) => {
      show("equipe", "expired", { role });
      const expired = await open(InvitePage);
      expect(text(expired)).toContain(expiredText);
      show("equipe", "revoked", { role });
      const revoked = await open(InvitePage);
      expect(text(revoked)).toContain(revokedText);
      for (const html of [expired, revoked]) {
        expect(html).not.toContain("Aceitar convite");
        // Quem já entrou pelo link novo não fica preso no antigo.
        expect(buttons(html)).toMatchObject([{ text: "Ir para o painel", href: "/app" }]);
      }
    },
  );

  it("portal, vencido ou trocado: Ir para o portal só para quem já entrou", async () => {
    const academy = { academy_slug: "academia-demo", academy_name: "Academia Demo" };
    const inside = [
      { ...academy, student_id: "s1", student_name: "Theo", relation: "guardian" },
      // Entrou e espera a conferência: o portal explica isso.
      { ...academy, student_id: null, student_name: null, relation: "pending_guardian" },
    ];
    for (const status of ["expired", "revoked"]) {
      show("portal", status);
      for (const context of inside) {
        mocks.contexts = [context];
        expect(buttons(await open(PortalInvitePage)), status).toMatchObject([
          { text: "Ir para o portal", href: "/portal" },
        ]);
      }
      // Quem não entrou só leria que a conta não tem acesso. Sem conseguir saber, também não se promete.
      for (const contexts of [[], "down"] satisfies (typeof mocks.contexts)[]) {
        mocks.contexts = contexts;
        const html = await open(PortalInvitePage);
        expect(buttons(html), status).toEqual([]);
        expect(text(html), status).toContain("Sair e entrar com outra conta");
      }
    }
  });
});

describe("o endereço do convite leva o token", () => {
  // no-referrer também escondia o token, mas fazia o "Sair" ser recusado (Origin: null).
  it.each(PAGES)("$name: o Referer leva só o domínio, e o Sair funciona", ({ metadata }) => {
    expect(metadata.referrer).toBe("strict-origin");
  });
});
