import {
  AuthRetryableFetchError,
  AuthSessionMissingError,
  AuthWeakPasswordError,
} from "@supabase/supabase-js";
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
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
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
import { afterUpdatePassword, updatePasswordPath } from "@/lib/auth/update-password-path";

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

  it("com um destino (o convite), entrar de novo volta à senha nova com ele", async () => {
    mocks.updateUser = vi.fn(async () => ({ data: {}, error: new AuthSessionMissingError() }));
    for (const claims of [mocks.claims, null]) {
      mocks.claims = claims;
      const data = form();
      data.set("next", "/invite/abc");
      await expect(updatePasswordAction({ status: "idle" }, data)).rejects.toThrow("NEXT_REDIRECT");
      expect(mocks.redirect).toHaveBeenLastCalledWith(
        "/login?next=%2Fupdate-password%3Fnext%3D%252Finvite%252Fabc",
      );
    }
    expect(mocks.redirect).toHaveBeenCalledTimes(2);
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

  it.each([
    [["pwned"], "Esta senha já apareceu em vazamentos de outros sites. Escolha outra."],
    [["length"], "Senha fraca. Use pelo menos 10 caracteres com letras e números."],
  ] as const)("senha recusada pelo Supabase (%s): diz o motivo", async (reasons, message) => {
    mocks.updateUser = vi.fn(async () => ({
      data: {},
      error: new AuthWeakPasswordError("x", 422, [...reasons]),
    }));
    await expect(updatePasswordAction({ status: "idle" }, form())).resolves.toEqual({
      status: "error",
      message,
    });
  });
});

describe("o caminho da senha nova (convite-perdido-em-esqueci-minha-senha)", () => {
  it.each([
    [null, "/app", "/update-password"],
    ["/invite/abc", "/invite/abc", "/update-password?next=%2Finvite%2Fabc"],
    [
      "/app/a/students?q=ana&page=2",
      "/app/a/students?q=ana&page=2",
      "/update-password?next=%2Fapp%2Fa%2Fstudents%3Fq%3Dana%26page%3D2",
    ],
    // Já é a tela da senha nova: vale o destino que ela carrega, e nunca uma dentro da outra.
    ["/update-password", "/app", "/update-password"],
    [
      "/update-password?next=%2Fupdate-password%3Fnext%3D%252Finvite%252Fabc",
      "/invite/abc",
      "/update-password?next=%2Finvite%2Fabc",
    ],
    ["/update-password?next=//evil.test", "/app", "/update-password"],
    ["https://evil.test/update-password", "/app", "/update-password"],
  ])("%s: no fim, %s", (next, destination, path) => {
    expect(afterUpdatePassword(next)).toBe(destination);
    expect(updatePasswordPath(next)).toBe(path);
    expect(afterUpdatePassword(path)).toBe(destination);
  });
});

describe("updatePasswordAction com o serviço de login fora do ar (login-outage-says-wrong-password)", () => {
  it("diz que o serviço não respondeu e deixa uma linha no log, sem a mensagem dele", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.updateUser = vi.fn(async () => ({
      data: {},
      error: new AuthRetryableFetchError("detalhe interno", 503),
    }));
    await expect(updatePasswordAction({ status: "idle" }, form())).resolves.toEqual({
      status: "error",
      message:
        "O serviço de login não respondeu, e a senha pode não ter mudado. Espere alguns minutos e tente de novo.",
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "[auth] O serviço de login não atendeu o pedido de trocar a senha (status 503, código nenhum).",
    );
    log.mockRestore();
  });
});
