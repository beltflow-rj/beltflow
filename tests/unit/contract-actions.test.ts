import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyRole } from "@/lib/permissions/roles";

// Sprint 21b — publicar (equipe BeltFlow), aceitar (dono), a cópia e a situação que não pode trancar ninguém.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    admin: true,
    role: "owner" as string,
    rpcs: [] as [string, unknown][],
    result: { data: null, error: null } as { data: unknown; error: { message: string } | null },
    revalidated: [] as unknown[],
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => void state.revalidated.push(args),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u" }),
  checkPlatformAdmin: async () => state.admin,
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "academia", slug: "time-a", name: "Time A" },
    membership: { role: state.role },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      state.rpcs.push([name, args]);
      return state.result;
    },
  }),
}));

const { acceptContractAction, publishContractAction } = await import("@/features/contract/actions");
const { contractStatus } = await import("@/lib/data/contract");
const { GET } =
  await import("@/app/app/[academySlug]/settings/subscription/contract/[version]/route");

const IDLE = { status: "idle" } as const;
const SHA = "a".repeat(64);
const BODY = "Texto fictício do contrato. ".repeat(10).trim();
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const PUBLISH = { version: "1", title: "Contrato", body: BODY, changeSummary: "", confirm: "on" };
const TERMS_SHA = "b".repeat(64);
const ACCEPT = { version: "1", sha256: SHA, termsSha256: TERMS_SHA, agree: "on" };
const accept = (fields: Record<string, string>, next: "home" | "subscription" = "home") =>
  acceptContractAction("time-a", next, IDLE, form(fields));

beforeEach(() => {
  Object.assign(state, {
    admin: true,
    role: "owner",
    rpcs: [],
    result: { data: null, error: null },
    revalidated: [],
  });
});

describe("publicar", () => {
  it("quem não é da equipe BeltFlow não chega ao banco", async () => {
    state.admin = false;
    expect((await publishContractAction(IDLE, form(PUBLISH))).status).toBe("error");
    expect(state.rpcs).toEqual([]);
  });

  it("sem marcar que conferiu, ou com o texto pela metade, não publica", async () => {
    expect(await publishContractAction(IDLE, form({ ...PUBLISH, confirm: "" }))).toMatchObject({
      status: "error",
      message: "Marque que você conferiu o texto.",
    });
    expect((await publishContractAction(IDLE, form({ ...PUBLISH, body: "curto" }))).message).toBe(
      "Cole o texto inteiro do contrato.",
    );
    expect(state.rpcs).toEqual([]);
  });

  it("manda o número que a tela mostrou, o texto da prévia e volta com o aviso", async () => {
    await expect(
      publishContractAction(IDLE, form({ ...PUBLISH, body: `${BODY}\r\n\r\nFim.\r\n` })),
    ).rejects.toThrow("redirect /platform/contract?publicado=1");
    expect(state.rpcs).toEqual([
      [
        "publish_platform_contract",
        {
          p_version: 1,
          p_title: "Contrato",
          p_body: `${BODY}\n\nFim.`,
          p_change_summary: null,
        },
      ],
    ]);
  });

  it("rascunho não chega ao banco; formatação, só com a confirmação", async () => {
    const send = (fields: Record<string, string>) =>
      publishContractAction(IDLE, form({ ...PUBLISH, ...fields }));
    expect((await send({ body: `${BODY} [prazo]`, confirmMarks: "on" })).message).toMatch(
      /rascunho/,
    );
    expect((await send({ body: `${BODY} (planejado)` })).message).toMatch(/rascunho/);
    expect((await send({ body: `${BODY} **negrito**` })).message).toMatch(/de propósito/);
    expect((await send({ body: `${BODY}\u200B` })).message).toMatch(/invisível/);
    expect(state.rpcs).toEqual([]);
    await expect(send({ body: `${BODY} **negrito**`, confirmMarks: "on" })).rejects.toThrow(
      "redirect",
    );
  });

  it("a recusa do banco chega em português", async () => {
    state.result = { data: null, error: { message: "contract_version_taken" } };
    expect((await publishContractAction(IDLE, form(PUBLISH))).message).toMatch(/Outra pessoa/);
  });
});

describe("aceitar", () => {
  it.each(["admin", "instructor", "financial"] satisfies AcademyRole[])(
    "%s não aceita",
    async (role) => {
      state.role = role;
      expect((await accept(ACCEPT)).status).toBe("error");
      expect(state.rpcs).toEqual([]);
    },
  );

  it("sem marcar a caixa, não aceita, e o erro é dela", async () => {
    expect((await accept({ ...ACCEPT, agree: "" })).fieldErrors?.agree).toHaveLength(1);
    expect(state.rpcs).toEqual([]);
  });

  it.each(["contract_changed", "contract_terms_changed"])(
    "%s: a página é refeita com o novo, e a mensagem diz",
    async (message) => {
      state.result = { data: null, error: { message } };
      expect((await accept(ACCEPT)).message).toMatch(/já est(á|ão) na tela/);
      expect(state.revalidated).toEqual([["/app/time-a", "layout"]]);
    },
  );

  it("sem o código das condições, não chega ao banco", async () => {
    expect((await accept({ ...ACCEPT, termsSha256: "" })).status).toBe("error");
    expect(state.rpcs).toEqual([]);
  });

  it("sem o código do texto, mostra o de agora", async () => {
    expect((await accept({ ...ACCEPT, sha256: "x" })).message).toMatch(/já está na tela/);
    expect(state.rpcs).toEqual([]);
  });

  it("a academia vem do endereço, nunca do formulário; o layout é refeito", async () => {
    await expect(accept({ ...ACCEPT, academy_id: "outra" })).rejects.toThrow(
      "redirect /app/time-a?contrato=aceito",
    );
    expect(state.rpcs).toEqual([
      [
        "accept_platform_contract",
        { p_academy_id: "academia", p_version: 1, p_sha256: SHA, p_terms_sha256: TERMS_SHA },
      ],
    ]);
    expect(state.revalidated).toEqual([["/app/time-a", "layout"]]);
  });

  it("a versão nova volta para a Assinatura", async () => {
    await expect(accept(ACCEPT, "subscription")).rejects.toThrow(
      "redirect /app/time-a/settings/subscription?contrato=aceito",
    );
  });
});

describe("a situação", () => {
  const NONE = { state: "none", version: null, changes: [] };
  it("falha no banco, ou resposta estranha, não tranca ninguém", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.result = { data: null, error: { message: "canceling statement due to timeout" } };
    expect(await contractStatus("academia")).toEqual(NONE);
    state.result = { data: [{ state: "qualquer" }], error: null };
    expect(await contractStatus("academia")).toEqual(NONE);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("nunca aceitou", async () => {
    state.result = {
      data: [{ state: "required", version: 1, accepted_version: null, changes: [] }],
      error: null,
    };
    expect(await contractStatus("academia")).toEqual({
      state: "required",
      version: 1,
      changes: [],
    });
  });
});

describe("baixar a cópia", () => {
  const get = (version: string) =>
    GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ academySlug: "time-a", version }),
    });
  const row = {
    version: 1,
    title: "Contrato",
    body: BODY,
    change_summary: null,
    sha256: SHA,
    published_at: "2027-02-10T12:00:00Z",
    accepted_at: "2027-02-11T12:00:00Z",
    accepted_name: "Dona",
    accepted_email: "dona@beltflow.test",
    terms: {
      plan_code: "start",
      plan_name: "Belt Start",
      plan_version: 1,
      student_limit: 50,
      price_cents: 7990,
      discount_cents: null,
      discount_percent: null,
      discount_until: null,
      trial_ends_on: null,
      due_day: 10,
      first_due_on: null,
    },
    terms_sha256: TERMS_SHA,
  };

  it("um arquivo de texto, sem guardar em cache", async () => {
    state.result = { data: [row], error: null };
    const response = await get("1");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="contrato-beltflow-time-a-versao-1.txt"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    expect(text).toContain(BODY);
    expect(text).toContain("- Plano: Belt Start, versão 1");
  });

  it("quem não é dono, versão inválida ou que não é dela: 404", async () => {
    state.result = { data: [], error: null };
    expect((await get("2")).status).toBe(404);
    state.rpcs = [];
    expect((await get("1;drop")).status).toBe(404);
    expect((await get("0")).status).toBe(404);
    state.role = "admin";
    expect((await get("1")).status).toBe(404);
    expect(state.rpcs).toEqual([]);
  });
});
