import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Sessão do Supabase no servidor, com @supabase/ssr e auth-js de verdade: só a rede (fetch) e o
// cookies() do Next são simulados.
// - security-SEC2-01: "Sair" encerra a sessão deste aparelho mesmo quando o /logout do servidor de
//   autenticação falha (antes: a tela ia para o login e a sessão ficava no navegador).
// - security-SEC2-04 (mitigação): os cookies de sessão são HttpOnly (o app não lê a sessão no
//   navegador; um script na página não copia o token).
// - security-SEC2-02: sem sessão, o proxy não redireciona a chamada de Server Action (o 307 virava
//   "sem conexão" na tela); a própria ação exige a sessão.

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

/** Rede: o /logout responde `logout` (status) ou cai; o login devolve uma sessão. */
function stubNetwork(logout: number | "down") {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      if (url.includes("/auth/v1/logout")) {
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
      return new Response(JSON.stringify({ msg: "chamada inesperada" }), { status: 500 });
    }),
  );
  return calls;
}

function signOutRequest(): NextRequest {
  return new NextRequest(`${env.NEXT_PUBLIC_SITE_URL}/auth/sign-out`, {
    method: "POST",
    headers: {
      origin: env.NEXT_PUBLIC_SITE_URL,
      host: "localhost:3000",
      cookie: `${COOKIE}=${jar.cookies.get(COOKIE) ?? ""}; outro=1`,
    },
  });
}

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
      // Primeiro tenta encerrar em todos os aparelhos (decisão atual); na falha, encerra este.
      expect(calls.filter((url) => url.includes("/logout"))).toEqual([
        `${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/logout?scope=global`,
        `${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/logout?scope=local`,
      ]);
    });
  }

  it("a resposta também apaga todo cookie de sessão do Supabase que veio no pedido (e só eles)", async () => {
    stubNetwork("down");
    const { POST } = await import("@/app/auth/sign-out/route");
    const response = await POST(signOutRequest());
    const setCookies = response.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith(`${COOKIE}=;`) && /Max-Age=0/i.test(c))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("outro="))).toBe(false);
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
  async function proxied(init: { method?: string; headers?: Record<string, string> }) {
    stubNetwork(204);
    const { updateSession } = await import("@/lib/supabase/proxy");
    return updateSession(
      new NextRequest(
        `${env.NEXT_PUBLIC_SITE_URL}/app/academia-demo/attendance/eeeeeeee-0000-4000-8000-000000000001`,
        init,
      ),
    );
  }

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
