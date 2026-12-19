import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b (D-S7-8): o cliente da chave de serviço é criado sem sessão e só chama
// submit_public_lead; as respostas do banco viram os motivos que a rota entende, sem a mensagem
// bruta.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    created: [] as { url: string; key: string; options: Record<string, unknown> }[],
    calls: [] as { fn: string; args: unknown }[],
    error: null as { message: string; code?: string } | null,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (url: string, key: string, options: Record<string, unknown>) => {
    state.created.push({ url, key, options });
    return {
      rpc: async (fn: string, args: unknown) => {
        state.calls.push({ fn, args });
        return { data: null, error: state.error };
      },
    };
  },
}));

const { submitPublicLead } = await import("@/lib/public/lead-intake");

const payload = {
  full_name: "Pessoa (fictícia)",
  phone: "11988887777",
  email: null,
  for_minor: false,
  participant_first_name: null,
  participant_age: 30,
  class_id: null,
  preferred_period: null,
  message: null,
  consent_text_version: "2026-12-site-provisorio",
};
const KEY = "chave-de-servico-local-de-teste-0000000000";

beforeEach(() => {
  state.created = [];
  state.calls = [];
  state.error = null;
  vi.stubEnv("SUPABASE_SECRET_KEY", KEY);
});

describe("submitPublicLead", () => {
  it("cliente sem sessão, com a chave de serviço, e só a RPC do formulário", async () => {
    expect(await submitPublicLead("academia-demo", payload, "a".repeat(64))).toEqual({ ok: true });
    expect(state.created).toHaveLength(1);
    expect(state.created[0]!.key).toBe(KEY);
    expect(state.created[0]!.options).toMatchObject({
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    expect(state.calls).toEqual([
      {
        fn: "submit_public_lead",
        args: { p_slug: "academia-demo", p_payload: payload, p_ip_hash: "a".repeat(64) },
      },
    ]);
  });

  it("IPv6: o hash do /48 vai em p_ip_wide_hash", async () => {
    await submitPublicLead("academia-demo", payload, "a".repeat(64), "b".repeat(64));
    expect(state.calls.at(-1)).toEqual({
      fn: "submit_public_lead",
      args: {
        p_slug: "academia-demo",
        p_payload: payload,
        p_ip_hash: "a".repeat(64),
        p_ip_wide_hash: "b".repeat(64),
      },
    });
  });

  it("sem a chave: indisponível, sem criar cliente", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(await submitPublicLead("academia-demo", payload, "h")).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(state.created).toHaveLength(0);
  });

  it.each([
    [{ message: "rate_limited" }, "rate_limited"],
    [{ message: "not_found" }, "not_found"],
    [{ message: "lead_invalid_payload" }, "invalid"],
    [{ message: "new row violates check constraint", code: "23514" }, "invalid"],
    [{ message: "canceling statement due to statement timeout", code: "57014" }, "unavailable"],
    [
      { message: "permission denied for function submit_public_lead", code: "42501" },
      "unavailable",
    ],
  ])("erro %o vira %s", async (error, reason) => {
    state.error = error;
    expect(await submitPublicLead("academia-demo", payload, "h")).toEqual({ ok: false, reason });
  });
});
