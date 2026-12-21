import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 10a (contrato 10a, seção 2): a rota de "Baixar os dados".
// - só POST do próprio site; GET só leva à página;
// - só o dono (o banco confere de novo); a academia vem do slug da URL;
// - devolve o ZIP com Content-Disposition e no-store;
// - erro vira redirecionamento para a página com ?erro=<chave da lista>, nunca o erro bruto.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  rpcCalls: [] as [string, unknown][],
  rpcResult: {
    data: null as unknown,
    error: null as { message: string; code?: string } | null,
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: mocks.role, permissions: [] },
      user: { id: "u", email: "", fullName: "" },
    };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpcCalls.push([name, args]);
      return mocks.rpcResult;
    },
  }),
}));

const route = await import("@/app/app/[academySlug]/settings/export/download/route");

const params = { params: Promise.resolve({ academySlug: ACADEMY.slug }) };
const URL_ = "http://localhost:3000/app/academia/settings/export/download";

function post(headers: Record<string, string> = { origin: "http://localhost:3000" }) {
  return new NextRequest(URL_, {
    method: "POST",
    headers: { host: "localhost:3000", ...headers },
    body: "academy_id=22222222-0000-4000-8000-000000000002",
  });
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.rpcCalls = [];
  mocks.rpcResult = {
    data: { students: [{ id: "s1", full_name: "Aluno Sintético", photo_path: "x.jpg" }] },
    error: null,
  };
});

describe("POST /app/<slug>/settings/export/download", () => {
  it("dono, do próprio site: o ZIP, com a academia da URL, Content-Disposition e no-store", async () => {
    const response = await route.POST(post(), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="beltflow-academia-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    expect(mocks.rpcCalls).toEqual([["export_academy_data", { p_academy_id: ACADEMY.id }]]);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new DataView(bytes.buffer).getUint32(0, true)).toBe(0x04034b50);
    expect(new TextDecoder().decode(bytes)).not.toContain("x.jpg");
  });

  it("de outro site: volta para a página sem ir ao banco", async () => {
    const response = await route.POST(post({ origin: "https://outro.example" }), params);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/app/academia/settings/export?erro=forbidden",
    );
    expect(mocks.rpcCalls).toEqual([]);
  });

  it.each(["admin", "instructor", "financial"])("%s não exporta", async (role) => {
    mocks.role = role;
    const response = await route.POST(post(), params);
    expect(response.headers.get("location")).toMatch(/\?erro=forbidden$/);
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("limite de 3 por hora: ?erro=rate_limited", async () => {
    mocks.rpcResult = { data: null, error: { message: "rate_limited" } };
    const response = await route.POST(post(), params);
    expect(response.headers.get("location")).toMatch(/\?erro=rate_limited$/);
  });

  it("erro bruto do banco ou formato inesperado: ?erro=export_failed, sem detalhe", async () => {
    mocks.rpcResult = { data: null, error: { message: 'permission denied for table "x"' } };
    const raw = await route.POST(post(), params);
    expect(raw.headers.get("location")).toMatch(/\?erro=export_failed$/);
    mocks.rpcResult = { data: "texto", error: null };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const odd = await route.POST(post(), params);
    expect(odd.headers.get("location")).toMatch(/\?erro=export_failed$/);
    spy.mockRestore();
  });

  it("tempo esgotado da consulta (57014): ?erro=export_too_large (BD-B2)", async () => {
    mocks.rpcResult = {
      data: null,
      error: { message: "canceling statement due to statement timeout", code: "57014" },
    };
    const response = await route.POST(post(), params);
    expect(response.headers.get("location")).toMatch(/\?erro=export_too_large$/);
  });

  it("baixando por fetch (UX-M4): o erro volta em JSON, com a mensagem em português", async () => {
    mocks.rpcResult = { data: null, error: { message: "rate_limited" } };
    const response = await route.POST(
      post({ origin: "http://localhost:3000", "x-beltflow-export": "fetch" }),
      params,
    );
    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: string; message: string };
    expect(body.error).toBe("rate_limited");
    expect(body.message).toMatch(/^Você já pediu 3 exportações nesta hora/);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("GET só leva à página de exportação", async () => {
    const response = await route.GET(new NextRequest(URL_), params);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/app/academia/settings/export",
    );
    expect(mocks.rpcCalls).toEqual([]);
  });
});
