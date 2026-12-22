import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 10a: o DAL dos primeiros passos e das mensagens. Todo retorno do banco passa por Zod;
// formato inesperado vira erro genérico (ou o cartão some), nunca dado torto na tela.

const mocks = vi.hoisted(() => ({
  calls: [] as [string, unknown][],
  result: { data: null as unknown, error: null as { message: string } | null },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.calls.push([name, args]);
      return mocks.result;
    },
  }),
}));

const onboarding = await import("@/lib/data/onboarding");
const support = await import("@/lib/data/support");
const { filterSupportMessages, sanitizePagePath } = await import("@/features/support/schemas");

const ACADEMY = "11111111-0000-4000-8000-000000000001";

beforeEach(() => {
  mocks.calls = [];
  mocks.result = { data: [], error: null };
});

describe("academyOnboarding", () => {
  it("os seis passos na ordem do contrato, a contagem e a dispensa", async () => {
    mocks.result = {
      data: [
        { step: "first_attendance", done: false, dismissed: false },
        { step: "academy_profile", done: true, dismissed: false },
        { step: "class_schedule", done: true, dismissed: false },
        { step: "first_student", done: true, dismissed: false },
        { step: "team_member", done: false, dismissed: false },
        { step: "graduation_rules", done: false, dismissed: false },
        { step: "passo_novo", done: false, dismissed: false },
      ],
      error: null,
    };
    const result = await onboarding.academyOnboarding(ACADEMY);
    expect(mocks.calls).toEqual([["academy_onboarding", { p_academy_id: ACADEMY }]]);
    expect(result?.steps.map((s) => s.step)).toEqual([...onboarding.ONBOARDING_STEP_KEYS]);
    expect(result?.doneCount).toBe(3);
    expect(result?.total).toBe(6);
    expect(onboarding.onboardingVisible(result ?? null)).toBe(true);
    expect(onboarding.onboardingStepHref("demo", "class_schedule")).toBe("/app/demo/classes/new");
    // Os dois caminhos do primeiro aluno: o cadastro e a planilha.
    expect(onboarding.onboardingStepHref("demo", "first_student")).toBe("/app/demo/students/new");
    expect(onboarding.onboardingImportHref("demo")).toBe("/app/demo/students/import");
  });

  it("dispensado, tudo feito, erro ou formato inesperado: o cartão some", async () => {
    mocks.result = { data: [{ step: "first_student", done: false, dismissed: true }], error: null };
    expect(onboarding.onboardingVisible(await onboarding.academyOnboarding(ACADEMY))).toBe(false);
    mocks.result = { data: [{ step: "first_student", done: true, dismissed: false }], error: null };
    expect(onboarding.onboardingVisible(await onboarding.academyOnboarding(ACADEMY))).toBe(false);
    mocks.result = { data: null, error: { message: "forbidden" } };
    expect(await onboarding.academyOnboarding(ACADEMY)).toBeNull();
    mocks.result = { data: [{ step: 1 }], error: null };
    expect(await onboarding.academyOnboarding(ACADEMY)).toBeNull();
  });
});

describe("mensagens", () => {
  const row = {
    id: "44444444-0000-4000-8000-000000000004",
    kind: "problem",
    body: "Não carrega",
    page_path: "/app/demo",
    status: "new",
    created_at: "2026-12-20T10:00:00+00:00",
  };

  it("mySupportMessages: só as colunas do contrato, as mais novas antes", async () => {
    mocks.result = {
      data: [
        row,
        { ...row, id: row.id.replace("4444", "5555"), created_at: "2026-12-21T10:00:00Z" },
      ],
      error: null,
    };
    const list = await support.mySupportMessages(ACADEMY);
    expect(mocks.calls).toEqual([["my_support_messages", { p_academy_id: ACADEMY }]]);
    expect(list.map((m) => m.createdAt)).toEqual(["2026-12-21T10:00:00Z", row.created_at]);
    expect(list[1]).toEqual({
      id: row.id,
      kind: "problem",
      body: "Não carrega",
      pagePath: "/app/demo",
      status: "new",
      createdAt: row.created_at,
    });
  });

  it("formato inesperado ou erro: erro genérico; contagem da plataforma vira 0", async () => {
    mocks.result = { data: [{ ...row, kind: "spam" }], error: null };
    await expect(support.mySupportMessages(ACADEMY)).rejects.toThrow(
      "Falha ao carregar as suas mensagens.",
    );
    mocks.result = { data: null, error: { message: "forbidden" } };
    expect(await support.platformNewSupportCount()).toBe(0);
  });

  it("platformSupportMessages filtra a situação no banco", async () => {
    mocks.result = {
      data: [
        {
          ...row,
          academy_id: ACADEMY,
          academy_name: "Academia Demo",
          academy_slug: "demo",
          author_name: null,
          status_changed_at: null,
        },
      ],
      error: null,
    };
    const list = await support.platformSupportMessages("new");
    expect(mocks.calls).toEqual([["platform_support_messages", { p_status: "new" }]]);
    expect(list[0]?.authorName).toBe("Sem nome");
    // Sem a coluna do e-mail (ou nula), a lista não quebra (UX-M7).
    expect(list[0]?.authorEmail).toBeNull();
    expect(
      filterSupportMessages(list, {
        academy: "demo",
        author: "sem",
        kind: "problem",
        page: "/app",
      }),
    ).toHaveLength(1);
    expect(filterSupportMessages(list, { from: "2026-12-21" })).toHaveLength(0);
    expect(filterSupportMessages(list, { kind: "question" })).toHaveLength(0);
  });

  it("platformSupportMessages traz o e-mail de acesso de quem mandou (UX-M7)", async () => {
    mocks.result = {
      data: [
        {
          ...row,
          academy_id: ACADEMY,
          academy_name: "Academia Demo",
          academy_slug: "demo",
          author_name: "Mestre",
          status_changed_at: null,
          author_email: "mestre@beltflow.test",
        },
      ],
      error: null,
    };
    const list = await support.platformSupportMessages(null);
    expect(list[0]?.authorEmail).toBe("mestre@beltflow.test");
  });

  it("mensagem sem a página de origem não derruba a lista: vale como /", async () => {
    // O banco grava page_path nulo quando a mensagem chega sem o caminho (send_support_message).
    const noPath = { ...row, id: row.id.replace("4444", "6666"), page_path: null };
    mocks.result = { data: [noPath, row], error: null };
    const mine = await support.mySupportMessages(ACADEMY);
    expect(mine.map((m) => m.pagePath)).toEqual(["/", "/app/demo"]);

    const academy = {
      academy_id: ACADEMY,
      academy_name: "Academia Demo",
      academy_slug: "demo",
      author_name: "Mestre",
      status_changed_at: null,
      author_email: null,
    };
    mocks.result = {
      data: [
        { ...noPath, ...academy },
        { ...row, ...academy },
      ],
      error: null,
    };
    const inbox = await support.platformSupportMessages();
    expect(inbox.map((m) => m.pagePath)).toEqual(["/", "/app/demo"]);
    // A caixa da BeltFlow, o contador do menu e o filtro "Página" seguem funcionando.
    expect(await support.platformNewSupportCount()).toBe(2);
    expect(filterSupportMessages(inbox, { page: "/" })).toHaveLength(2);
    expect(filterSupportMessages(inbox, { page: "/app" })).toHaveLength(1);
  });

  it("page_path de outro tipo continua recusado (só o nulo é aceito)", async () => {
    mocks.result = { data: [{ ...row, page_path: 7 }], error: null };
    await expect(support.mySupportMessages(ACADEMY)).rejects.toThrow(
      "Falha ao carregar as suas mensagens.",
    );
  });

  it("sanitizePagePath: sem query, começa com /, até 200", () => {
    expect(sanitizePagePath("/app/demo?x=1#y")).toBe("/app/demo");
    expect(sanitizePagePath("app/demo")).toBe("/");
    expect(sanitizePagePath(null)).toBe("/");
    expect(sanitizePagePath("/a b")).toBe("/");
    expect(sanitizePagePath(`/${"x".repeat(300)}`)).toHaveLength(200);
  });
});
