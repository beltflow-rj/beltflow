import { RequestCookies } from "next/dist/server/web/spec-extension/cookies";
import {
  appendMutableCookies,
  MutableRequestCookiesAdapter,
} from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import nextConfig from "../../next.config";

// Sessão do Supabase no servidor, com @supabase/ssr e auth-js de verdade: só a rede (fetch) e o
// cookies() do Next são simulados.
// - security-SEC2-01: "Sair" encerra a sessão deste aparelho mesmo quando o /logout do servidor de
//   autenticação falha (antes: a tela ia para o login e a sessão ficava no navegador).
// - security-SEC2-04 (mitigação): os cookies de sessão são HttpOnly (o app não lê a sessão no
//   navegador; um script na página não copia o token).
// - security-SEC2-02: sem sessão, o proxy não redireciona a chamada de Server Action (o 307 virava
//   "sem conexão" na tela); a própria ação exige a sessão.
// - security-SEC3-AUTH-01 a 04 e 06: "Sair" só neste aparelho (escopo local, decisão SEC2-05), a
//   resposta expira os cookies de um jeito que sobrevive à junção de cookies do Next, o "Sair" não
//   espera o servidor de autenticação (nem no proxy), Secure em HTTPS, X-Forwarded-Host com dois
//   valores.
// - sign-out-403-after-invite: o Origin do "Sair" é o que o navegador manda em cada política de
//   referência, e não sempre o certo.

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
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar.cookies].map(([name, value]) => ({ name, value })),
    get: (name: string) =>
      jar.cookies.has(name) ? { name, value: jar.cookies.get(name) } : undefined,
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      jar.sets.push({ name, value, options });
      if (value === "" || options?.maxAge === 0) jar.cookies.delete(name);
      else jar.cookies.set(name, value);
    },
  }),
  headers: async () => new Headers(),
}));

const COOKIE = "sb-127-auth-token";
const USER_ID = "11111111-2222-4333-8444-555555555555";
const b64url = (s: string) => Buffer.from(s).toString("base64url");

function session(expiresIn = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "teste" }));
  const payload = b64url(
    JSON.stringify({
      sub: USER_ID,
      exp: now + expiresIn,
      iat: now,
      role: "authenticated",
      aud: "authenticated",
      session_id: "66666666-7777-4888-8999-000000000000",
      email: "teste@beltflow.test",
    }),
  );
  return {
    access_token: `${header}.${payload}.YXNzaW5hdHVyYQ`,
    token_type: "bearer",
    expires_in: expiresIn,
    expires_at: now + expiresIn,
    refresh_token: "refresh-token-teste",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "teste@beltflow.test",
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}
const sessionCookie = () => `base64-${b64url(JSON.stringify(session()))}`;

/**
 * Rede: o /logout responde `logout` (status), cai ou fica pendurado; o login devolve uma sessão;
 * a renovação (refresh) responde `refresh` ("down": cai; "hang": nunca responde).
 */
function stubNetwork(logout: number | "down" | "hang", refresh: "ok" | "down" | "hang" = "ok") {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      if (url.includes("/auth/v1/logout")) {
        if (logout === "hang") return new Promise<Response>(() => {});
        if (logout === "down") throw new TypeError("fetch failed");
        return logout === 204
          ? new Response(null, { status: 204 })
          : new Response(JSON.stringify({ msg: "falha simulada" }), {
              status: logout,
              headers: { "content-type": "application/json" },
            });
      }
      if (url.includes("/auth/v1/token?grant_type=password")) {
        return new Response(JSON.stringify(session()), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
        if (refresh === "hang") return new Promise<Response>(() => {});
        if (refresh === "down") throw new TypeError("fetch failed");
        return new Response(JSON.stringify(session()), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ msg: "chamada inesperada" }), { status: 500 });
    }),
  );
  return calls;
}

function signOutRequest(extra: Record<string, string> = {}, body?: FormData): NextRequest {
  return new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}/auth/sign-out`, {
    method: "POST",
    ...(body ? { body } : {}),
    headers: {
      origin: env.NEXT_PUBLIC_SITE_URL,
      host: "localhost:3000",
      cookie: `${COOKIE}=${jar.cookies.get(COOKIE) ?? ""}; outro=1`,
      ...extra,
    },
  });
}

/**
 * O que o navegador recebe de verdade: depois do handler, o Next junta os cookies gravados pelo
 * cookies() (a biblioteca) com os da resposta, relendo o Set-Cookie da resposta
 * (appendMutableCookies em app-route/module.js). Os da resposta têm precedência.
 */
function setCookiesAfterNextMerge(response: Response): string[] {
  const mutable = MutableRequestCookiesAdapter.wrap(new RequestCookies(new Headers()));
  for (const write of jar.sets) mutable.set(write.name, write.value, write.options);
  appendMutableCookies(response.headers, mutable);
  return response.headers.getSetCookie();
}

const expired = (cookie: string) =>
  /Expires=Thu, 01 Jan 1970 00:00:00 GMT/i.test(cookie) || /Max-Age=0(;|$)/i.test(cookie);

/** O cookie de sessão foi apagado no cookies() do Next (a biblioteca encerrou a sessão local). */
const removedByLibrary = () =>
  jar.sets.some((s: SetCall) => s.name.startsWith(COOKIE) && s.options?.maxAge === 0);

beforeEach(() => {
  jar.cookies = new Map([[COOKIE, sessionCookie()]]);
  jar.sets = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Sair: a sessão sai deste aparelho mesmo com o servidor de autenticação fora (security-SEC2-01)", () => {
  for (const logout of [503, 500, 429, "down"] as const) {
    it(`/logout ${logout === "down" ? "sem rede" : logout}: a sessão local é apagada antes de ir para o login`, async () => {
      const calls = stubNetwork(logout);
      const { POST } = await import("@/app/auth/sign-out/route");
      const response = await POST(signOutRequest());
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(`${env.NEXT_PUBLIC_SITE_URL}/login`);
      // Antes: com o /logout falhando, o cookie ficava, e /app abria a conta anterior.
      expect(jar.cookies.has(COOKIE)).toBe(false);
      expect(removedByLibrary()).toBe(true);
      // Só esta sessão (escopo local, security-SEC3-AUTH-01): uma chamada, e o erro vai para o log.
      expect(calls.filter((url) => url.includes("/logout"))).toEqual([
        `${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/logout?scope=local`,
      ]);
    });
  }

  it("só neste aparelho: o celular do professor continua conectado quando alguém sai no tablet (security-SEC3-AUTH-01, decisão SEC2-05)", async () => {
    // Antes: signOut() no escopo global revogava as sessões de todos os aparelhos da conta.
    const calls = stubNetwork(204);
    const { POST } = await import("@/app/auth/sign-out/route");
    await POST(signOutRequest());
    const logout = calls.filter((url) => url.includes("/logout"));
    expect(logout).toEqual([`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/logout?scope=local`]);
    expect(logout.some((url) => url.includes("scope=global"))).toBe(false);
  });

  it("a resposta expira todo cookie de sessão do Supabase que veio no pedido (e só eles), também depois da junção de cookies do Next (security-SEC3-AUTH-02)", async () => {
    stubNetwork("down");
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(signOutRequest());
    // Antes: `maxAge: 0` sumia na releitura do Set-Cookie (o 0 é falso), e o navegador guardava
    // "sb-…=; Path=/" (cookie de sessão vazio, sem HttpOnly) até fechar.
    const final = setCookiesAfterNextMerge(response);
    const sessionCookies = final.filter((c) => c.startsWith(`${COOKIE}=`));
    expect(sessionCookies.length).toBeGreaterThan(0);
    for (const cookie of sessionCookies) {
      expect(cookie, cookie).toMatch(new RegExp(`^${COOKIE}=;`));
      expect(expired(cookie), cookie).toBe(true);
      expect(cookie, cookie).toMatch(/;\s*HttpOnly/i);
    }
    expect(final.some((c) => c.startsWith("outro="))).toBe(false);
  });

  it("servidor de autenticação pendurado e token vencido: o Sair não espera mais que 3 s, e a resposta apaga a sessão (security-SEC3-AUTH-03)", async () => {
    vi.useFakeTimers();
    try {
      const old = { ...session(), expires_at: Math.floor(Date.now() / 1000) - 60 };
      jar.cookies = new Map([[COOKIE, `base64-${b64url(JSON.stringify(old))}`]]);
      // A renovação e o /logout nunca respondem: antes, o Sair levava uns 50 s (25 s no proxy e
      // mais 25 s na rota) e, se a pessoa desistisse, a sessão ficava no tablet.
      stubNetwork("hang", "hang");
      const { POST } = await import("@/app/auth/sign-out/route");
      let done: Response | null = null;
      void POST(signOutRequest()).then((r) => {
        done = r;
      });
      await vi.advanceTimersByTimeAsync(2_900);
      expect(done).toBeNull();
      await vi.advanceTimersByTimeAsync(200);
      expect(done).not.toBeNull();
      const response = done as unknown as Response;
      expect(response.status).toBe(303);
      const sessionCookies = setCookiesAfterNextMerge(response).filter((c) =>
        c.startsWith(`${COOKIE}=`),
      );
      expect(sessionCookies.length).toBeGreaterThan(0);
      for (const cookie of sessionCookies) expect(expired(cookie), cookie).toBe(true);
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("não respondeu"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("o proxy não renova a sessão no Sair (security-SEC3-AUTH-03)", async () => {
    const old = { ...session(), expires_at: Math.floor(Date.now() / 1000) - 60 };
    const calls = stubNetwork(204, "hang");
    const { updateSession } = await import("@/lib/supabase/proxy");
    const response = await updateSession(
      new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}/auth/sign-out`, {
        method: "POST",
        headers: { cookie: `${COOKIE}=base64-${b64url(JSON.stringify(old))}` },
      }),
    );
    // Antes: o proxy tentava renovar o token vencido (até uns 25 s com o servidor fora).
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(calls).toEqual([]);
  });

  it("atrás de mais de um proxy (X-Forwarded-Host com dois valores), o Sair da própria página passa (security-SEC3-AUTH-06)", async () => {
    stubNetwork(204);
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(
      signOutRequest({ "x-forwarded-host": "localhost:3000, proxy.interno" }),
    );
    // Antes: 403 "Pedido recusado.", e a sessão continuava.
    expect(response.status).toBe(303);
    expect(jar.cookies.has(COOKIE)).toBe(false);
    // Outro site continua recusado, mesmo com o primeiro valor certo no cabeçalho de outro.
    const other = await POST(
      signOutRequest({
        origin: "https://outro-site.example",
        "x-forwarded-host": "localhost:3000, proxy.interno",
      }),
    );
    expect(other.status).toBe(403);
  });

  it("desliga os avisos deste aparelho antes de encerrar a sessão, e volta para onde pediram (Sprint 20b)", async () => {
    const calls = stubNetwork(204);
    const form = new FormData();
    form.set("device", "https://web.push.apple.com/abc");
    form.set("next", "/invite/portal/x");
    const { POST } = await import("@/app/auth/sign-out/route");
    // A rede falsa recusa a função: o Sair segue do mesmo jeito.
    const response = await POST(signOutRequest({}, form));
    expect(response.headers.get("location")).toBe(
      `${env.NEXT_PUBLIC_SITE_URL}/login?next=%2Finvite%2Fportal%2Fx`,
    );
    const order = calls.map((url) => new URL(url).pathname);
    expect(order).toEqual(["/rest/v1/rpc/remove_push_device", "/auth/v1/logout"]);
    expect(jar.cookies.has(COOKIE)).toBe(false);
    // Sem avisos ligados, nenhuma chamada a mais.
    calls.length = 0;
    jar.cookies = new Map([[COOKIE, sessionCookie()]]);
    await POST(signOutRequest());
    expect(calls.some((url) => url.includes("remove_push_device"))).toBe(false);
  });

  it("/logout respondeu: uma chamada só, e a sessão sai", async () => {
    const calls = stubNetwork(204);
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(signOutRequest());
    expect(response.status).toBe(303);
    expect(jar.cookies.has(COOKIE)).toBe(false);
    expect(calls.filter((url) => url.includes("/logout"))).toHaveLength(1);
  });

  it("pedido de outro site: recusado, e a sessão continua", async () => {
    const calls = stubNetwork(204);
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(
      new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}/auth/sign-out`, {
        method: "POST",
        headers: { origin: "https://outro-site.example", host: "localhost:3000" },
      }),
    );
    expect(response.status).toBe(403);
    expect(calls).toEqual([]);
    expect(jar.cookies.has(COOKIE)).toBe(true);
  });
});

describe("cookies de sessão HttpOnly (security-SEC2-04, mitigação)", () => {
  it("o login grava a sessão em cookies que o navegador não deixa um script ler", async () => {
    jar.cookies = new Map();
    stubNetwork(204);
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: "teste@beltflow.test",
      password: "senha-de-teste",
    });
    expect(error).toBeNull();
    const written = jar.sets.filter((s: SetCall) => s.name.startsWith(COOKIE) && s.value !== "");
    expect(written.length).toBeGreaterThan(0);
    for (const cookie of written) expect(cookie.options).toMatchObject({ httpOnly: true });
  });

  it("o proxy renova a sessão com cookies HttpOnly", async () => {
    // Token vencido: o proxy renova (refresh) e grava os cookies novos na resposta.
    const expired = { ...session(), expires_at: Math.floor(Date.now() / 1000) - 60 };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
          return new Response(JSON.stringify(session()), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ keys: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const { updateSession } = await import("@/lib/supabase/proxy");
    const response = await updateSession(
      new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}/app`, {
        headers: { cookie: `${COOKIE}=base64-${b64url(JSON.stringify(expired))}` },
      }),
    );
    const sessionCookies = response.headers
      .getSetCookie()
      .filter((c) => c.startsWith(COOKIE) && !/Max-Age=0/i.test(c));
    expect(sessionCookies.length).toBeGreaterThan(0);
    for (const cookie of sessionCookies) expect(cookie).toMatch(/;\s*HttpOnly/i);
  });
});

describe("proxy sem sessão (security-SEC2-02)", () => {
  async function proxied(
    init: { method?: string; headers?: Record<string, string> },
    path = "/app/academia-demo/attendance/eeeeeeee-0000-4000-8000-000000000001",
  ) {
    stubNetwork(204);
    const { updateSession } = await import("@/lib/supabase/proxy");
    return updateSession(new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}${path}`, init));
  }
  const MARKS = "/app/academia-demo/attendance/eeeeeeee-0000-4000-8000-000000000001/marks";

  it("marcação pelo caminho próprio da chamada (POST .../marks): passa, e o Route Handler exige a sessão (a linha diz que a sessão acabou)", async () => {
    const response = await proxied(
      { method: "POST", headers: { "content-type": "application/json" } },
      MARKS,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("só o POST no caminho exato das marcações passa: GET nele e POST num caminho parecido vão para o login", async () => {
    expect((await proxied({}, MARKS)).status).toBe(307);
    for (const path of [
      `${MARKS}/x`,
      "/app/academia-demo/marks",
      "/app/academia-demo/students/eeeeeeee-0000-4000-8000-000000000001/marks",
    ]) {
      expect((await proxied({ method: "POST" }, path)).status, path).toBe(307);
    }
  });

  it("página protegida: vai para o login, com o caminho de volta", async () => {
    const response = await proxied({});
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `${env.NEXT_PUBLIC_SITE_URL}/login?next=%2Fapp%2Facademia-demo%2Fattendance%2Feeeeeeee-0000-4000-8000-000000000001`,
    );
  });

  it("chamada de Server Action: passa, e a própria ação exige a sessão (redireciona ou recusa de um jeito que a tela entende)", async () => {
    const response = await proxied({ method: "POST", headers: { "next-action": "7f00aa" } });
    // Antes: 307 para /login; o fetch seguia como POST, a resposta não era de Server Action, e a
    // chamada mostrava "Não foi possível falar com o servidor" em cada marcação.
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("POST de formulário sem o cabeçalho de Server Action continua indo para o login", async () => {
    const response = await proxied({ method: "POST" });
    expect(response.status).toBe(307);
  });
});

describe("cookies de sessão Secure em HTTPS (security-SEC3-AUTH-04)", () => {
  afterEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = env.NEXT_PUBLIC_SITE_URL;
    vi.resetModules();
  });

  it("no site HTTPS, a sessão e a expiração no Sair saem com Secure e só do próprio endereço; no local (HTTP), com o nome padrão", async () => {
    // Antes: { httpOnly: true } só, e o @supabase/ssr não liga o Secure sozinho.
    process.env.NEXT_PUBLIC_SITE_URL = "https://beltflow-wheat.vercel.app";
    vi.resetModules();
    jar.cookies = new Map();
    stubNetwork(204);
    const https = await import("@/lib/supabase/cookie-options");
    expect(https.SESSION_COOKIE_OPTIONS).toMatchObject({ httpOnly: true, secure: true });
    const { createClient } = await import("@/lib/supabase/server");
    const { error } = await (
      await createClient()
    ).auth.signInWithPassword({
      email: "teste@beltflow.test",
      password: "senha-de-teste",
    });
    expect(error).toBeNull();
    // As três condições do prefixo __Host-: sem elas, o navegador recusa o cookie e ninguém entra.
    const written = jar.sets.filter((s: SetCall) => s.value !== "");
    expect(written.length).toBeGreaterThan(0);
    for (const cookie of written) {
      expect(cookie.name).toMatch(/^__Host-beltflow-session/);
      expect(cookie.options).toMatchObject({ secure: true, path: "/" });
      expect(cookie.options).not.toHaveProperty("domain");
      expect(cookie.options).not.toHaveProperty("name");
    }
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(
      new NextRequest("https://beltflow-wheat.vercel.app/auth/sign-out", {
        method: "POST",
        headers: {
          origin: "https://beltflow-wheat.vercel.app",
          host: "beltflow-wheat.vercel.app",
          cookie: `__Host-beltflow-session.0=${sessionCookie()}; ${COOKIE}=antigo; outro=1`,
        },
      }),
    );
    const cleared = setCookiesAfterNextMerge(response);
    expect(cleared.some((c) => c.startsWith("__Host-beltflow-session.0=;"))).toBe(true);
    expect(cleared.some((c) => c.startsWith(`${COOKIE}=;`))).toBe(true);
    expect(cleared.some((c) => c.startsWith("outro="))).toBe(false);
    for (const cookie of cleared) {
      expect(cookie, cookie).toMatch(/;\s*Secure/i);
      expect(cookie, cookie).toMatch(/;\s*Path=\/(;|$)/i);
      expect(cookie, cookie).not.toMatch(/;\s*Domain=/i);
    }

    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    vi.resetModules();
    const http = await import("@/lib/supabase/cookie-options");
    expect(http.SESSION_COOKIE_OPTIONS.secure).toBe(false);
    expect(http.SESSION_COOKIE_OPTIONS.name).toBeUndefined();
  });

  it("um cookie de sessão gravado pela loja, com o nome padrão, não abre sessão no app", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://beltflowjj.com.br";
    vi.resetModules();
    stubNetwork(204);
    const { createClient } = await import("@/lib/supabase/server");
    jar.cookies = new Map([[COOKIE, sessionCookie()]]);
    expect((await (await createClient()).auth.getSession()).data.session).toBeNull();
    // O mesmo valor, no cookie que só o app grava: abre.
    jar.cookies = new Map([["__Host-beltflow-session", sessionCookie()]]);
    expect((await (await createClient()).auth.getSession()).data.session).not.toBeNull();
  });
});

describe("Sair e entrar com outra conta (convite do portal)", () => {
  const INVITE_PAGE = "/invite/portal/abc";

  /** A Referrer-Policy que o next.config.ts põe na página: vale a última regra que casa. */
  async function referrerPolicy(pathname: string): Promise<string> {
    const rules = (await nextConfig.headers!()).filter(({ source }) =>
      pathname.startsWith(source.replace("/:path*", "")),
    );
    const values = rules.flatMap(({ headers }) =>
      headers.filter(({ key }) => key === "Referrer-Policy").map(({ value }) => value),
    );
    return values.at(-1)!;
  }

  /**
   * O Origin que o navegador manda no POST de um formulário para o próprio site (Fetch Standard,
   * "append a request Origin header"): com `no-referrer`, a origem vai escondida. As outras
   * políticas só a escondem ao sair do site ou ao passar de HTTPS para HTTP.
   */
  const originSent = (policy: string) =>
    policy === "no-referrer" ? "null" : env.NEXT_PUBLIC_SITE_URL;

  async function formRequest(next: string, policy?: string): Promise<NextRequest> {
    return new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}/auth/sign-out`, {
      method: "POST",
      headers: {
        origin: originSent(policy ?? (await referrerPolicy(INVITE_PAGE))),
        host: "localhost:3000",
        cookie: `${COOKIE}=${jar.cookies.get(COOKIE) ?? ""}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ next }).toString(),
    });
  }

  it("o `next` deste site vai para o login", async () => {
    stubNetwork(204);
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(await formRequest(INVITE_PAGE));
    // Antes: a página do convite usava no-referrer, e o "Sair" dela respondia 403 sempre.
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `${env.NEXT_PUBLIC_SITE_URL}/login?next=${encodeURIComponent(INVITE_PAGE)}`,
    );
    expect(jar.cookies.has(COOKIE)).toBe(false);
  });

  it("no-referrer esconde a origem, e o Sair recusa o pedido: não serve para página nenhuma do app", async () => {
    const calls = stubNetwork(204);
    const { POST } = await import("@/app/auth/sign-out/route");
    expect((await POST(await formRequest(INVITE_PAGE, "no-referrer"))).status).toBe(403);
    expect(calls).toEqual([]);
    expect(jar.cookies.has(COOKIE)).toBe(true);
    // As duas que o app usa: para fora vai só o domínio, nunca o token do convite.
    expect(await referrerPolicy(INVITE_PAGE)).toBe("strict-origin");
    expect(await referrerPolicy("/app")).toBe("strict-origin-when-cross-origin");
  });

  it.each(["https://evil.test/x", "//evil.test", "/\\evil.test", ""])(
    "`next` de fora (%s) é ignorado: login sem destino",
    async (next) => {
      stubNetwork(204);
      const { POST } = await import("@/app/auth/sign-out/route");
      const response = await POST(await formRequest(next));
      expect(response.headers.get("location")).toBe(`${env.NEXT_PUBLIC_SITE_URL}/login`);
    },
  );
});
