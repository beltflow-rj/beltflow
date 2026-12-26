import { readFileSync } from "node:fs";
import path from "node:path";

import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O link dos e-mails de acesso, com a rota, a página, o @supabase/ssr e o auth-js de verdade: só a
// rede (fetch) e o cookies() do Next são simulados.
// - pkce-link-other-device: o link abre em qualquer aparelho (antes, só no navegador do pedido).
// - email-link-dead-end: abrir o link não gasta o token (o antivírus do provedor de e-mail abre
//   todos); quem confirma é o POST do botão, e o destino (o convite) nunca se perde.

const env = vi.hoisted(() => {
  const values = {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  };
  Object.assign(process.env, values);
  return values;
});

type SetCall = { name: string; value: string; options?: Record<string, unknown> };
const jar = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  sets: [] as { name: string; value: string; options?: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
const browser = vi.hoisted(() => ({ userAgent: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": browser.userAgent }),
  cookies: async () => ({
    getAll: () => [...jar.cookies].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      jar.sets.push({ name, value, options });
      if (value === "" || options?.maxAge === 0) jar.cookies.delete(name);
      else jar.cookies.set(name, value);
    },
  }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {} }),
}));

import EmailLinkPage from "@/app/(auth)/email-link/page";
import UsedLinkPage from "@/app/(auth)/email-link/used/page";
import LoginPage from "@/app/(auth)/login/page";
import { GET, POST } from "@/app/auth/confirm/route";
import { afterUpdatePassword, updatePasswordPath } from "@/lib/auth/update-password-path";

const SITE = env.NEXT_PUBLIC_SITE_URL;
const COOKIE = "sb-127-auth-token";
const INVITE = "/invite/0123456789abcdef0123456789abcdef";
const TOKEN = "pkce_5f3c8e0a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef01";

const b64url = (s: string) => Buffer.from(s).toString("base64url");
function session() {
  const now = Math.floor(Date.now() / 1000);
  const jwt = [
    { alg: "ES256", kid: "teste" },
    { sub: "1", email: "mestre@beltflow.test", exp: now + 3600 },
  ]
    .map((part) => b64url(JSON.stringify(part)))
    .join(".");
  return {
    access_token: `${jwt}.YXNzaW5hdHVyYQ`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: "refresh-token-teste",
    user: { id: "1", aud: "authenticated", email: "mestre@beltflow.test", app_metadata: {} },
  };
}

type Call = { url: string; body: unknown };
/** O Auth responde `status` (200: devolve a sessão); "down": sem rede. */
function stubAuth(status: number | "down", body?: unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "null")) });
      if (status === "down") throw new TypeError("fetch failed");
      return Response.json(body ?? (status === 200 ? session() : { msg: "falha" }), { status });
    }),
  );
  return calls;
}
const USED = { error_code: "otp_expired", msg: "Email link is invalid or has expired" };

beforeEach(() => {
  // Outro aparelho: nenhum cookie, nem o verificador do navegador que fez o pedido.
  jar.cookies = new Map();
  jar.sets = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (query: string) => GET(new NextRequest(`${SITE}/auth/confirm?${query}`));
/** Para onde a resposta manda o navegador. */
const location = (response: Response) => new URL(response.headers.get("location")!);

function press(
  fields: Record<string, string>,
  headers: Record<string, string> = { origin: SITE },
): Promise<Response> {
  return POST(
    new NextRequest(`${SITE}/auth/confirm`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

async function page(query: Record<string, string>): Promise<string> {
  return renderToStaticMarkup(
    await EmailLinkPage({ searchParams: Promise.resolve(query) } as never),
  );
}

// ---------------------------------------------------------------------------------------------
// O modelo do e-mail e a rota combinam
// ---------------------------------------------------------------------------------------------

/** O modelo como o Auth o preenche (html/template do Go: no href, o valor vai codificado). */
function linksInEmail(name: string, redirectTo: string): { href: string; text: string } {
  const html = readFileSync(
    path.join(process.cwd(), "supabase", "templates", `${name}.html`),
    "utf8",
  );
  const link = html.match(/<a href="([^"]+)" style="color:#1B3A6B;">([^<]+)<\/a>/)!;
  const encode = (value: string) =>
    value.replace(/[^A-Za-z0-9\-._~]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`);
  const fill = (template: string, value: (raw: string) => string) =>
    template
      .replace("{{ .SiteURL }}", SITE)
      .replace("{{ .TokenHash }}", TOKEN)
      .replace("{{ .RedirectTo }}", value(redirectTo))
      .replaceAll("&amp;", "&");
  return { href: fill(link[1]!, encode), text: fill(link[2]!, (raw) => raw) };
}

/** O endereço que o app pede ao Supabase (src/features/auth/actions.ts). */
const requested = (next: string) => `${SITE}/auth/confirm?next=${encodeURIComponent(next)}`;

describe("do e-mail à página do botão", () => {
  it.each([
    ["confirmation", "email", requested(INVITE), INVITE],
    ["recovery", "recovery", `${SITE}/auth/confirm?next=/update-password`, "/update-password"],
    // O endereço pedido não está liberado no painel: o Supabase põe a Site URL no lugar.
    ["confirmation", "email", SITE, "/app"],
    ["recovery", "recovery", SITE, "/update-password"],
    ["email_change", "email_change", SITE, "/app"],
  ])("%s (%s), redirect_to %s: leva a %s", async (template, type, redirectTo, next) => {
    const calls = stubAuth(200);
    const { href, text } = linksInEmail(template, redirectTo);
    for (const link of [href, text]) {
      const response = await GET(new NextRequest(link));
      const target = location(response);
      expect(`${target.origin}${target.pathname}`, link).toBe(`${SITE}/email-link`);
      expect(Object.fromEntries(target.searchParams), link).toEqual({
        token_hash: TOKEN,
        type,
        next,
      });
    }
    // O antivírus do provedor de e-mail abre o link antes da pessoa: nada foi ao Auth.
    expect(calls).toEqual([]);
    expect(jar.sets).toEqual([]);
  });

  it("a senha nova no meio de um convite: ele vai dentro do endereço, no botão e no texto copiado", async () => {
    const { href, text } = linksInEmail("recovery", requested(updatePasswordPath(INVITE)));
    for (const link of [href, text]) {
      const next = location(await GET(new NextRequest(link))).searchParams.get("next")!;
      expect(next, link).toMatch(/^\/update-password\?next=/);
      expect(afterUpdatePassword(next), link).toBe(INVITE);
    }
  });

  it.each([
    ["outro site", "https://evil.test/auth/confirm?next=/invite/x"],
    ["o site com outra porta", "http://localhost:4000/auth/confirm?next=/invite/x"],
    ["next para fora", `${SITE}/auth/confirm?next=https://evil.test`],
    ["next com duas barras", `${SITE}/auth/confirm?next=//evil.test`],
    ["não é um endereço", "invite/x"],
    ["vazio", ""],
  ])("redirect_to que não vale (%s): cai no destino padrão", async (_, redirectTo) => {
    const query = new URLSearchParams({
      token_hash: TOKEN,
      type: "email",
      redirect_to: redirectTo,
    });
    expect(location(await open(query.toString())).searchParams.get("next")).toBe("/app");
  });

  it("sem token ou com tipo desconhecido: login, com o destino", async () => {
    const next = encodeURIComponent(INVITE);
    for (const query of [
      `next=${next}`,
      `type=email&next=${next}`,
      `token_hash=${TOKEN}&next=${next}`,
      `token_hash=${TOKEN}&type=outro&next=${next}`,
    ]) {
      expect(location(await open(query)).href, query).toBe(`${SITE}/login?error=link&next=${next}`);
    }
  });
});

describe("a página do botão", () => {
  const HIDDEN = { token_hash: TOKEN, type: "email", next: INVITE };

  it("é um formulário comum, com POST para a rota: funciona sem JavaScript", async () => {
    const html = await page(HIDDEN);
    expect(html).toContain('<form action="/auth/confirm" method="post">');
    for (const [name, value] of Object.entries(HIDDEN)) {
      expect(html).toContain(`<input type="hidden" name="${name}" value="${value}"/>`);
    }
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Confirmar e-mail<\/button>/);
    // 48 px de altura (variante da ação principal).
    expect(html).toMatch(/<button[^>]*class="[^"]*\bh-12\b/);
  });

  it("só no iPhone diz para voltar ao aplicativo: lá, o link abre no Safari, com outra sessão", async () => {
    const back = "volte a ele e entre com o seu";
    expect(await page(HIDDEN)).not.toContain(back);
    browser.userAgent =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/26.0 Safari/604.1";
    expect(await page(HIDDEN)).toContain(back);
    browser.userAgent = "";
  });

  it.each([
    ["email", "Confirme o seu e-mail", "Confirmar e-mail"],
    ["signup", "Confirme o seu e-mail", "Confirmar e-mail"],
    ["recovery", "Crie uma senha nova", "Criar senha nova"],
    ["email_change", "Confirme o novo e-mail", "Confirmar a troca"],
  ])("%s: o título e o botão são os do e-mail", async (type, title, button) => {
    const html = await page({ ...HIDDEN, type });
    expect(html).toContain(`${title}</h1>`);
    expect(html).toContain(`>${button}</button>`);
  });

  it("destino de fora não entra no formulário", async () => {
    const html = await page({ ...HIDDEN, next: "https://evil.test/x" });
    expect(html).toContain('name="next" value="/app"');
    expect(html).not.toContain("evil.test");
  });

  it("aberta sem o token: login", async () => {
    await expect(page({ type: "email", next: INVITE })).rejects.toMatchObject({
      digest: expect.stringContaining(`/login?error=link&next=${encodeURIComponent(INVITE)}`),
    });
  });
});

describe("o botão (POST /auth/confirm)", () => {
  const FIELDS = { token_hash: TOKEN, type: "email", next: INVITE };

  it("em outro aparelho, sem o verificador do PKCE: confirma, grava a sessão e volta ao convite", async () => {
    const calls = stubAuth(200);
    const response = await press(FIELDS);
    expect(response.status).toBe(303);
    expect(location(response).href).toBe(`${SITE}${INVITE}`);
    expect(calls).toEqual([
      {
        url: `${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/verify`,
        body: expect.objectContaining({ type: "email", token_hash: TOKEN }),
      },
    ]);
    const written = jar.sets.filter((s: SetCall) => s.name.startsWith(COOKIE) && s.value !== "");
    expect(written.length).toBeGreaterThan(0);
    for (const cookie of written) expect(cookie.options).toMatchObject({ httpOnly: true });
  });

  it("a senha nova: entra e vai para a tela dela, com ou sem destino no pedido", async () => {
    stubAuth(200);
    for (const next of ["/update-password", ""]) {
      const response = await press({ token_hash: TOKEN, type: "recovery", next });
      expect(location(response).href).toBe(`${SITE}/update-password`);
    }
  });

  it("o destino com busca chega inteiro", async () => {
    stubAuth(200);
    const next = "/app/academia-a/students?q=ana&page=2";
    expect(location(await press({ ...FIELDS, next })).href).toBe(`${SITE}${next}`);
  });

  it.each([
    "https://evil.test/x",
    "//evil.test/x",
    "/\\evil.test",
    "/.//evil.test/x",
    "javascript:alert(1)",
  ])("destino de fora (%s): a pessoa entra e fica no site", async (next) => {
    stubAuth(200);
    expect(location(await press({ ...FIELDS, next })).origin).toBe(SITE);
  });

  it.each([
    ["outro site", { origin: "https://evil.test" }],
    ["origem escondida", { origin: "null" }],
    ["sem Origin, vindo de outro site", { "sec-fetch-site": "cross-site" }],
  ])("%s: recusado, sem gastar o token", async (_, headers) => {
    const calls = stubAuth(200);
    const response = await press(FIELDS, headers);
    expect(response.status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("link usado ou vencido: login, com o convite guardado e sem barulho no log", async () => {
    stubAuth(403, USED);
    const response = await press(FIELDS);
    expect(response.status).toBe(303);
    expect(location(response).href).toBe(
      `${SITE}/login?error=link&next=${encodeURIComponent(INVITE)}`,
    );
    expect(jar.sets.filter((s: SetCall) => s.value !== "")).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });

  describe("link usado ou vencido, com uma conta aberta no aparelho", () => {
    const used = async (query: Record<string, string>) =>
      renderToStaticMarkup(
        await UsedLinkPage({ searchParams: Promise.resolve(query) } as never),
      ).replace(/<!-- -->/g, "");
    beforeEach(() => {
      jar.cookies.set(COOKIE, `base64-${b64url(JSON.stringify(session()))}`);
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          if (url.includes("/verify")) return Response.json(USED, { status: 403 });
          return Response.json(url.includes("/auth/v1/user") ? session().user : []);
        }),
      );
    });

    it("não segue calado: a tela diz a conta, com Continuar e Sair", async () => {
      const target = location(await press(FIELDS));
      expect(target.href).toBe(`${SITE}/email-link/used?next=${encodeURIComponent(INVITE)}`);
      const html = await used(Object.fromEntries(target.searchParams));
      const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      expect(text).toContain("Este link já foi usado ou venceu");
      expect(text).toContain("Você está na conta mestre@beltflow.test .");
      expect(html).toMatch(new RegExp(`<a [^>]*href="${INVITE}"[^>]*>Continuar</a>`));
      expect(html).toMatch(/<form [^>]*action="\/auth\/sign-out"/);
      expect(html).toContain(`name="next" value="${INVITE}"`);
    });

    it("destino de fora não entra na tela; sem conta aberta, é a de entrar", async () => {
      const html = await used({ next: "https://evil.test/x" });
      expect(html).toContain('href="/app"');
      expect(html).not.toContain("evil.test");
      jar.cookies.clear();
      await expect(used({ next: INVITE })).rejects.toMatchObject({
        digest: expect.stringContaining(`/login?error=link&next=${encodeURIComponent(INVITE)}`),
      });
    });

    it("a senha nova e a troca de e-mail continuam no login, que diz o que fazer", async () => {
      for (const type of ["recovery", "email_change"])
        expect(location(await press({ ...FIELDS, type })).pathname).toBe("/login");
    });
  });

  it.each([503, 500, 540, 402, 429, "down"] as const)(
    "Auth fora do ar ou no limite (%s): volta ao mesmo botão, e o log não leva o token",
    async (status) => {
      stubAuth(status);
      const target = location(await press(FIELDS));
      expect(target.pathname).toBe("/email-link");
      const query = Object.fromEntries(target.searchParams);
      expect(query).toEqual({ ...FIELDS, error: "service" });
      const html = await page(query);
      expect(html).toContain("Não foi possível conferir o link agora.");
      expect(html).toContain(`name="token_hash" value="${TOKEN}"`);
      expect(console.error).toHaveBeenCalledOnce();
      expect(String(vi.mocked(console.error).mock.calls[0])).not.toContain(TOKEN);
    },
  );

  it("sem token, sem tipo ou sem corpo: login", async () => {
    const calls = stubAuth(200);
    for (const response of [
      await press({ type: "email", next: INVITE }),
      await press({ token_hash: TOKEN, type: "outro", next: INVITE }),
      await POST(
        new NextRequest(`${SITE}/auth/confirm`, {
          method: "POST",
          headers: { host: "localhost:3000", origin: SITE },
        }),
      ),
    ]) {
      expect(location(response).pathname).toBe("/login");
    }
    expect(calls).toEqual([]);
  });
});

describe("o link com ?code= (modelo padrão do Supabase)", () => {
  const query = `code=abc&next=${encodeURIComponent(INVITE)}`;

  it("no navegador que fez o pedido, continua valendo", async () => {
    jar.cookies.set(`${COOKIE}-code-verifier`, `base64-${b64url(JSON.stringify("verificador"))}`);
    const calls = stubAuth(200);
    expect(location(await open(query)).href).toBe(`${SITE}${INVITE}`);
    expect(calls[0]!.url).toContain("/auth/v1/token?grant_type=pkce");
  });

  it("em outro navegador, vai ao login com o convite guardado", async () => {
    const calls = stubAuth(200);
    expect(location(await open(query)).href).toBe(
      `${SITE}/login?error=link&next=${encodeURIComponent(INVITE)}`,
    );
    expect(calls).toEqual([]);
  });
});

describe("a tela de login depois de um link que não valeu", () => {
  const login = async (query: Record<string, string>) =>
    renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(query) } as never));

  it("cadastro: entrar com a senha ou pedir outro link, e o convite segue no formulário", async () => {
    const html = await login({ error: "link", next: INVITE });
    expect(html).toContain("Se você já confirmou o e-mail, entre com a sua senha.");
    expect(html).toContain(
      "use Esqueci minha senha para receber outro link e criar uma senha nova",
    );
    expect(html).toContain(`name="next" value="${INVITE}"`);
  });

  it("senha nova: pedir outro link", async () => {
    const html = await login({ error: "link", next: "/update-password" });
    expect(html).toContain("Para trocar a senha, peça outro em Esqueci minha senha.");
  });

  it("sem erro, ou com um erro desconhecido, nenhum aviso", async () => {
    const queries: Record<string, string>[] = [{}, { error: "constructor" }];
    for (const query of queries) expect(await login(query)).not.toContain('role="alert"');
  });
});
