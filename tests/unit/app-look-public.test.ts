import { readFileSync } from "node:fs";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 20a — o que o visitante lê do aplicativo: sempre sem sessão, só pela public_app, e o manifest que sai dela.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    ua: "",
    options: [] as unknown[],
    calls: [] as { fn: string; args: unknown }[],
    result: { data: null as unknown, error: null as { message: string } | null },
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": state.ua }) }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _key: string, options: unknown) => {
    state.options.push(options);
    return {
      rpc: async (fn: string, args: unknown) => {
        state.calls.push({ fn, args });
        return state.result;
      },
    };
  },
}));

const { getPublicApp } = await import("@/lib/public/app");
const { appMetadata } = await import("@/lib/app-look/metadata");
const { GET } = await import("@/app/a/[slug]/aplicativo/manifest/route");
const { GET: icon } = await import("@/app/a/[slug]/aplicativo/icone/route");
const { InstallTitle } = await import("@/components/academy-app/install-title");

const FOLDER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/e0000000-0000-4000-8000-000000000001";
const LOOK = { short_name: "Time A", app_name: "Time A Jiu-Jitsu", color: "#aa0000", icon: FOLDER };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/26.0 Safari/604.1";

beforeEach(() => {
  state.options = [];
  state.calls = [];
  state.result = { data: { name: "Academia A", look: LOOK }, error: null };
});

describe("getPublicApp", () => {
  it("cliente sem sessão, só a public_app, com o endereço em minúsculas", async () => {
    const app = await getPublicApp("Time-A");
    expect(state.calls).toEqual([{ fn: "public_app", args: { p_slug: "time-a" } }]);
    expect(state.options[0]).toMatchObject({
      auth: { persistSession: false, autoRefreshToken: false },
    });
    expect(app).toMatchObject({ slug: "time-a", academyName: "Academia A", own: true });
    expect(app?.look.icons["512"]).toBe(
      `http://127.0.0.1:55321/storage/v1/object/public/app-icons/${FOLDER}/512.png`,
    );
  });

  it("sem aparência, ou com campo fora do formato: a da BeltFlow", async () => {
    for (const look of [
      null,
      { ...LOOK, color: "red" },
      { ...LOOK, icon: "../../x" },
      { ...LOOK, short_name: 1 },
    ]) {
      state.result = { data: { name: "Academia A", look }, error: null };
      expect(await getPublicApp("time-a")).toMatchObject({
        own: false,
        look: { shortName: "BeltFlow" },
      });
    }
  });

  it("academia que não existe, ou endereço inválido: null", async () => {
    expect(await getPublicApp("../x")).toBeNull();
    expect(state.calls).toEqual([]);
    state.result = { data: null, error: null };
    expect(await getPublicApp("time-a")).toBeNull();
  });

  it("estático: não lê cookies, tabela nem a sessão", () => {
    const code = ["src/lib/public/app.ts", "src/lib/public/anon.ts"]
      .map((file) =>
        readFileSync(file, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/\/\/.*$/gm, ""),
      )
      .join("\n");
    expect(code).not.toMatch(
      /next\/headers|@supabase\/ssr|supabase\/server|cookies|\.from\(|SECRET/,
    );
    expect([...code.matchAll(/\.rpc\(\s*"([^"]+)"/g)].map((m) => m[1])).toEqual(["public_app"]);
  });
});

describe("a rota do manifest", () => {
  const get = (query = "", ua = "Chrome") =>
    GET(
      new NextRequest(`http://localhost:3000/a/time-a/aplicativo/manifest${query}`, {
        headers: { "user-agent": ua },
      }),
      { params: Promise.resolve({ slug: "time-a" }) },
    );

  it("muda com o navegador e nunca fica guardada", async () => {
    const response = await get();
    expect(response.headers.get("content-type")).toContain("application/manifest+json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("vary")).toBe("User-Agent");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).toMatchObject({ scope: "/portal/time-a", short_name: "Time A" });
    expect(await (await get("?para=equipe")).json()).toMatchObject({ scope: "/app/time-a" });
    expect(await (await get("?para=equipe", IPHONE)).json()).toMatchObject({ scope: "/" });
  });

  it("404 sem academia; 503 quando o banco falha, para o celular tentar depois", async () => {
    state.result = { data: null, error: null };
    expect((await get()).status).toBe(404);
    state.result = { data: null, error: { message: "relation x" } };
    const failed = await get();
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe("");
  });
});

describe("instalar a partir de uma página da academia", () => {
  it("os metadados são só endereços fixos: um por link na tela, não podem perguntar ao banco", () => {
    expect(appMetadata("time-a", { team: true })).toMatchObject({
      manifest: "/a/time-a/aplicativo/manifest?para=equipe",
      appleWebApp: { capable: true },
      icons: { apple: { url: "/a/time-a/aplicativo/icone" } },
    });
    expect(state.calls).toEqual([]);
    const layouts = ["app/[academySlug]", "portal/[academySlug]"].map((folder) =>
      readFileSync(`src/app/${folder}/layout.tsx`, "utf8"),
    );
    for (const code of layouts) {
      const metadata = /export async function generateMetadata[\s\S]*?\n}\n/.exec(code)![0];
      expect(metadata).toContain("appMetadata((await params).academySlug");
      expect(metadata).not.toMatch(/getPublicApp|requireAcademy|requirePortal/);
    }
  });

  it("o ícone do iPhone leva ao arquivo da vez, ou ao da BeltFlow", async () => {
    const goes = async () => {
      const response = await icon(new Request("http://localhost:3000"), {
        params: Promise.resolve({ slug: "time-a" }),
      });
      expect(response.status).toBe(302);
      expect(response.headers.get("cache-control")).toBe("no-store");
      return response.headers.get("location");
    };
    expect(await goes()).toMatch(new RegExp(`/app-icons/${FOLDER}/apple-180\\.png$`));
    for (const result of [
      { data: { name: "Academia A", look: null }, error: null },
      { data: null, error: null },
      { data: null, error: { message: "x" } },
    ]) {
      state.result = result;
      expect(await goes()).toBe("/apple-icon.png");
    }
  });

  it("o nome debaixo do ícone: só o navegador da Apple pergunta, e a falha não derruba a página", async () => {
    state.ua = "Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile Safari/537.36";
    expect(await InstallTitle({ slug: "time-a" })).toBeNull();
    expect(state.calls).toEqual([]);
    state.ua = IPHONE;
    expect((await InstallTitle({ slug: "time-a" }))?.props).toEqual({
      name: "apple-mobile-web-app-title",
      content: "Time A",
    });
    state.result = { data: null, error: { message: "x" } };
    expect(await InstallTitle({ slug: "time-a" })).toBeNull();
  });
});
