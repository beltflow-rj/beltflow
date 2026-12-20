import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 09a — o DAL da cobrança (src/lib/data/platform-billing.ts e src/lib/data/subscription.ts)
// com um cliente falso: tudo pelas funções do banco (nenhuma tabela platform_* lida direto), a
// academia sempre a do argumento (a URL), o retorno validado com Zod (formato estranho vira erro),
// a plataforma só recebe a CONTAGEM de alunos (B8), o dono recebe null/vazio quando o banco
// recusa, e a faixa de aviso nunca derruba a tela.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const PLAN = "77777777-0000-4000-8000-000000000001";
const INVOICE = "66666666-0000-4000-8000-000000000001";
const PAYMENT = "55555555-0000-4000-8000-000000000001";
const EVENT = "44444444-0000-4000-8000-000000000001";

type Result = { data: unknown; error: { message: string } | null };
const state = vi.hoisted(() => ({
  rpcCalls: [] as { name: string; args: unknown }[],
  rpcResults: new Map<string, Result>(),
  rpcThrows: false,
  fromCalls: [] as { table: string; ops: unknown[][] }[],
  fromResult: { data: null as unknown, error: null as { message: string } | null },
}));

function builder(table: string) {
  const call = { table, ops: [] as unknown[][] };
  state.fromCalls.push(call);
  const proxy: Record<string, unknown> = {};
  for (const op of ["select", "eq", "order", "limit", "maybeSingle"])
    proxy[op] = (...args: unknown[]) => {
      call.ops.push([op, ...args]);
      return proxy;
    };
  proxy.then = (resolve: (v: Result) => void, reject: (e: unknown) => void) =>
    Promise.resolve(state.fromResult).then(resolve, reject);
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (name: string, args: unknown) => {
      state.rpcCalls.push({ name, args });
      if (state.rpcThrows) return Promise.reject(new Error("fetch failed"));
      return Promise.resolve(state.rpcResults.get(name) ?? { data: [], error: null });
    },
    from: (table: string) => builder(table),
  }),
}));

const platform = await import("@/lib/data/platform-billing");
const subscription = await import("@/lib/data/subscription");

beforeEach(() => {
  state.rpcCalls = [];
  state.rpcResults.clear();
  state.rpcThrows = false;
  state.fromCalls = [];
  state.fromResult = { data: null, error: null };
});

const overviewRow = {
  academy_id: ACADEMY,
  name: "Academia Sintética",
  slug: "academia-sintetica",
  plan_code: "start",
  plan_name: "Belt Start",
  effective_status: "past_due",
  trial_ends_on: null,
  pilot_until: null,
  next_due_on: "2027-03-10",
  open_cents: "7990",
  active_students: 12,
  student_limit: 50,
};

const invoiceRow = {
  id: INVOICE,
  period: "2027-03-01",
  amount_cents: 7990,
  due_on: "2027-03-10",
  status: "partial",
  cancel_reason: null,
  paid_cents: 3000,
  created_at: "2027-03-01T12:00:00+00:00",
  payments: [
    {
      id: PAYMENT,
      amount_cents: 3000,
      paid_on: "2027-03-09",
      method: "pix",
      reference: "E2E-FICTICIO",
      voided_at: null,
      void_reason: null,
      recorded_at: "2027-03-09T15:00:00+00:00",
    },
  ],
};

describe("resolvePlatformAcademy", () => {
  it("lê a academia pelo slug e devolve só id, nome e slug", async () => {
    state.fromResult = {
      data: { id: ACADEMY, name: "Academia Sintética", slug: "academia-sintetica" },
      error: null,
    };
    expect(await platform.resolvePlatformAcademy("academia-sintetica")).toEqual({
      id: ACADEMY,
      name: "Academia Sintética",
      slug: "academia-sintetica",
    });
    expect(state.fromCalls[0]?.table).toBe("academies");
    expect(state.fromCalls[0]?.ops).toContainEqual(["eq", "slug", "academia-sintetica"]);
  });

  it("slug inválido nem vai ao banco; inexistente é null", async () => {
    expect(await platform.resolvePlatformAcademy("../x")).toBeNull();
    expect(state.fromCalls).toHaveLength(0);
    expect(await platform.resolvePlatformAcademy("nao-existe")).toBeNull();
  });
});

describe("platformAcademiesOverview", () => {
  it("passa os filtros e mapeia; só a contagem de alunos (B8)", async () => {
    state.rpcResults.set("platform_academies_overview", { data: [overviewRow], error: null });
    const [row] = await platform.platformAcademiesOverview({
      status: "past_due",
      planCode: "start",
    });
    expect(state.rpcCalls).toEqual([
      {
        name: "platform_academies_overview",
        args: { p_status: "past_due", p_plan_code: "start" },
      },
    ]);
    expect(row).toEqual({
      academyId: ACADEMY,
      name: "Academia Sintética",
      slug: "academia-sintetica",
      planCode: "start",
      planName: "Belt Start",
      effectiveStatus: "past_due",
      trialEndsOn: null,
      pilotUntil: null,
      nextDueOn: "2027-03-10",
      openCents: 7990,
      activeStudents: 12,
      studentLimit: 50,
    });
  });

  it("uma coluna com nome de aluno que viesse do banco não passa adiante", async () => {
    state.rpcResults.set("platform_academies_overview", {
      data: [{ ...overviewRow, student_names: ["Fulano"], students: [{ full_name: "Fulano" }] }],
      error: null,
    });
    const [row] = await platform.platformAcademiesOverview();
    expect(JSON.stringify(row)).not.toContain("Fulano");
  });

  it("filtro fora da lista não vai ao banco", async () => {
    expect(await platform.platformAcademiesOverview({ status: "overdue" })).toEqual([]);
    expect(await platform.platformAcademiesOverview({ planCode: "gold" })).toEqual([]);
    expect(state.rpcCalls).toHaveLength(0);
  });

  it("formato inesperado e erro do banco viram erro genérico", async () => {
    state.rpcResults.set("platform_academies_overview", {
      data: [{ ...overviewRow, effective_status: "late" }],
      error: null,
    });
    await expect(platform.platformAcademiesOverview()).rejects.toThrow(
      "Falha ao carregar as academias.",
    );
    state.rpcResults.set("platform_academies_overview", {
      data: null,
      error: { message: "deadlock detected" },
    });
    await expect(platform.platformAcademiesOverview()).rejects.toThrow(
      "Falha ao carregar as academias.",
    );
  });
});

describe("platformBillingSummary", () => {
  it("aceita a contagem por colunas", async () => {
    state.rpcResults.set("platform_billing_summary", {
      data: [
        {
          mrr_cents: 22980,
          received_this_month_cents: 7990,
          open_cents: 14990,
          trials_ending_7d: 1,
          pilot_count: 1,
          trial_count: 2,
          active_count: 1,
          past_due_count: 1,
          suspended_count: 1,
          cancelled_count: 0,
        },
      ],
      error: null,
    });
    const summary = await platform.platformBillingSummary("2027-03-20");
    expect(state.rpcCalls[0]?.args).toEqual({ p_today: "2027-03-20" });
    expect(summary).toEqual({
      mrrCents: 22980,
      receivedThisMonthCents: 7990,
      openCents: 14990,
      trialsEnding7d: 1,
      countsByStatus: {
        pilot: 1,
        trial: 2,
        active: 1,
        past_due: 1,
        suspended: 1,
        cancelled: 0,
      },
    });
  });

  it("aceita a contagem num jsonb status_counts e ignora situação desconhecida", async () => {
    state.rpcResults.set("platform_billing_summary", {
      data: {
        mrr_cents: 0,
        received_this_month_cents: 0,
        open_cents: 0,
        trials_ending_7d: 0,
        status_counts: { trial: 3, active: "2", bogus: 9 },
      },
      error: null,
    });
    const summary = await platform.platformBillingSummary();
    expect(state.rpcCalls[0]?.args).toEqual({ p_today: null });
    expect(summary.countsByStatus.trial).toBe(3);
    expect(summary.countsByStatus.active).toBe(2);
    expect(summary.countsByStatus).not.toHaveProperty("bogus");
  });
});

describe("assinatura, faturas e eventos de uma academia (plataforma)", () => {
  it("platformAcademySubscription mapeia o desconto e o uso do limite", async () => {
    state.rpcResults.set("platform_academy_subscription", {
      data: [
        {
          academy_id: ACADEMY,
          plan_id: PLAN,
          plan_code: "pro",
          plan_name: "Belt Pro",
          plan_version: 1,
          stored_status: "active",
          effective_status: "past_due",
          pilot_until: null,
          trial_ends_on: "2027-02-14",
          started_on: "2027-01-31",
          due_day: 10,
          grace_days: 5,
          price_cents: 14990,
          discount_cents: null,
          discount_percent: 20,
          discount_until: "2027-06-30",
          suspended_reason: null,
          notes: null,
          active_students: 210,
          student_limit: 200,
          updated_at: "2027-03-01T12:00:00+00:00",
        },
      ],
      error: null,
    });
    const detail = await platform.platformAcademySubscription(ACADEMY);
    expect(state.rpcCalls[0]).toEqual({
      name: "platform_academy_subscription",
      args: { p_academy_id: ACADEMY },
    });
    expect(detail?.discount).toEqual({ cents: null, percent: 20, until: "2027-06-30" });
    // Sem current_price_cents, vale o preço cheio.
    expect(detail?.currentPriceCents).toBe(14990);
    expect(detail?.effectiveStatus).toBe("past_due");
    expect(detail?.activeStudents).toBe(210);
  });

  it("id inválido não vai ao banco; not_found é null", async () => {
    expect(await platform.platformAcademySubscription("x")).toBeNull();
    expect(state.rpcCalls).toHaveLength(0);
    state.rpcResults.set("platform_academy_subscription", {
      data: null,
      error: { message: "not_found" },
    });
    expect(await platform.platformAcademySubscription(ACADEMY)).toBeNull();
  });

  it("platformAcademyInvoices traz os pagamentos do jsonb", async () => {
    state.rpcResults.set("platform_academy_invoices", { data: [invoiceRow], error: null });
    const [invoice] = await platform.platformAcademyInvoices(ACADEMY);
    expect(invoice).toMatchObject({
      id: INVOICE,
      period: "2027-03-01",
      amountCents: 7990,
      status: "partial",
      paidCents: 3000,
    });
    expect(invoice?.payments).toEqual([
      {
        id: PAYMENT,
        amountCents: 3000,
        paidOn: "2027-03-09",
        method: "pix",
        reference: "E2E-FICTICIO",
        voidedAt: null,
        voidReason: null,
        recordedAt: "2027-03-09T15:00:00+00:00",
      },
    ]);
  });

  it("faturas na ordem do banco (em aberto primeiro, UX-M3): o app não reordena", async () => {
    const older = { ...invoiceRow, id: PAYMENT, period: "2027-01-01", status: "open" };
    state.rpcResults.set("platform_academy_invoices", { data: [older, invoiceRow], error: null });
    const list = await platform.platformAcademyInvoices(ACADEMY);
    expect(list.map((i) => i.period)).toEqual(["2027-01-01", "2027-03-01"]);
  });

  it("previewPlatformInvoices: competência e academia opcional, nada de aluno", async () => {
    state.rpcResults.set("preview_platform_invoices", {
      data: [
        {
          academy_id: ACADEMY,
          name: "Academia Sintética",
          slug: "academia-sintetica",
          amount_cents: 6392,
          due_on: "2027-01-05",
        },
      ],
      error: null,
    });
    expect(await platform.previewPlatformInvoices("2027-01-01")).toEqual([
      {
        academyId: ACADEMY,
        name: "Academia Sintética",
        slug: "academia-sintetica",
        amountCents: 6392,
        dueOn: "2027-01-05",
      },
    ]);
    expect(state.rpcCalls.at(-1)).toEqual({
      name: "preview_platform_invoices",
      args: { p_period: "2027-01-01", p_academy_id: null },
    });
    await platform.previewPlatformInvoices("2027-01-01", ACADEMY);
    expect(state.rpcCalls.at(-1)?.args).toEqual({ p_period: "2027-01-01", p_academy_id: ACADEMY });
    await expect(platform.previewPlatformInvoices("janeiro")).rejects.toThrow();
    state.rpcResults.set("preview_platform_invoices", { data: null, error: { message: "boom" } });
    await expect(platform.previewPlatformInvoices("2027-01-01")).rejects.toThrow(
      "Falha ao calcular as faturas do mês.",
    );
  });

  it("pagamento com valor quebrado (não inteiro) derruba a lista", async () => {
    state.rpcResults.set("platform_academy_invoices", {
      data: [{ ...invoiceRow, payments: [{ ...invoiceRow.payments[0], amount_cents: 10.5 }] }],
      error: null,
    });
    await expect(platform.platformAcademyInvoices(ACADEMY)).rejects.toThrow(
      "Falha ao carregar as faturas.",
    );
  });

  it("platformAcademyEvents: mais novo primeiro, ator do banco", async () => {
    state.rpcResults.set("platform_academy_events", {
      data: [
        {
          id: EVENT,
          kind: "plan_change",
          from_value: "start",
          to_value: "pro",
          reason: "Pedido do dono.",
          actor_name: "Equipe BeltFlow",
          created_at: "2027-03-01T12:00:00+00:00",
        },
        {
          id: "44444444-0000-4000-8000-000000000002",
          kind: "status_change",
          from_value: "trial",
          to_value: "active",
          reason: null,
          actor_name: null,
          created_at: "2027-03-02T12:00:00+00:00",
        },
      ],
      error: null,
    });
    const events = await platform.platformAcademyEvents(ACADEMY);
    expect(events.map((e) => e.kind)).toEqual(["status_change", "plan_change"]);
    expect(events[0]?.actorName).toBe("Equipe BeltFlow");
  });
});

describe("catálogo e configurações", () => {
  it("listPlatformPlans: atuais primeiro; preço precisa ser inteiro", async () => {
    const plan = {
      id: PLAN,
      code: "start",
      name: "Belt Start",
      version: 1,
      price_cents: 7990,
      student_limit: 50,
      features: ["students"],
      is_current: false,
      created_at: "2026-12-20T12:00:00+00:00",
    };
    state.rpcResults.set("list_platform_plans", {
      data: [
        plan,
        { ...plan, id: "77777777-0000-4000-8000-000000000002", version: 2, is_current: true },
      ],
      error: null,
    });
    const plans = await platform.listPlatformPlans();
    expect(plans.map((p) => [p.version, p.isCurrent])).toEqual([
      [2, true],
      [1, false],
    ]);
    state.rpcResults.set("list_platform_plans", {
      data: [{ ...plan, price_cents: 79.9 }],
      error: null,
    });
    await expect(platform.listPlatformPlans()).rejects.toThrow("Falha ao carregar os planos.");
  });

  it("getPlatformSettings aceita objeto ou lista", async () => {
    state.rpcResults.set("get_platform_settings", {
      data: {
        payment_instructions: null,
        support_contact: "",
        default_trial_days: 14,
        default_grace_days: 5,
        updated_at: null,
      },
      error: null,
    });
    expect(await platform.getPlatformSettings()).toEqual({
      paymentInstructions: null,
      supportContact: null,
      defaultTrialDays: 14,
      defaultGraceDays: 5,
      updatedAt: null,
    });
  });
});

describe("lado da academia (subscription.ts)", () => {
  const mine = {
    plan_code: "start",
    plan_name: "Belt Start",
    price_cents: 7990,
    current_price_cents: 5990,
    due_day: 10,
    student_limit: 50,
    features: ["students", "attendance"],
    effective_status: "trial",
    trial_ends_on: "2027-03-25",
    trial_days_left: 5,
    pilot_until: null,
    active_students: 12,
    discount_cents: null,
    discount_percent: null,
    discount_until: null,
    payment_instructions: null,
    support_contact: null,
  };

  it("mySubscription chama com a academia do argumento e mapeia", async () => {
    state.rpcResults.set("my_platform_subscription", { data: [mine], error: null });
    const sub = await subscription.mySubscription(ACADEMY);
    expect(state.rpcCalls).toEqual([
      { name: "my_platform_subscription", args: { p_academy_id: ACADEMY } },
    ]);
    expect(sub).toMatchObject({
      planName: "Belt Start",
      priceCents: 7990,
      currentPriceCents: 5990,
      dueDay: 10,
      studentLimit: 50,
      effectiveStatus: "trial",
      trialDaysLeft: 5,
      activeStudents: 12,
      paymentInstructions: null,
      suspendedReason: null,
      openCents: null,
    });
  });

  it("motivo da suspensão só na suspensa; total em aberto do banco", async () => {
    state.rpcResults.set("my_platform_subscription", {
      data: [
        {
          ...mine,
          effective_status: "suspended",
          suspended_reason: "non_payment",
          open_cents: 7191,
        },
      ],
      error: null,
    });
    expect(await subscription.mySubscription(ACADEMY)).toMatchObject({
      suspendedReason: "non_payment",
      openCents: 7191,
    });
    state.rpcResults.set("my_platform_subscription", {
      data: [{ ...mine, effective_status: "active", suspended_reason: "non_payment" }],
      error: null,
    });
    expect((await subscription.mySubscription(ACADEMY))?.suspendedReason).toBeNull();
  });

  it("dias de teste só em trial", async () => {
    state.rpcResults.set("my_platform_subscription", {
      data: [{ ...mine, effective_status: "active", trial_days_left: 3 }],
      error: null,
    });
    expect((await subscription.mySubscription(ACADEMY))?.trialDaysLeft).toBeNull();
  });

  it("quem não é o dono (forbidden) recebe null e lista vazia; outro erro lança", async () => {
    state.rpcResults.set("my_platform_subscription", {
      data: null,
      error: { message: "forbidden" },
    });
    state.rpcResults.set("my_platform_invoices", { data: null, error: { message: "forbidden" } });
    expect(await subscription.mySubscription(ACADEMY)).toBeNull();
    expect(await subscription.myInvoices(ACADEMY)).toEqual([]);
    state.rpcResults.set("my_platform_invoices", { data: null, error: { message: "boom" } });
    await expect(subscription.myInvoices(ACADEMY)).rejects.toThrow("Falha ao carregar as faturas.");
  });

  it("myInvoices: o mesmo formato das faturas da plataforma", async () => {
    state.rpcResults.set("my_platform_invoices", { data: [invoiceRow], error: null });
    const [invoice] = await subscription.myInvoices(ACADEMY);
    expect(invoice?.paidCents).toBe(3000);
    expect(invoice?.payments).toHaveLength(1);
  });

  it("id inválido nem vai ao banco", async () => {
    expect(await subscription.mySubscription("1 or 1=1")).toBeNull();
    expect(await subscription.myInvoices("")).toEqual([]);
    expect(await subscription.billingBanner("x")).toEqual([]);
    expect(state.rpcCalls).toHaveLength(0);
  });

  it("billingBanner: ordena, ignora desconhecido e repetido, e days_left só no teste", async () => {
    state.rpcResults.set("academy_billing_banner", {
      data: [
        { kind: "over_limit", days_left: 9 },
        { kind: "mystery", days_left: null },
        { kind: "trial_ending", days_left: 3 },
        { kind: "trial_ending", days_left: 2 },
      ],
      error: null,
    });
    expect(await subscription.billingBanner(ACADEMY)).toEqual([
      { kind: "trial_ending", daysLeft: 3, supportContact: null },
      { kind: "over_limit", daysLeft: null, supportContact: null },
    ]);
  });

  it("billingBanner traz o contato da BeltFlow (UX-A3)", async () => {
    state.rpcResults.set("academy_billing_banner", {
      data: [{ kind: "suspended", days_left: null, support_contact: "suporte@beltflow.test" }],
      error: null,
    });
    expect(await subscription.billingBanner(ACADEMY)).toEqual([
      { kind: "suspended", daysLeft: null, supportContact: "suporte@beltflow.test" },
    ]);
  });

  it("isAcademyReadOnly: suspensa e encerrada são somente leitura; sem faixa, não", async () => {
    state.rpcResults.set("academy_billing_banner", {
      data: [{ kind: "cancelled", days_left: null }],
      error: null,
    });
    expect(await subscription.isAcademyReadOnly(ACADEMY)).toBe(true);
    state.rpcResults.set("academy_billing_banner", {
      data: [{ kind: "past_due", days_left: null }],
      error: null,
    });
    expect(await subscription.isAcademyReadOnly(ACADEMY)).toBe(false);
  });

  it("storageUploadErrorMessage: suspensa vira a mensagem combinada (SEG-B5)", async () => {
    state.rpcResults.set("academy_billing_banner", {
      data: [{ kind: "suspended", days_left: null }],
      error: null,
    });
    expect(
      await subscription.storageUploadErrorMessage(ACADEMY, { message: "denied" }, "Falhou."),
    ).toMatch(/^A academia está suspensa/);
    state.rpcResults.set("academy_billing_banner", { data: [], error: null });
    expect(
      await subscription.storageUploadErrorMessage(ACADEMY, { message: "denied" }, "Falhou."),
    ).toBe("Falhou.");
  });

  it("billingBanner nunca lança (erro do banco ou da rede vira nenhum aviso)", async () => {
    state.rpcResults.set("academy_billing_banner", { data: null, error: { message: "boom" } });
    expect(await subscription.billingBanner(ACADEMY)).toEqual([]);
    state.rpcThrows = true;
    expect(await subscription.billingBanner(ACADEMY)).toEqual([]);
  });

  it("nenhuma tabela platform_* é lida direto (só pelas funções do banco)", () => {
    for (const file of ["src/lib/data/platform-billing.ts", "src/lib/data/subscription.ts"]) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(/\.from\(\s*["'`]platform_/);
    }
  });
});
