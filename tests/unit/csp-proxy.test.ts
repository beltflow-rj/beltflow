import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

// Sprint 10a (plano, seção 7; contrato 10a, seção 2): CSP com nonce por requisição no proxy.

vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "u" } }, error: null }) },
  }),
}));

const { buildCsp, createNonce, cspHeaderName, isFileRoute, originOf } =
  await import("@/lib/http/csp");
const { proxy } = await import("@/proxy");

const directives = (csp: string) =>
  Object.fromEntries(
    csp.split(";").map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name as string, values];
    }),
  );

describe("buildCsp", () => {
  it("produção: nonce + strict-dynamic, sem unsafe-eval, imagens do Supabase, sem frame", () => {
    const d = directives(
      buildCsp({ nonce: "abc123==", isDev: false, supabaseUrl: "https://xyz.supabase.co/rest" }),
    );
    expect(d["script-src"]).toEqual(["'self'", "'nonce-abc123=='", "'strict-dynamic'"]);
    expect(d["img-src"]).toEqual(["'self'", "blob:", "data:", "https://xyz.supabase.co"]);
    expect(d["connect-src"]).toEqual(["'self'"]);
    expect(d["manifest-src"]).toEqual(["'self'"]);
    expect(d["worker-src"]).toEqual(["'self'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["upgrade-insecure-requests"]).toEqual([]);
    expect(Object.values(d).flat()).not.toContain("'unsafe-eval'");
    // Nada de script inline sem nonce.
    expect(d["script-src"]).not.toContain("'unsafe-inline'");
  });

  it("desenvolvimento e Supabase local em http: unsafe-eval e ws, sem upgrade-insecure-requests", () => {
    const d = directives(
      buildCsp({ nonce: "n", isDev: true, supabaseUrl: "http://127.0.0.1:54321" }),
    );
    expect(d["script-src"]).toContain("'unsafe-eval'");
    expect(d["connect-src"]).toEqual(["'self'", "ws:", "wss:"]);
    expect(d["img-src"]).toContain("http://127.0.0.1:54321");
    expect(d["upgrade-insecure-requests"]).toBeUndefined();
  });

  it("URL do Supabase estranha não entra na política", () => {
    expect(originOf("javascript:alert(1)")).toBeNull();
    expect(originOf("não é url")).toBeNull();
    expect(buildCsp({ nonce: "n", isDev: false, supabaseUrl: "javascript:x" })).not.toContain(
      "javascript",
    );
  });

  it("o nonce é novo a cada vez e no formato que o Next aceita", () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(new Set(Array.from({ length: 50 }, createNonce)).size).toBe(50);
  });

  it("modo só relatório pela variável CSP_MODE", () => {
    expect(cspHeaderName(undefined)).toBe("Content-Security-Policy");
    expect(cspHeaderName("report-only")).toBe("Content-Security-Policy-Report-Only");
    // SEG-B5: na produção da Vercel o modo de relatório não vale.
    expect(cspHeaderName("report-only", "production")).toBe("Content-Security-Policy");
    expect(cspHeaderName("report-only", "preview")).toBe("Content-Security-Policy-Report-Only");
  });

  it("rotas de arquivo (PDF e ZIP) não recebem a política; páginas, sim", () => {
    expect(isFileRoute("/app/demo/certificates/abc/pdf")).toBe(true);
    expect(isFileRoute("/app/demo/certificates/print")).toBe(true);
    expect(isFileRoute("/app/demo/settings/certificate/preview")).toBe(true);
    expect(isFileRoute("/app/demo/settings/export/download")).toBe(true);
    expect(isFileRoute("/portal/demo/certificados/abc/pdf")).toBe(true);
    expect(isFileRoute("/app/demo/settings/export")).toBe(false);
    expect(isFileRoute("/a/demo")).toBe(false);
  });
});

describe("proxy", () => {
  async function visit(path: string, headers: Record<string, string> = {}) {
    const request = new NextRequest(`http://localhost:3000${path}`, { headers });
    const response = await proxy(request);
    return { request, response };
  }

  it.each(["/app/demo", "/a/demo", "/portal/demo", "/login"])(
    "%s: política na resposta e na requisição, com o mesmo nonce",
    async (path) => {
      const { request, response } = await visit(path);
      const sent = response.headers.get("content-security-policy");
      expect(sent).toBeTruthy();
      expect(request.headers.get("content-security-policy")).toBe(sent);
      const nonce = request.headers.get("x-nonce");
      expect(sent).toContain(`'nonce-${nonce}'`);
    },
  );

  it("o cliente não escolhe o nonce nem a política", async () => {
    const { request } = await visit("/app/demo", {
      "x-nonce": "fixo",
      "content-security-policy": "script-src *",
      "content-security-policy-report-only": "script-src *",
      "x-beltflow-pathname": "/forjado",
    });
    expect(request.headers.get("x-nonce")).not.toBe("fixo");
    expect(request.headers.get("content-security-policy")).not.toContain("*");
    expect(request.headers.get("content-security-policy-report-only")).toBeNull();
    expect(request.headers.get("x-beltflow-pathname")).toBe("/app/demo");
  });

  it("cada requisição tem um nonce diferente", async () => {
    const a = (await visit("/app/demo")).request.headers.get("x-nonce");
    const b = (await visit("/app/demo")).request.headers.get("x-nonce");
    expect(a).not.toBe(b);
  });

  it("a rota do PDF não recebe a política na resposta", async () => {
    const { response } = await visit("/app/demo/certificates/abc/pdf");
    expect(response.headers.get("content-security-policy")).toBeNull();
  });
});

describe("next.config mantém os outros cabeçalhos de segurança", () => {
  it("X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy e HSTS", async () => {
    const config = (await import("../../next.config")).default;
    const rules = (await config.headers?.()) ?? [];
    const all = rules.find((rule) => rule.source === "/:path*")?.headers ?? [];
    expect(all.map((h) => h.key)).toEqual([
      "X-Frame-Options",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "Strict-Transport-Security",
    ]);
  });
});
