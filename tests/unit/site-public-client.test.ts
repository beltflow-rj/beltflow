import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b (D-S7-7, S1): a leitura do site público usa um cliente sem cookies e sem sessão
// (sempre `anon`), só chama public_site e não guarda nada em cache.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    created: [] as { key: string; options: Record<string, unknown> }[],
    calls: [] as { fn: string; args: unknown }[],
    result: { data: null as unknown, error: null as { message: string } | null },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, key: string, options: Record<string, unknown>) => {
    state.created.push({ key, options });
    return {
      rpc: async (fn: string, args: unknown) => {
        state.calls.push({ fn, args });
        return state.result;
      },
    };
  },
}));

const { getPublicSite, siteLogoUrl } = await import("@/lib/public/site");

beforeEach(() => {
  state.created = [];
  state.calls = [];
  state.result = { data: null, error: null };
});

describe("getPublicSite", () => {
  it("cliente anônimo (chave publicável), sem sessão, e só public_site com o slug", async () => {
    state.result = { data: { academy: { name: "Academia Demo" } }, error: null };
    expect(await getPublicSite("Academia-Demo")).toEqual({ academy: { name: "Academia Demo" } });
    expect(state.created).toHaveLength(1);
    expect(state.created[0]!.key).toBe("sb_publishable_teste_unitario_000000000");
    expect(state.created[0]!.options).toMatchObject({
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    expect(state.calls).toEqual([{ fn: "public_site", args: { p_slug: "academia-demo" } }]);
  });

  it("o fetch do cliente pede sem cache", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    await getPublicSite("academia-demo");
    const options = state.created[0]!.options as { global: { fetch: typeof fetch } };
    await options.global.fetch("http://127.0.0.1:55321/rest/v1/rpc/public_site", {
      method: "POST",
    });
    expect(spy).toHaveBeenCalledWith(
      "http://127.0.0.1:55321/rest/v1/rpc/public_site",
      expect.objectContaining({ method: "POST", cache: "no-store" }),
    );
    spy.mockRestore();
  });

  it("sem site (null, lista ou valor solto): null, para o mesmo 404", async () => {
    expect(await getPublicSite("academia-demo")).toBeNull();
    for (const data of [[], "x", 1, true]) {
      state.result = { data, error: null };
      expect(await getPublicSite("academia-demo")).toBeNull();
    }
  });

  it("slug fora do formato: null sem ir ao banco", async () => {
    for (const slug of ["", "a", "../x", "Á", "a b", "-ab", "x".repeat(60)])
      expect(await getPublicSite(slug)).toBeNull();
    expect(state.calls).toHaveLength(0);
  });

  it("erro do banco: exceção genérica, sem a mensagem bruta", async () => {
    state.result = { data: null, error: { message: "relation public.leads does not exist" } };
    await expect(getPublicSite("academia-demo")).rejects.toThrow(
      "Falha ao carregar o site da academia.",
    );
  });
});

describe("siteLogoUrl", () => {
  const academy = "11111111-2222-4333-8444-555555555555";
  const file = "66666666-7777-4888-9999-000000000000";

  it("monta a URL pública do bucket site-assets", () => {
    expect(siteLogoUrl(`${academy}/logo-${file}.png`)).toBe(
      `http://127.0.0.1:55321/storage/v1/object/public/site-assets/${academy}/logo-${file}.png`,
    );
  });

  it("caminho fora do formato não vira URL", () => {
    for (const path of [null, "", `${academy}/logo-${file}.svg`, `../${file}.png`, "x/logo-y.jpg"])
      expect(siteLogoUrl(path)).toBeNull();
  });
});

describe("o arquivo do site público (estático)", () => {
  const text = readFileSync(join(process.cwd(), "src/lib/public/site.ts"), "utf8");
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

  it("não lê cookies nem a sessão", () => {
    expect(code).not.toMatch(/next\/headers|@supabase\/ssr|@\/lib\/supabase\/server|cookies/);
  });

  it("só chama public_site", () => {
    expect([...code.matchAll(/\.rpc\(\s*"([^"]+)"/g)].map((m) => m[1])).toEqual(["public_site"]);
    expect(code.match(/\.rpc\(/g)).toHaveLength(1);
    expect(code).not.toMatch(/\.from\(|\.storage\b|\.auth\./);
  });
});
