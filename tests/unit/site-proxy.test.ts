import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b (D-S7-7, S1): o site público da academia (/a/*) fica fora da renovação de sessão. O
// proxy não cria o cliente Supabase ali, e a resposta não traz Set-Cookie, nem com uma sessão da
// equipe nos cookies que o Supabase quisesse renovar. Fora de /a, a renovação continua.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return { created: 0 };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: {
      cookies: {
        setAll: (c: { name: string; value: string; options: object }[], h?: object) => void;
      };
    },
  ) => {
    state.created += 1;
    return {
      auth: {
        // Simula a renovação do token: o Supabase grava o cookie novo na resposta.
        getClaims: async () => {
          options.cookies.setAll([
            { name: "sb-127-auth-token", value: "renovado", options: { path: "/" } },
          ]);
          return { data: { claims: { sub: "11111111-2222-4333-8444-555555555555" } }, error: null };
        },
      },
    };
  },
}));

const { isPublicSitePath, updateSession } = await import("@/lib/supabase/proxy");

function visit(path: string, method = "GET") {
  return updateSession(
    new NextRequest(`http://localhost:3000${path}`, {
      method,
      headers: { cookie: "sb-127-auth-token=antigo" },
    }),
  );
}

beforeEach(() => {
  state.created = 0;
});

describe("proxy e o site público (Sprint 07b)", () => {
  it.each([
    ["GET", "/a/academia-demo"],
    ["GET", "/a/academia-demo/privacidade"],
    ["GET", "/a/academia-demo/obrigado"],
    ["POST", "/a/academia-demo/interesse"],
    ["GET", "/a/nao-existe"],
  ])("%s %s passa sem sessão, sem cliente Supabase e sem Set-Cookie", async (method, path) => {
    const response = await visit(path, method);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    expect(state.created).toBe(0);
  });

  it("só o prefixo inteiro: /about, /a-b e /academias não são o site", () => {
    expect(isPublicSitePath("/a")).toBe(true);
    expect(isPublicSitePath("/a/x")).toBe(true);
    expect(isPublicSitePath("/about")).toBe(false);
    expect(isPublicSitePath("/a-b")).toBe(false);
    expect(isPublicSitePath("/academias")).toBe(false);
    expect(isPublicSitePath("/app/a")).toBe(false);
  });

  it("fora do site, a sessão continua sendo renovada (Set-Cookie)", async () => {
    const response = await visit("/app/academia-demo");
    expect(state.created).toBe(1);
    expect(response.headers.get("set-cookie")).toContain("sb-127-auth-token=renovado");
  });
});
