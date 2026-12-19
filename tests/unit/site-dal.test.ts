import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b — o site do lado da equipe (src/lib/data/site.ts): lê pela sessão (RLS), filtra pela
// academia da URL, só turmas não arquivadas com "aparece no site", e o editor da plataforma acha a
// academia pelo slug validado.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const LOGO = `${ACADEMY}/logo-99999999-0000-4000-8000-000000000001.png`;

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    calls: [] as { table: string; ops: unknown[][] }[],
    results: new Map<string, { data: unknown; error: unknown }>(),
  };
});

function builder(table: string) {
  const call = { table, ops: [] as unknown[][] };
  state.calls.push(call);
  const proxy: Record<string, unknown> = {};
  for (const op of ["select", "eq", "is", "order", "limit", "maybeSingle"]) {
    proxy[op] = (...args: unknown[]) => {
      call.ops.push([op, ...args]);
      return proxy;
    };
  }
  proxy.then = (resolve: (v: unknown) => void) =>
    Promise.resolve(state.results.get(table) ?? { data: null, error: null }).then(resolve);
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (table: string) => builder(table) }),
}));

const { getPlatformAcademySite, getSiteSettings } = await import("@/lib/data/site");

const siteRow = {
  headline: "Chamada",
  about: null,
  address_line: null,
  whatsapp: "5521999990000",
  instagram: null,
  contact_email: null,
  logo_path: LOGO,
  published: true,
  published_at: "2026-12-18T10:00:00Z",
  unpublished_at: null,
  privacy_text_version: "2026-12-site-provisorio",
  updated_at: "2026-12-18T10:00:00Z",
};
const has = (ops: unknown[][], ...op: unknown[]) =>
  ops.some((o) => JSON.stringify(o) === JSON.stringify(op));

beforeEach(() => {
  state.calls = [];
  state.results = new Map();
});

describe("getSiteSettings", () => {
  it("o site da academia e as turmas marcadas, não arquivadas", async () => {
    state.results.set("academy_sites", { data: siteRow, error: null });
    state.results.set("classes", { data: [{ id: "c1" }, { id: "c2" }], error: null });
    const result = await getSiteSettings(ACADEMY);
    expect(result.classIdsOnSite).toEqual(["c1", "c2"]);
    expect(result.site).toMatchObject({
      headline: "Chamada",
      published: true,
      logoUrl: `http://127.0.0.1:55321/storage/v1/object/public/site-assets/${LOGO}`,
    });
    const site = state.calls.find((c) => c.table === "academy_sites")!;
    const classes = state.calls.find((c) => c.table === "classes")!;
    expect(has(site.ops, "eq", "academy_id", ACADEMY)).toBe(true);
    expect(has(classes.ops, "eq", "academy_id", ACADEMY)).toBe(true);
    expect(has(classes.ops, "eq", "show_on_site", true)).toBe(true);
    expect(has(classes.ops, "is", "archived_at", null)).toBe(true);
  });

  it("sem conteúdo ainda: site nulo", async () => {
    expect((await getSiteSettings(ACADEMY)).site).toBeNull();
  });
});

describe("getPlatformAcademySite", () => {
  it("slug inválido não consulta; academia que a conta não vê dá null", async () => {
    expect(await getPlatformAcademySite("../x")).toBeNull();
    expect(state.calls).toHaveLength(0);
    expect(await getPlatformAcademySite("academia-x")).toBeNull();
  });

  it("acha a academia pelo slug e lê o site dela", async () => {
    state.results.set("academies", {
      data: { id: ACADEMY, name: "Academia A", slug: "academia-a" },
      error: null,
    });
    state.results.set("academy_sites", { data: siteRow, error: null });
    const result = await getPlatformAcademySite("Academia-A");
    expect(result?.academy.id).toBe(ACADEMY);
    expect(has(state.calls[0]!.ops, "eq", "slug", "academia-a")).toBe(true);
    expect(result?.site?.whatsapp).toBe("5521999990000");
  });
});
