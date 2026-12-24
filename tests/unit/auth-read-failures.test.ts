import { beforeEach, describe, expect, it, vi } from "vitest";

// read-error-becomes-not-found: falha ao ler não é ausência. Sessão, academia, plataforma e portal
// lançam quando o serviço não responde (a página cai na tela de erro, com "Tentar de novo", e o
// formulário volta com o que foi digitado); só a ausência de verdade vira login ou 404. Com o
// @supabase/ssr de verdade: só a rede (fetch) e o cookies() do Next são simulados.

vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
});

const jar = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  headers: {} as Record<string, string>,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar.cookies].map(([name, value]) => ({ name, value })),
    set: () => {},
  }),
  headers: async () => new Headers(jar.headers),
}));

import AcademiesPage from "@/app/app/page";
import { getPortalAccount, requirePortal } from "@/lib/auth/portal";
import {
  checkPlatformAdmin,
  getCurrentUser,
  isPlatformAdmin,
  requireUser,
} from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";

const USER_ID = "11111111-2222-4333-8444-555555555555";
const b64url = (value: unknown) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/** Sessão com token HS256: o auth-js confere no servidor (GET /user), sem precisar de chave. */
function signedIn() {
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: USER_ID, email: "mestre@beltflow.test", exp: now + 3600 };
  const session = {
    access_token: `${b64url({ alg: "HS256" })}.${b64url(payload)}.${b64url("assinatura")}`,
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: USER_ID },
  };
  jar.cookies.set("sb-127-auth-token", `base64-${b64url(session)}`);
}

type Answer = { status: number; body?: unknown } | "down";
const OK = {
  user: { status: 200, body: { id: USER_ID } } as Answer,
  profiles: { status: 200, body: [{ full_name: "Mestre Teste" }] } as Answer,
  academy_memberships: { status: 200, body: [] } as Answer,
  is_platform_admin: { status: 200, body: false } as Answer,
  portal_contexts: { status: 200, body: [] } as Answer,
};
/** A rede: cada serviço responde o que `OK` diz, menos os de `broken`. */
function stubNetwork(broken: Partial<typeof OK> = {}) {
  const answers = { ...OK, ...broken };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const service = new URL(String(input)).pathname.split("/").at(-1) as keyof typeof OK;
      const answer = answers[service];
      if (answer === "down") throw new TypeError("fetch failed");
      return Response.json(answer.body ?? { message: "falha" }, { status: answer.status });
    }),
  );
}
// 500 não faz o cliente do banco tentar de novo (503 e queda de rede fazem, com espera).
const BROKEN = { status: 500 };

const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
const toLogin = { digest: expect.stringContaining("/login") };

beforeEach(() => {
  jar.cookies.clear();
  jar.headers = {};
  signedIn();
  stubNetwork();
});

describe("a sessão", () => {
  it("sem sessão: null, e a página protegida vai ao login", async () => {
    jar.cookies.clear();
    expect(await getCurrentUser()).toBeNull();
    await expect(requireUser("/app")).rejects.toMatchObject(toLogin);
  });

  // Antes: o cadastro enviado sem sessão virava o login comum, e a pessoa podia achar que salvou.
  it.each([
    ["/app/academia-a/students/new", "/app/academia-a/students/new"],
    // Fora do destino pedido, ou com cara de outro site, vale o destino pedido.
    ["/app/academia-a2/students", "/app/academia-a"],
    ["//evil.example/app/academia-a/x", "/app/academia-a"],
    ["https://evil.example/app/academia-a/x", "/app/academia-a"],
    ["/app/academia-a/../../platform", "/app/academia-a"],
    ["", "/app/academia-a"],
  ])("envio sem sessão a partir de %j: o login avisa e volta para %s", async (page, next) => {
    jar.cookies.clear();
    jar.headers = { "next-action": "abc", "x-beltflow-pathname": page };
    await expect(requireAcademy("academia-a")).rejects.toMatchObject({
      digest: expect.stringContaining(`;/login?next=${encodeURIComponent(next)}&error=session;`),
    });
  });

  it("abrir a página sem sessão não é envio: o login de sempre", async () => {
    jar.cookies.clear();
    jar.headers = { "x-beltflow-pathname": "/app/academia-a/students/new" };
    await expect(requireAcademy("academia-a")).rejects.toMatchObject({
      digest: expect.stringContaining(`;/login?next=${encodeURIComponent("/app/academia-a")};`),
    });
  });

  it("sessão recusada pelo serviço (encerrada em outro aparelho): também é não ter sessão", async () => {
    stubNetwork({ user: { status: 403, body: { error_code: "session_not_found", msg: "x" } } });
    expect(await getCurrentUser()).toBeNull();
  });

  it.each([[{ status: 503 }], [{ status: 402 }], [{ status: 540 }], ["down"]] as const)(
    "serviço de login fora do ar (%j): lança, e ninguém lê que a sessão acabou",
    async (user) => {
      stubNetwork({ user });
      await expect(getCurrentUser()).rejects.toThrow("Falha ao conferir a sessão.");
      await expect(requireUser("/app")).rejects.toThrow("Falha ao conferir a sessão.");
      await expect(getPortalAccount()).rejects.toThrow("Falha ao conferir a sessão.");
    },
  );
});

describe("a academia", () => {
  it("sem vínculo: 404", async () => {
    await expect(requireAcademy("academia-a")).rejects.toMatchObject(NOT_FOUND);
  });

  it("falha do banco: lança, e quem é da academia não lê que ela não existe", async () => {
    stubNetwork({ academy_memberships: BROKEN });
    await expect(requireAcademy("academia-a")).rejects.toThrow("Falha ao carregar a academia.");
  });
});

describe("o portal", () => {
  it("sem ninguém para ver: 404; falha do banco: lança", async () => {
    await expect(requirePortal("academia-a")).rejects.toMatchObject(NOT_FOUND);
    stubNetwork({ portal_contexts: BROKEN });
    await expect(requirePortal("academia-a")).rejects.toThrow("Falha ao carregar o portal.");
  });
});

describe("a equipe BeltFlow", () => {
  it("o menu trata a falha como não; quem precisa da resposta certa recebe o erro", async () => {
    for (const body of [true, false]) {
      stubNetwork({ is_platform_admin: { status: 200, body } });
      expect(await isPlatformAdmin()).toBe(body);
      expect(await checkPlatformAdmin()).toBe(body);
    }
    stubNetwork({ is_platform_admin: BROKEN });
    expect(await isPlatformAdmin()).toBe(false);
    await expect(checkPlatformAdmin()).rejects.toThrow("Falha ao conferir o acesso à plataforma.");
  });

  it("Minhas academias não diz a quem é da equipe que ele não faz parte de nenhuma", async () => {
    stubNetwork({ is_platform_admin: BROKEN });
    await expect(AcademiesPage()).rejects.toThrow("Falha ao conferir o acesso à plataforma.");
  });
});
