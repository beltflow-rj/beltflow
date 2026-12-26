import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Entrar, criar conta e pedir a senha nova com o serviço de login fora do ar ou no limite, com o
// @supabase/ssr e o auth-js de verdade: só a rede (fetch) e o cookies() do Next são simulados.
// - login-outage-says-wrong-password: serviço fora não é senha errada.
// - password-reset-success-without-sending e auth-email-cap: o que o serviço recusou por motivo que
//   não é da pessoa fica no log, sem dado dela.
// - signup-promises-email-for-existing-account e segundo-toque-em-criar-conta-revela-quem-tem-conta: a
//   mesma resposta para e-mail novo e já cadastrado.

vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
});

vi.mock("server-only", () => ({}));
// O tempo igual para todo mundo tem o teste dele: auth-even-time.test.ts.
vi.mock("@/lib/auth/even-time", () => ({ evenTime: (run: () => unknown) => run() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

import { requestPasswordResetAction, signInAction, signUpAction } from "@/features/auth/actions";
import type { ActionState } from "@/lib/forms";

const EMAIL = "mestre@beltflow.test";
const PASSWORD = "Jiujitsu2026";

/** O que o serviço responde; "down": sem rede; "page": uma página de erro que não é dele. */
type Answer = { status: number; body?: unknown } | "down" | "page";
function stubAuth(answer: Answer) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (answer === "down") throw new TypeError("fetch failed");
      if (answer === "page") return new Response("<h1>Attention</h1>", { status: 403 });
      return Response.json(answer.body ?? { msg: "falha" }, { status: answer.status });
    }),
  );
}
const refusal = (status: number, error_code: string): Answer => ({
  status,
  body: { code: status, error_code, msg: `recusado para ${EMAIL}` },
});

type Action = (prev: ActionState, data: FormData) => Promise<ActionState>;
function send(action: Action): Promise<ActionState> {
  const data = new FormData();
  data.set("fullName", "Mestre Teste");
  data.set("email", EMAIL);
  data.set("password", PASSWORD);
  data.set("confirmPassword", PASSWORD);
  return action({ status: "idle" }, data);
}

/** O que foi para o log do servidor, numa linha só. */
const logged = () => vi.mocked(console.error).mock.calls.map(String).join("\n");
function expectOneLine(status: number | "nenhum") {
  expect(console.error).toHaveBeenCalledOnce();
  expect(logged()).toMatch(/^\[auth\] O serviço de login não atendeu o pedido de /);
  expect(logged()).toContain(`status ${status}`);
  expect(logged()).not.toContain(EMAIL);
  expect(logged()).not.toContain(PASSWORD);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("entrar", () => {
  it.each([
    [503, { status: 503 }],
    [500, { status: 500 }],
    [402, { status: 402 }], // projeto do Supabase bloqueado por cota ou conta em atraso
    [540, { status: 540 }], // projeto pausado
    [544, { status: 544 }], // demora no gateway
    [0, "down"],
    ["nenhum", "page"],
  ] as const)("serviço fora (%s): não diz que a senha está errada", async (status, answer) => {
    stubAuth(answer);
    const state = await send(signInAction);
    expect(state).toEqual({
      status: "error",
      message:
        "O serviço de login não respondeu. A sua senha pode estar certa: espere alguns minutos e tente de novo.",
      values: { email: EMAIL },
    });
    expectOneLine(status);
  });

  it("senha errada continua sendo senha errada, e não vai para o log", async () => {
    stubAuth(refusal(400, "invalid_credentials"));
    expect(await send(signInAction)).toMatchObject({ message: "E-mail ou senha inválidos." });
    expect(console.error).not.toHaveBeenCalled();
  });

  it("e-mail sem confirmar: diz como receber outro link, sem mandar criar a conta de novo", async () => {
    stubAuth(refusal(400, "email_not_confirmed"));
    const { message } = await send(signInAction);
    expect(message).toContain("use Esqueci minha senha para receber outro e criar uma senha nova");
    // O Supabase ignoraria a senha digitada no segundo cadastro.
    expect(message).not.toContain("Criar conta");
    expect(console.error).not.toHaveBeenCalled();
  });

  it("limite do projeto (429): pede para esperar e deixa o motivo no log", async () => {
    stubAuth(refusal(429, "over_request_rate_limit"));
    expect((await send(signInAction)).message).toContain("Muitas tentativas.");
    expectOneLine(429);
    expect(logged()).toContain("over_request_rate_limit");
  });
});

describe("criar conta", () => {
  /** O que o Supabase devolve no cadastro: uma conta à espera da confirmação, sem sessão. */
  const pending: Answer = { status: 200, body: { id: "1", email: EMAIL, identities: [{}] } };

  it("a resposta é a mesma para e-mail novo e já cadastrado", async () => {
    const answers: Answer[] = [
      pending,
      // Já cadastrado: conta de mentira, sem identidade, e nenhum e-mail sai.
      { status: 200, body: { id: "2", email: EMAIL, identities: [] } },
      // Já cadastrado, com a confirmação por telefone desligada no projeto (o Supabase local).
      refusal(422, "user_already_exists"),
    ];
    const states: ActionState[] = [];
    for (const answer of answers) {
      stubAuth(answer);
      states.push(await send(signUpAction));
    }
    expect(states[0]).toEqual({
      status: "success",
      message: `Se ${EMAIL} ainda não tem conta, o link de confirmação deve chegar nesse endereço em alguns minutos. Toque nele para entrar: ele vale 1 hora.`,
    });
    expect(states[1]).toEqual(states[0]);
    expect(states[2]).toEqual(states[0]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("limite de e-mails (o segundo toque no mesmo minuto): só vem para quem não tem conta, então a resposta é a mesma, e o motivo fica no log", async () => {
    stubAuth(pending);
    const first = await send(signUpAction);
    stubAuth(refusal(429, "over_email_send_rate_limit"));
    expect(await send(signUpAction)).toEqual(first);
    expectOneLine(429);
    expect(logged()).toContain("over_email_send_rate_limit");
  });

  it.each([
    [503, { status: 503 }, "O serviço de login não respondeu."],
    // O e-mail de confirmação não saiu (SMTP recusado): a conta não foi criada.
    [500, { status: 500 }, "O serviço de login não respondeu."],
    [0, "down", "O serviço de login não respondeu."],
    // Limite de pedidos: vem antes de o Supabase procurar a conta, igual para todo mundo.
    [429, refusal(429, "over_request_rate_limit"), "Muitas tentativas."],
    [422, refusal(422, "validation_failed"), "Não foi possível criar a conta."],
    // Cadastros desligados no Supabase (ambiente de teste): não manda conferir um e-mail certo.
    [
      422,
      refusal(422, "signup_disabled"),
      "O cadastro de contas novas está fechado. Se você já recebeu uma conta, use Entrar.",
    ],
  ] as const)(
    "recusado por motivo que não é da pessoa (%s): erro, com o que foi digitado, e o log",
    async (status, answer, message) => {
      stubAuth(answer);
      const state = await send(signUpAction);
      expect(state).toMatchObject({
        status: "error",
        values: { fullName: "Mestre Teste", email: EMAIL },
      });
      expect(state.message).toContain(message);
      expectOneLine(status);
    },
  );

  it("senha fraca é da pessoa: não vai para o log", async () => {
    stubAuth({
      status: 422,
      body: { error_code: "weak_password", msg: "x", weak_password: { reasons: ["length"] } },
    });
    expect((await send(signUpAction)).message).toContain("Senha fraca.");
    expect(console.error).not.toHaveBeenCalled();
  });

  it("senha que já vazou em outro site: diz isso, e não que ela é fraca", async () => {
    // Só com a proteção do Supabase ligada (plano Pro): a senha cumpre as regras do app.
    const leaked: Answer = {
      status: 422,
      body: { error_code: "weak_password", msg: "x", weak_password: { reasons: ["pwned"] } },
    };
    stubAuth(leaked);
    expect(await send(signUpAction)).toMatchObject({
      status: "error",
      message: "Esta senha já apareceu em vazamentos de outros sites. Escolha outra.",
      values: { email: EMAIL },
    });
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("pedir a senha nova", () => {
  it("o que só acontece com conta que existe não aparece na tela, só no log", async () => {
    stubAuth({ status: 200, body: {} });
    const sent = await send(requestPasswordResetAction);
    expect(sent.status).toBe("success");
    expect(sent.message).toContain("Se não chegar, veja o spam e tente de novo mais tarde.");
    expect(console.error).not.toHaveBeenCalled();

    for (const [status, answer] of [
      [429, refusal(429, "over_email_send_rate_limit")],
      [500, { status: 500 }],
      [504, { status: 504 }],
      [544, { status: 544 }],
    ] as const) {
      vi.mocked(console.error).mockClear();
      stubAuth(answer);
      expect(await send(requestPasswordResetAction), String(status)).toEqual(sent);
      expectOneLine(status);
    }
  });

  it.each([
    [503, { status: 503 }],
    [502, { status: 502 }],
    [402, { status: 402 }],
    [540, { status: 540 }],
    [0, "down"],
  ] as const)(
    "o pedido nem foi atendido (%s): a tela diz, com o e-mail digitado",
    async (status, answer) => {
      stubAuth(answer);
      expect(await send(requestPasswordResetAction)).toEqual({
        status: "error",
        message: "Não foi possível pedir o link agora. Espere alguns minutos e tente de novo.",
        values: { email: EMAIL },
      });
      expectOneLine(status);
    },
  );
});
