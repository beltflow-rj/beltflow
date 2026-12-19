import { AuthSessionMissingError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";

// Troca de senha (updatePasswordAction) com a sessão perdida (security-SEC3-AUTH-05). O proxy deixa
// a Server Action passar sem sessão (SEC2-02), então cada ação de página protegida exige a própria:
// antes, esta era a única sem requireUser, e a tela dizia "Não foi possível atualizar a senha."
// sem levar ao login nem dizer que a sessão tinha caído.

vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
});

const mocks = vi.hoisted(() => ({
  claims: null as { sub: string; email: string } | null,
  updateUser: null as unknown as Mock<
    (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>
  >,
  redirect: null as unknown as Mock<(url: string) => never>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => {
  mocks.redirect = vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), {
      digest: `NEXT_REDIRECT;replace;${url};307;`,
    });
  });
  return { redirect: mocks.redirect };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: mocks.claims ? { claims: mocks.claims } : null,
        error: null,
      }),
      updateUser: (...args: unknown[]) => mocks.updateUser(...args),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: "Ana" } }) }) }),
    }),
  }),
}));

import { updatePasswordAction } from "@/features/auth/actions";

function form(password = "SenhaNova2026x", confirmPassword = password): FormData {
  const data = new FormData();
  data.set("password", password);
  data.set("confirmPassword", confirmPassword);
  return data;
}

const LOGIN = "/login?next=%2Fupdate-password";

beforeEach(() => {
  mocks.claims = { sub: "11111111-2222-4333-8444-555555555555", email: "ana@beltflow.test" };
  mocks.updateUser = vi.fn(async () => ({ data: {}, error: null }));
  mocks.redirect.mockClear();
});

describe("updatePasswordAction com a sessão perdida (security-SEC3-AUTH-05)", () => {
  it("sem sessão: vai para o login (e volta para a nova senha), sem chamar o servidor de autenticação", async () => {
    mocks.claims = null;
    await expect(updatePasswordAction({ status: "idle" }, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith(LOGIN);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("sessão revogada em outro aparelho (o token ainda passa na conferência local): também vai para o login", async () => {
    mocks.updateUser = vi.fn(async () => ({
      data: {},
      error: Object.assign(new Error("Session from session_id claim in JWT does not exist"), {
        code: "session_not_found",
        status: 403,
      }),
    }));
    await expect(updatePasswordAction({ status: "idle" }, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith(LOGIN);
  });

  it("sessão que sumiu entre a conferência e a troca: vai para o login", async () => {
    mocks.updateUser = vi.fn(async () => ({ data: {}, error: new AuthSessionMissingError() }));
    await expect(updatePasswordAction({ status: "idle" }, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith(LOGIN);
  });

  it("com a sessão valendo, troca a senha; outro erro continua com a mensagem da tela", async () => {
    await expect(updatePasswordAction({ status: "idle" }, form())).resolves.toEqual({
      status: "success",
      message: "Senha atualizada com sucesso.",
    });
    mocks.updateUser = vi.fn(async () => ({
      data: {},
      error: Object.assign(new Error("same"), { code: "same_password", status: 422 }),
    }));
    await expect(updatePasswordAction({ status: "idle" }, form())).resolves.toMatchObject({
      status: "error",
      message: "A nova senha precisa ser diferente da atual.",
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
