import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "Criar conta" e "Esqueci minha senha" dizem a mesma frase a quem tem conta e a quem não tem, mas o e-mail só sai num
// dos casos, e a resposta dele demorava mais: medir o tempo dizia quem tem conta.

vi.hoisted(() =>
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  }),
);
const service = vi.hoisted(() => ({ ms: 0, error: null as object | null }));
const answer = vi.hoisted(() => () => async () => {
  await new Promise((resolve) => setTimeout(resolve, service.ms));
  return { data: {}, error: service.error };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signUp: answer(), resetPasswordForEmail: answer() } }),
}));

import { requestPasswordResetAction, signUpAction } from "@/features/auth/actions";
import { evenTime, EVEN_TIME_MS, EVEN_TIME_SPREAD_MS } from "@/lib/auth/even-time";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Quanto demora, no relógio de mentira. */
async function took(run: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  let end = Number.NaN;
  const done = run().then(() => (end = performance.now()));
  await vi.runAllTimersAsync();
  await done;
  return end - start;
}
const data = new FormData();
for (const [name, value] of Object.entries({
  fullName: "Pessoa Fictícia",
  email: "mae@beltflow.test",
  password: "SenhaDaMae2026",
  confirmPassword: "SenhaDaMae2026",
}))
  data.set(name, value);

describe("o tempo da resposta não diz quem tem conta", () => {
  it.each([
    ["Criar conta", signUpAction],
    ["Esqueci minha senha", requestPasswordResetAction],
  ])("%s: igual com e sem o e-mail saindo, e também na recusa", async (_, action) => {
    const times: number[] = [];
    for (const [ms, error] of [
      [90, null],
      [25, { code: "user_already_exists", status: 422 }],
      [6, { code: "over_email_send_rate_limit", status: 429 }],
      [900, null],
    ] as const) {
      Object.assign(service, { ms, error });
      times.push(await took(() => action({ status: "idle" }, data)));
    }
    for (const time of times) expect(time).toBeCloseTo(EVEN_TIME_MS + EVEN_TIME_SPREAD_MS / 2, 0);
  });

  it("o correio demorou mais que o mínimo: sai no múltiplo seguinte, e a falha também espera", async () => {
    const slow = () => new Promise((resolve) => setTimeout(resolve, EVEN_TIME_MS + 300));
    expect(await took(() => evenTime(slow))).toBeCloseTo(
      2 * EVEN_TIME_MS + EVEN_TIME_SPREAD_MS / 2,
      0,
    );
    const failing = () => evenTime(() => Promise.reject(new Error("fora"))).catch(() => {});
    expect(await took(failing)).toBeGreaterThanOrEqual(EVEN_TIME_MS);
  });

  it("um pedido não espera o outro", async () => {
    service.ms = 50;
    const both = () => Promise.all([1, 2, 3].map(() => signUpAction({ status: "idle" }, data)));
    expect(await took(both)).toBeLessThan(EVEN_TIME_MS + EVEN_TIME_SPREAD_MS);
  });
});
