import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A entrada de ponta a ponta, tela por tela: a pessoa abre o endereço, preenche o formulário, toca no
// link do e-mail e segue. Telas, ações, rota, @supabase/ssr e auth-js de verdade; só a rede (um Auth
// de mentira) e o cookies() do Next são simulados.
// - convite-perdido-em-esqueci-minha-senha: quem veio de um convite volta para ele depois da senha nova.
// - criar-conta-de-novo-mantem-a-primeira-senha: a senha de quem cadastrou o e-mail antes, sem
//   confirmar, não sobrevive à confirmação.
// - segundo-toque-em-criar-conta-revela-quem-tem-conta: tocar de novo responde igual para todo mundo.
// - mensagem-do-cadastro-cortada-no-celular: o e-mail comprido quebra de linha dentro da mensagem.

const env = vi.hoisted(() => {
  const values = {
    NEXT_PUBLIC_SITE_URL: "https://app.beltflow.test",
    NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  };
  Object.assign(process.env, values);
  return values;
});
const mocks = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  /** A resposta da ação, que no navegador chega pelo useActionState. */
  answer: null as unknown,
}));

vi.mock("server-only", () => ({}));
// O tempo igual para todo mundo tem o teste dele: auth-even-time.test.ts.
vi.mock("@/lib/auth/even-time", () => ({ evenTime: (run: () => unknown) => run() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    getAll: () => [...mocks.cookies].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, options?: { maxAge?: number }) =>
      value === "" || options?.maxAge === 0
        ? mocks.cookies.delete(name)
        : mocks.cookies.set(name, value),
  }),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useActionState: (...args: Parameters<typeof react.useActionState>) => {
      const [state, run, pending] = react.useActionState(...args);
      return [mocks.answer ?? state, run, pending];
    },
  };
});

import EmailLinkPage from "@/app/(auth)/email-link/page";
import UsedLinkPage from "@/app/(auth)/email-link/used/page";
import ForgotPasswordPage from "@/app/(auth)/forgot-password/page";
import LoginPage from "@/app/(auth)/login/page";
import SignUpPage from "@/app/(auth)/signup/page";
import { GET, POST } from "@/app/auth/confirm/route";
import UpdatePasswordPage from "@/app/update-password/page";
import {
  requestPasswordResetAction,
  signInAction,
  signUpAction,
  updatePasswordAction,
} from "@/features/auth/actions";
import type { ActionState } from "@/lib/forms";

const SITE = env.NEXT_PUBLIC_SITE_URL;
const EMAIL = "mae@beltflow.test";
const INVITE = "/invite/portal/0123456789abcdef0123456789abcdef";
const MINE = "SenhaDaMae2026";
const OTHERS = "SenhaDeOutro2026";

// ---------------------------------------------------------------------------------------------
// O Auth de mentira. Segue o GoTrue v2.199.0 no que decide estas voltas:
// - cadastro com e-mail de conta confirmada: 200 com um usuário fictício, sem e-mail (signup.go);
// - com e-mail ainda sem confirmar: a senha nova é ignorada, e sai outro e-mail, se já passaram 60 s do
//   último; antes disso, 429 over_email_send_rate_limit (signup.go, mail.go);
// - confirmar o cadastro não mexe na senha; o link da senha nova apaga a que veio antes da confirmação
//   (verify.go);
// - "Esqueci minha senha" responde igual para e-mail sem conta, e aí nada sai (recover.go).
// ---------------------------------------------------------------------------------------------

type Account = { password: string; confirmed: boolean; createdAt: number; sentAt: number };
type Mail = {
  to: string;
  type: "email" | "recovery" | "email_change";
  token: string;
  redirectTo: string;
};
const auth = {
  accounts: new Map<string, Account>(),
  mail: [] as Mail[],
  calls: [] as string[],
  /** Segundos desde o começo do teste. */
  clock: 0,
  /** Pedidos que o serviço não atende: "PUT /user". */
  down: new Set<string>(),
};

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const iso = (seconds: number) => new Date(Date.UTC(2026, 11, 22) + seconds * 1000).toISOString();
const refuse = (status: number, error_code: string) =>
  Response.json({ code: status, error_code, msg: error_code }, { status });

function userOf(email: string) {
  const account = auth.accounts.get(email)!;
  return {
    id: "11111111-2222-4333-8444-555555555555",
    aud: "authenticated",
    email,
    app_metadata: {},
    user_metadata: {},
    created_at: iso(account.createdAt),
    confirmation_sent_at: iso(account.sentAt),
  };
}

/** Token HS256: o auth-js confere no servidor (GET /user), sem precisar de chave. */
function sessionOf(email: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = userOf(email);
  return {
    access_token: `${b64url({ alg: "HS256" })}.${b64url({ sub: user.id, email, exp })}.YXNzaW5hdHVyYQ`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    refresh_token: "refresh-token-teste",
    user,
  };
}

function send(to: string, type: Mail["type"], redirectTo: string) {
  // O token novo substitui o anterior do mesmo tipo.
  auth.mail = auth.mail.filter((mail) => mail.to !== to || mail.type !== type);
  auth.mail.push({ to, type, token: `pkce_${type}_${auth.calls.length}`, redirectTo });
}

async function fakeAuth(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  const route = `${init.method ?? "GET"} ${url.pathname.replace("/auth/v1", "")}`;
  auth.calls.push(route);
  if (auth.down.has(route)) return refuse(503, "unexpected_failure");
  const body = JSON.parse(String(init.body ?? "{}"));
  const redirectTo = url.searchParams.get("redirect_to") ?? "";

  switch (route) {
    case "POST /signup": {
      const account = auth.accounts.get(body.email);
      const obfuscated = { id: "0", aud: "authenticated", email: body.email, identities: [] };
      if (account?.confirmed) return Response.json(obfuscated);
      if (account && auth.clock - account.sentAt < 60)
        return refuse(429, "over_email_send_rate_limit");
      if (account) account.sentAt = auth.clock;
      else
        auth.accounts.set(body.email, {
          password: body.password,
          confirmed: false,
          createdAt: auth.clock,
          // O e-mail sai no mesmo pedido, um pouco depois de a conta ser criada.
          sentAt: auth.clock + 2,
        });
      send(body.email, "email", redirectTo);
      return Response.json({ ...userOf(body.email), identities: [{ id: "1" }] });
    }
    case "POST /recover":
      if (auth.accounts.has(body.email)) send(body.email, "recovery", redirectTo);
      return Response.json({});
    case "POST /verify": {
      const mail = auth.mail.find((m) => m.token === body.token_hash && m.type === body.type);
      if (!mail) return refuse(403, "otp_expired");
      auth.mail = auth.mail.filter((m) => m !== mail);
      const account = auth.accounts.get(mail.to)!;
      if (mail.type === "recovery" && !account.confirmed) account.password = "";
      account.confirmed = true;
      return Response.json(sessionOf(mail.to));
    }
    case "POST /token": {
      const account = auth.accounts.get(body.email);
      if (!account?.password || account.password !== body.password)
        return refuse(400, "invalid_credentials");
      if (!account.confirmed) return refuse(400, "email_not_confirmed");
      return Response.json(sessionOf(body.email));
    }
    case "GET /user":
    case "PUT /user": {
      const jwt = new Headers(init.headers).get("authorization")!.split(".")[1]!;
      const { email } = JSON.parse(Buffer.from(jwt, "base64url").toString());
      const account = auth.accounts.get(email)!;
      if (init.method === "PUT") {
        if (account.password === body.password) return refuse(422, "same_password");
        account.password = body.password;
      }
      return Response.json(userOf(email));
    }
    default: // O nome da pessoa, no banco.
      return Response.json([]);
  }
}

// ---------------------------------------------------------------------------------------------
// O navegador
// ---------------------------------------------------------------------------------------------

type Screen = { path: string; html: string };
const PAGES: Record<string, (props: never) => unknown> = {
  "/email-link": EmailLinkPage,
  "/email-link/used": UsedLinkPage,
  "/forgot-password": ForgotPasswordPage,
  "/login": LoginPage,
  "/signup": SignUpPage,
  "/update-password": UpdatePasswordPage,
};

/** Para onde o redirect() do Next mandou. */
function redirected(error: unknown): string {
  const digest = String((error as { digest?: unknown }).digest);
  if (!digest.startsWith("NEXT_REDIRECT")) throw error;
  return digest.split(";").slice(2, -2).join(";");
}

/** Abre um endereço do app e segue os redirecionamentos até uma tela (fora da entrada, só o caminho). */
async function visit(href: string): Promise<Screen> {
  const url = new URL(href, SITE);
  expect(url.origin, href).toBe(SITE);
  if (url.pathname === "/auth/confirm") {
    return visit((await GET(new NextRequest(url))).headers.get("location")!);
  }
  const path = `${url.pathname}${url.search}`;
  const page = PAGES[url.pathname];
  if (!page) return { path, html: "" };
  const query = Promise.resolve(Object.fromEntries(url.searchParams));
  try {
    return {
      path,
      html: renderToStaticMarkup((await page({ searchParams: query } as never)) as never),
    };
  } catch (error) {
    return visit(redirected(error));
  }
}

const text = (html: string) => html.replaceAll("&amp;", "&").replaceAll("&quot;", '"');

/** O destino do link com este texto. */
function link(screen: Screen, label: string): string {
  const anchor = [...screen.html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].find(
    ([, , inside]) => inside!.replace(/<[^>]+>/g, "").trim() === label,
  );
  expect(anchor, `link "${label}" em ${screen.path}`).toBeDefined();
  return text(anchor![1]!);
}

const hidden = (screen: Screen): Record<string, string> =>
  Object.fromEntries(
    [...screen.html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(
      ([, name, value]) => [name!, text(value!)],
    ),
  );

type Action = (prev: ActionState, data: FormData) => Promise<ActionState>;
/** Preenche e envia o formulário da tela: a tela com a resposta, ou a do redirecionamento. */
async function submit(screen: Screen, action: Action, fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ ...hidden(screen), ...fields }))
    data.set(name, value);
  try {
    mocks.answer = await action({ status: "idle" }, data);
  } catch (error) {
    return visit(redirected(error));
  }
  const answered = await visit(screen.path);
  mocks.answer = null;
  return answered;
}

/** Toca no botão da página que o link do e-mail abre (POST do formulário comum). */
async function press(screen: Screen): Promise<Screen> {
  const response = await POST(
    new NextRequest(`${SITE}/auth/confirm`, {
      method: "POST",
      headers: {
        host: new URL(SITE).host,
        origin: SITE,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(hidden(screen)).toString(),
    }),
  );
  return visit(response.headers.get("location")!);
}

/** O link do último e-mail, como o modelo do repositório o monta (supabase/templates). */
function emailLink(type: Mail["type"], to = EMAIL): string {
  const mail = auth.mail.find((m) => m.to === to && m.type === type);
  expect(mail, `e-mail "${type}" para ${to}`).toBeDefined();
  const query = { token_hash: mail!.token, type, redirect_to: mail!.redirectTo };
  return `${SITE}/auth/confirm?${new URLSearchParams(query)}`;
}

const at = (path: string, next: string) => `${path}?next=${encodeURIComponent(next)}`;
const newPassword = (password: string) => ({ password, confirmPassword: password });
const signUp = async (password: string, next = INVITE, email = EMAIL) =>
  submit(await visit(at("/signup", next)), signUpAction, {
    fullName: "Pessoa Fictícia",
    email,
    ...newPassword(password),
  });

/** Entra com esta senha, num aparelho sem sessão: onde a pessoa vai parar, ou o que a tela diz. */
async function signIn(password: string, next = "/portal"): Promise<string> {
  mocks.cookies.clear();
  const screen = await submit(await visit(at("/login", next)), signInAction, {
    email: EMAIL,
    password,
  });
  return /role="alert".*?<p[^>]*>(.*?)<\/p>/.exec(screen.html)?.[1] ?? screen.path;
}

beforeEach(() => {
  mocks.cookies.clear();
  mocks.answer = null;
  auth.accounts.clear();
  auth.mail = [];
  auth.calls = [];
  auth.clock = 0;
  auth.down.clear();
  vi.stubGlobal("fetch", vi.fn(fakeAuth));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const account = (over: Partial<Account> = {}) =>
  auth.accounts.set(EMAIL, {
    password: "Esquecida2026",
    confirmed: true,
    createdAt: 0,
    sentAt: 0,
    ...over,
  });

describe("Esqueci minha senha no meio de um convite: a senha nova leva de volta a ele", () => {
  /** Do "Esqueci minha senha" até a tela com a senha salva. */
  async function resetFrom(screen: Screen): Promise<Screen> {
    const forgot = await visit(link(screen, "Esqueci minha senha"));
    await submit(forgot, requestPasswordResetAction, { email: EMAIL });
    const button = await visit(emailLink("recovery"));
    return submit(await press(button), updatePasswordAction, newPassword(MINE));
  }

  it("vindo de Entrar", async () => {
    account();
    const saved = await resetFrom(await visit(at("/login", INVITE)));
    expect(saved.html).toContain("Senha atualizada com sucesso.");
    expect(link(saved, "Voltar ao convite")).toBe(INVITE);
    expect(await signIn(MINE)).toBe("/portal");
  });

  it("vindo de Criar conta, com um e-mail que já tem conta", async () => {
    account();
    expect(link(await resetFrom(await signUp(MINE)), "Voltar ao convite")).toBe(INVITE);
  });

  it("o destino com busca chega inteiro", async () => {
    account();
    const next = "/app/academia-a/students?q=ana&page=2";
    const saved = await resetFrom(await visit(at("/login", next)));
    expect(link(saved, "Continuar")).toBe(next);
  });

  it("sem convite, tudo como antes: do login à senha nova e ao painel", async () => {
    account();
    const saved = await resetFrom(await visit("/login"));
    expect(saved.path).toBe("/update-password");
    expect(link(saved, "Ir para o painel")).toBe("/app");
  });

  it("link vencido, duas vezes: o login manda pedir outro, e o convite segue uma vez só no endereço", async () => {
    account();
    let screen = await visit(at("/login", INVITE));
    for (let attempt = 0; attempt < 2; attempt++) {
      const forgot = await visit(link(screen, "Esqueci minha senha"));
      expect(hidden(forgot)).toEqual({ next: INVITE });
      expect(link(forgot, "Voltar para entrar")).toBe(at("/login", INVITE));
      await submit(forgot, requestPasswordResetAction, { email: EMAIL });
      const button = await visit(emailLink("recovery"));
      auth.mail = [];
      screen = await press(button);
      expect(screen.html).toContain("Para trocar a senha, peça outro em Esqueci minha senha.");
      expect(link(screen, "Criar conta")).toBe(at("/signup", INVITE));
      // Quem lembrar da senha e entrar passa pela senha nova, e dela vai ao convite.
      expect(hidden(screen)).toEqual({ next: at("/update-password", INVITE) });
    }
    expect(link(await resetFrom(screen), "Voltar ao convite")).toBe(INVITE);
  });

  it("a sessão cai na tela da senha nova: entrar de novo volta a ela, com o convite", async () => {
    account({ password: MINE });
    const path = at("/update-password", INVITE);
    // Abrindo a tela sem sessão, e enviando a senha depois de a sessão acabar.
    const opened = await visit(path);
    expect(opened.path).toBe(at("/login", path));
    expect(opened.html).toContain("para aceitar o convite.");
    expect(await signIn(MINE, path)).toBe(path);
    const screen = await visit(path);
    mocks.cookies.clear();
    expect((await submit(screen, updatePasswordAction, newPassword(OTHERS))).path).toBe(
      opened.path,
    );
  });

  it.each([
    "https://evil.test/x",
    "//evil.test/x",
    "/\\evil.test",
    "/.//evil.test/x",
    "javascript:alert(1)",
    "/update-password?next=https://evil.test",
    "/update-password?next=/update-password",
  ])("destino que não vale (%s): cai no painel", async (next) => {
    account();
    await signIn("Esquecida2026"); // A tela da senha nova só abre com sessão.
    for (const path of ["/login", "/signup", "/forgot-password", "/update-password"]) {
      const screen = await visit(at(path, next));
      expect(new URL(screen.path, SITE).pathname).toBe(path);
      const targets = [...screen.html.matchAll(/ href="([^"]*)"/g)].map(([, href]) => text(href!));
      for (const target of [...targets, hidden(screen).next!])
        expect(new URL(target, SITE).origin, `${path}: ${target}`).toBe(SITE);
    }
    const saved = await resetFrom(await visit(at("/login", next)));
    expect(link(saved, "Ir para o painel")).toBe("/app");
  });
});

describe("a senha de quem cadastrou o e-mail antes, sem confirmar", () => {
  it("cadastro de primeira: confirma e vai direto ao convite, com a senha digitada", async () => {
    await signUp(MINE);
    auth.clock = 3000; // Abriu o e-mail quase uma hora depois.
    expect((await press(await visit(emailLink("email")))).path).toBe(INVITE);
    expect(auth.calls).not.toContain("PUT /user");
    expect(await signIn(MINE)).toBe("/portal");
  });

  it("outra pessoa cadastrou antes: a senha dela não entra mais, e a dona cria a sua e volta ao convite", async () => {
    await signUp(OTHERS, "/app");
    auth.clock = 86_400;
    await signUp(MINE);
    const screen = await press(await visit(emailLink("email")));
    expect(screen.path).toMatch(/^\/update-password\?/);
    expect(screen.html).toContain("Já havia um cadastro com este e-mail, sem confirmar.");

    // Já não entra, mesmo que a dona feche esta tela sem criar a senha.
    const session = new Map(mocks.cookies);
    expect(await signIn(OTHERS)).toBe("E-mail ou senha inválidos.");
    mocks.cookies = session;

    // A dona usa a senha que quiser, até a que acabou de digitar no cadastro.
    const saved = await submit(screen, updatePasswordAction, newPassword(MINE));
    expect(link(saved, "Voltar ao convite")).toBe(INVITE);
    expect(await signIn(MINE)).toBe("/portal");
    expect(await signIn(OTHERS)).toBe("E-mail ou senha inválidos.");
  });

  it("a mesma pessoa repete o cadastro com a mesma senha: pode continuar com ela", async () => {
    await signUp(MINE);
    auth.clock = 62; // O mais cedo que o Supabase manda o segundo e-mail.
    await signUp(MINE);
    const screen = await press(await visit(emailLink("email")));
    const saved = await submit(screen, updatePasswordAction, newPassword(MINE));
    expect(saved.html).toContain("Senha atualizada com sucesso.");
    expect(await signIn(MINE)).toBe("/portal");
  });

  it("o serviço cai antes de tirar a senha antiga de uso: pede a senha nova assim mesmo, e fica no log", async () => {
    await signUp(OTHERS);
    auth.clock = 7200;
    await signUp(MINE);
    auth.down.add("PUT /user");
    const screen = await press(await visit(emailLink("email")));
    expect(screen.path).toMatch(/^\/update-password\?/);
    const logged = vi.mocked(console.error).mock.calls.map(String);
    expect(logged).toEqual([expect.stringMatching(/^\[auth\] .*status 503/)]);
    expect(logged[0]).not.toContain(EMAIL);
  });

  it("quem já tinha confirmado não passa por isto: a senha nova e a troca de e-mail seguem como são", async () => {
    account({ createdAt: 0, sentAt: 7200 }); // Confirmou pelo segundo link, faz tempo.
    await submit(await visit("/forgot-password"), requestPasswordResetAction, { email: EMAIL });
    expect((await press(await visit(emailLink("recovery")))).path).toBe("/update-password");
    send(EMAIL, "email_change", `${SITE}/auth/confirm?next=/account`);
    expect((await press(await visit(emailLink("email_change")))).path).toBe("/account");
    expect(auth.calls).not.toContain("PUT /user");
  });

  it("sessão que acabou no meio de um envio: o login diz que nada foi salvo", async () => {
    const SAYS =
      "Sua sessão terminou. Se você estava enviando algo, não foi salvo: entre e envie de novo.";
    expect((await visit("/login?next=%2Fapp%2Fa&error=session")).html).toContain(SAYS);
    // Só o motivo fixo vale: nenhum texto do endereço aparece na tela.
    const other = await visit("/login?next=%2Fapp%2Fa&error=Ligue-para-nos");
    expect(other.html).not.toContain(SAYS);
    expect(other.html).not.toContain("Ligue-para-nos");
  });

  it("os textos mandam pedir a senha nova, e por ela a senha de antes também não vale", async () => {
    await signUp(OTHERS, "/app");
    const expired = await visit(`/login?error=link&next=${encodeURIComponent(INVITE)}`);
    expect(expired.html).toContain(
      "Se ainda não, use Esqueci minha senha para receber outro link e criar uma senha nova.",
    );
    expect(await signIn(OTHERS)).toBe(
      "Confirme o seu e-mail pelo link que enviamos antes de entrar. Se o link venceu, use Esqueci minha senha para receber outro e criar uma senha nova.",
    );

    const forgot = await visit(link(expired, "Esqueci minha senha"));
    await submit(forgot, requestPasswordResetAction, { email: EMAIL });
    await press(await visit(emailLink("recovery")));
    expect(await signIn(OTHERS)).toBe("E-mail ou senha inválidos.");
  });
});

describe("a frase de Criar conta", () => {
  const PILOT = "Durante o piloto";

  it("quem vem de um convite lê qual e-mail usar, e nada de piloto", async () => {
    const portal = (await visit(at("/signup", INVITE))).html;
    expect(portal).toContain(
      "Crie a conta com o e-mail que a academia tem no seu cadastro para aceitar o convite.",
    );
    const team = (await visit(at("/signup", INVITE.replace("/portal", "")))).html;
    expect(team).toContain("Crie a conta com o e-mail para o qual o convite foi feito.");
    for (const html of [portal, team]) expect(html).not.toContain(PILOT);
  });

  it("sem convite no endereço, continua dizendo que o acesso é por convite", async () => {
    expect((await visit("/signup")).html).toContain(PILOT);
    // Um endereço de fora não vale como convite.
    expect((await visit(at("/signup", "https://x.test/invite/portal/a"))).html).toContain(PILOT);
  });
});

describe("tocar de novo em Criar conta", () => {
  it("responde igual para e-mail com conta e sem conta, no mesmo minuto e depois", async () => {
    account();
    const NEW = "nova.pessoa@beltflow.test";
    for (const clock of [1000, 1005, 1100]) {
      auth.clock = clock;
      const known = await signUp(MINE);
      const unknown = await signUp(MINE, INVITE, NEW);
      expect(known.html, `aos ${clock} s`).toContain('role="status"');
      expect(unknown.html.replaceAll(NEW, EMAIL), `aos ${clock} s`).toBe(known.html);
    }
    // O segundo toque chegou ao limite do Supabase, e isso fica só no log.
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("over_email_send_rate_limit"),
    );
  });

  // Sem a quebra, a 375 px um e-mail de 41 letras já passava da borda do cartão e saía cortado.
  it("a mensagem mostra inteiro um e-mail comprido", async () => {
    const LONG = "mariaeduarda.oliveira.santos@academiadeexemplo.test";
    const { html } = await signUp(MINE, INVITE, LONG);
    expect(html).toContain(`<p class="min-w-0 wrap-anywhere">Se ${LONG} ainda não tem conta`);
  });
});

describe("depois de Criar conta: Agora, abra o seu e-mail", () => {
  const read = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("o título muda, e a tela diz o endereço, o prazo e o que fazer se não chegar", async () => {
    expect((await visit(at("/signup", INVITE))).html).toMatch(/<h1[^>]*>Criar conta<\/h1>/);
    const screen = await signUp(MINE);
    expect(screen.html).toMatch(/<h1[^>]*>Agora, abra o seu e-mail<\/h1>/);
    expect(screen.html).not.toMatch(/<form|<h1[^>]*>Criar conta/);
    const text = read(screen.html);
    expect(text).toContain(`Se ${EMAIL} ainda não tem conta, o link de confirmação deve chegar`);
    expect(text).toContain("ele vale 1 hora.");
    expect(text).toContain("Veja também no spam e confira se o endereço está certo.");
    expect(text).toContain("Corrigir o e-mail");
    // O convite segue nas duas saídas de quem já tinha conta.
    expect(link(screen, "Entrar")).toBe(at("/login", INVITE));
    expect(link(screen, "Esqueci minha senha")).toBe(at("/forgot-password", INVITE));
  });
});

describe("o link de confirmar aberto de novo", () => {
  /** Cria a conta, confirma e devolve o link que ficou no e-mail. */
  async function confirmed(next = INVITE): Promise<string> {
    await signUp(MINE, next);
    const used = emailLink("email");
    expect((await press(await visit(used))).path).toBe(next);
    return used;
  }

  it("quem continua conectado lê em que conta está, e Continuar leva ao app ou ao portal, e não para Entrar", async () => {
    for (const next of ["/portal", "/app", INVITE]) {
      auth.accounts.clear();
      mocks.cookies.clear();
      const used = await confirmed(next);
      const screen = await press(await visit(used));
      expect(new URL(screen.path, SITE).pathname).toBe("/email-link/used");
      expect(screen.html).toContain(EMAIL);
      expect(link(screen, "Continuar")).toBe(next);
    }
  });

  it("sem sessão, tudo como antes: o login explica", async () => {
    const used = await confirmed();
    mocks.cookies.clear();
    const screen = await press(await visit(used));
    expect(new URL(screen.path, SITE).pathname).toBe("/login");
    expect(screen.html).toContain("Este link já foi usado ou venceu.");
  });

  it("o link da senha nova que já não vale não finge que deu certo a quem está conectado", async () => {
    await confirmed();
    await submit(await visit("/forgot-password"), requestPasswordResetAction, { email: EMAIL });
    const button = await visit(emailLink("recovery"));
    auth.mail = [];
    expect(new URL((await press(button)).path, SITE).pathname).toBe("/login");
  });
});
