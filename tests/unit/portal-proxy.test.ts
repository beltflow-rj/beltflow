import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07a, seção 7, regra 1: o proxy barra o anônimo também em /portal (vai ao login com o
// caminho de volta); o aceite do convite do portal fica em /invite/portal/[token], fora do prefixo
// protegido, e o anônimo vê a página. A sessão é simulada no createServerClient.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return { userId: null as string | null };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getClaims: async () => ({
        data: state.userId ? { claims: { sub: state.userId } } : null,
        error: null,
      }),
    },
  }),
}));

const { isProtectedPath, updateSession } = await import("@/lib/supabase/proxy");

const visit = (path: string) => updateSession(new NextRequest(`http://localhost:3000${path}`));

beforeEach(() => {
  state.userId = null;
});

describe("proxy e o portal (Sprint 07a)", () => {
  it.each([
    "/portal",
    "/portal/academia-demo",
    "/portal/academia-demo/mensalidades",
    "/portal/academia-demo/certificados/66666666-0000-4000-8000-000000000001/pdf",
  ])("anônimo em %s vai ao login com o caminho de volta", async (path) => {
    const response = await visit(`${path}?aluno=x`);
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe(`${path}?aluno=x`);
  });

  it("o aceite do convite do portal fica fora do prefixo protegido", async () => {
    const response = await visit("/invite/portal/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ");
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(isProtectedPath("/invite/portal/x")).toBe(false);
  });

  it("só o prefixo inteiro conta: /portalx e /portal-a não são o portal", () => {
    expect(isProtectedPath("/portal")).toBe(true);
    expect(isProtectedPath("/portal/a")).toBe(true);
    expect(isProtectedPath("/portalx")).toBe(false);
    expect(isProtectedPath("/portal-a")).toBe(false);
  });

  it("com sessão, o portal passa (a autorização é do requirePortal e das RPCs)", async () => {
    state.userId = "11111111-2222-4333-8444-555555555555";
    const response = await visit("/portal/academia-demo");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("a equipe continua protegida como antes", async () => {
    expect((await visit("/app/academia-demo")).status).toBe(307);
  });
});
