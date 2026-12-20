import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 09a — as Server Actions da cobrança da BeltFlow (src/features/billing/actions.ts):
// - só a equipe BeltFlow (isPlatformAdmin aqui; platform_admins no banco): sem ela, nada vai ao banco;
// - a academia vem SEMPRE do slug da URL, resolvido no servidor: academy_id no formulário é ignorado;
// - os ids de fatura e de pagamento vêm do bind (id inválido nem vai ao banco) e precisam ser da
//   academia da URL (SEG-B1: carrega as faturas dela e confere);
// - "Gerar faturas" tem a prévia (nada grava) e o aviso diz quais academias receberam fatura;
// - dinheiro vai em centavos inteiros; os erros do banco saem traduzidos.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia Sintética",
  slug: "academia-sintetica",
};
const OTHER_ACADEMY_ID = "11111111-0000-4000-8000-0000000000bb";
const PLAN = "77777777-0000-4000-8000-000000000001";
const INVOICE = "66666666-0000-4000-8000-000000000001";
const PAYMENT = "55555555-0000-4000-8000-000000000001";
const reason = "Combinado com o dono por telefone.";

const mocks = vi.hoisted(() => ({
  platformAdmin: true,
  rpc: vi.fn(),
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
  resolved: [] as string[],
  invoiceLoads: [] as string[],
  invoices: [] as { id: string; payments: { id: string }[] }[],
  preview: [] as {
    academyId: string;
    name: string;
    slug: string;
    amountCents: number;
    dueOn: string;
  }[],
  previewCalls: [] as [string, string | null][],
  previewFails: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string, type?: string) =>
    mocks.revalidated.push(type ? `${path} (${type})` : path),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u", email: "", fullName: "" }),
  isPlatformAdmin: async () => mocks.platformAdmin,
}));
vi.mock("@/lib/data/platform-billing", () => ({
  resolvePlatformAcademy: async (slug: string) => {
    mocks.resolved.push(slug);
    return slug === ACADEMY.slug ? ACADEMY : null;
  },
  platformAcademyInvoices: async (academyId: string) => {
    mocks.invoiceLoads.push(academyId);
    return academyId === ACADEMY.id ? mocks.invoices : [];
  },
  previewPlatformInvoices: async (period: string, academyId: string | null) => {
    mocks.previewCalls.push([period, academyId]);
    if (mocks.previewFails) throw new Error("Falha ao calcular as faturas do mês.");
    return mocks.preview;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      return mocks.rpcResult;
    },
  }),
}));

const actions = await import("@/features/billing/actions");
const { translateDbError } = await import("@/lib/errors");
const { billingToday } = await import("@/lib/billing/domain");

const idle = { status: "idle" as const };

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  data.set("academy_id", OTHER_ACADEMY_ID);
  data.set("academyId", OTHER_ACADEMY_ID);
  data.set("p_academy_id", OTHER_ACADEMY_ID);
  for (const [k, v] of Object.entries(fields))
    if (Array.isArray(v)) for (const item of v) data.append(k, item);
    else data.set(k, v);
  return data;
}

/** Nenhum argumento de RPC carrega a academia do formulário. */
function expectNoFormAcademy() {
  for (const [, args] of mocks.rpc.mock.calls)
    expect(JSON.stringify(args)).not.toContain(OTHER_ACADEMY_ID);
}

beforeEach(() => {
  mocks.platformAdmin = true;
  mocks.rpc.mockReset();
  mocks.rpcResult = { data: null, error: null };
  mocks.revalidated = [];
  mocks.resolved = [];
  mocks.invoiceLoads = [];
  mocks.invoices = [{ id: INVOICE, payments: [{ id: PAYMENT }] }];
  mocks.preview = [];
  mocks.previewCalls = [];
  mocks.previewFails = false;
});

/** Cada ação de uma academia, com um formulário válido e a RPC + argumentos esperados. */
const ACADEMY_CASES = [
  {
    name: "setAcademyPlanAction",
    run: (fd: FormData) => actions.setAcademyPlanAction(ACADEMY.slug, idle, fd),
    fields: { planId: PLAN, reason },
    rpc: "set_academy_plan",
    args: { p_academy_id: ACADEMY.id, p_plan_id: PLAN, p_reason: reason },
  },
  {
    name: "extendTrialAction",
    run: (fd: FormData) => actions.extendTrialAction(ACADEMY.slug, idle, fd),
    fields: { days: "7", reason },
    rpc: "extend_trial",
    args: { p_academy_id: ACADEMY.id, p_days: 7, p_reason: reason },
  },
  {
    name: "endAcademyPilotAction",
    run: (fd: FormData) => actions.endAcademyPilotAction(ACADEMY.slug, idle, fd),
    fields: { to: "trial", reason },
    rpc: "end_academy_pilot",
    args: { p_academy_id: ACADEMY.id, p_to: "trial", p_reason: reason },
  },
  {
    name: "setSubscriptionDiscountAction",
    run: (fd: FormData) => actions.setSubscriptionDiscountAction(ACADEMY.slug, idle, fd),
    fields: { discountKind: "fixed", discountValue: "20,00", discountUntil: "2099-12-31", reason },
    rpc: "set_subscription_discount",
    args: {
      p_academy_id: ACADEMY.id,
      p_discount_cents: 2000,
      p_discount_percent: null,
      p_until: "2099-12-31",
      p_reason: reason,
    },
  },
  {
    name: "setSubscriptionTermsAction",
    run: (fd: FormData) => actions.setSubscriptionTermsAction(ACADEMY.slug, idle, fd),
    fields: { dueDay: "10", graceDays: "5", notes: "" },
    rpc: "set_subscription_terms",
    args: { p_academy_id: ACADEMY.id, p_due_day: 10, p_grace_days: 5, p_notes: null },
  },
  {
    name: "suspendAcademyAction",
    run: (fd: FormData) => actions.suspendAcademyAction(ACADEMY.slug, idle, fd),
    fields: { reasonCode: "non_payment", note: "" },
    rpc: "suspend_academy",
    args: { p_academy_id: ACADEMY.id, p_reason_code: "non_payment", p_note: null },
  },
  {
    name: "reactivateAcademyAction",
    run: (fd: FormData) => actions.reactivateAcademyAction(ACADEMY.slug, idle, fd),
    fields: { reason },
    rpc: "reactivate_academy",
    args: { p_academy_id: ACADEMY.id, p_reason: reason },
  },
  {
    name: "cancelAcademySubscriptionAction",
    run: (fd: FormData) => actions.cancelAcademySubscriptionAction(ACADEMY.slug, idle, fd),
    fields: { reason },
    rpc: "cancel_academy_subscription",
    args: { p_academy_id: ACADEMY.id, p_reason: reason },
  },
  {
    name: "cancelPlatformInvoiceAction",
    run: (fd: FormData) => actions.cancelPlatformInvoiceAction(ACADEMY.slug, INVOICE, idle, fd),
    fields: { reason },
    rpc: "cancel_platform_invoice",
    args: { p_invoice_id: INVOICE, p_reason: reason },
  },
  {
    name: "voidPlatformPaymentAction",
    run: (fd: FormData) => actions.voidPlatformPaymentAction(ACADEMY.slug, PAYMENT, idle, fd),
    fields: { reason },
    rpc: "void_platform_payment",
    args: { p_payment_id: PAYMENT, p_reason: reason },
  },
] as const;

describe.each(ACADEMY_CASES)("$name", ({ run, fields, rpc, args }) => {
  it("chama a RPC com a academia do slug (nunca a do formulário) e revalida", async () => {
    const state = await run(form({ ...fields }));
    expect(state.status).toBe("success");
    expect(mocks.resolved).toEqual([ACADEMY.slug]);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(rpc, args);
    expectNoFormAcademy();
    expect(mocks.revalidated).toContain(`/platform/academies/${ACADEMY.slug}/subscription`);
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/settings/subscription`);
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug} (layout)`);
  });

  it("sem ser da equipe BeltFlow, nada vai ao banco", async () => {
    mocks.platformAdmin = false;
    const state = await run(form({ ...fields }));
    expect(state).toEqual({ status: "error", message: translateDbError({ message: "forbidden" }) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("slug de academia inexistente: não encontrada, nada vai ao banco", async () => {
    const state = await callWithSlug(rpc, "outra-academia", form({ ...fields }));
    expect(state.status).toBe("error");
    expect(state.message).toBe(translateDbError({ message: "not_found" }));
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("erro do banco sai traduzido, com os valores de volta", async () => {
    mocks.rpcResult = { data: null, error: { message: "platform_status_transition_invalid" } };
    const state = await run(form({ ...fields }));
    expect(state.status).toBe("error");
    expect(state.message).toBe(translateDbError({ message: "platform_status_transition_invalid" }));
    expect(state.values).toBeDefined();
  });
});

/** A mesma ação do caso, com outro slug no bind. */
function callWithSlug(rpc: string, slug: string, fd: FormData) {
  switch (rpc) {
    case "set_academy_plan":
      return actions.setAcademyPlanAction(slug, idle, fd);
    case "extend_trial":
      return actions.extendTrialAction(slug, idle, fd);
    case "end_academy_pilot":
      return actions.endAcademyPilotAction(slug, idle, fd);
    case "set_subscription_discount":
      return actions.setSubscriptionDiscountAction(slug, idle, fd);
    case "set_subscription_terms":
      return actions.setSubscriptionTermsAction(slug, idle, fd);
    case "suspend_academy":
      return actions.suspendAcademyAction(slug, idle, fd);
    case "reactivate_academy":
      return actions.reactivateAcademyAction(slug, idle, fd);
    case "cancel_academy_subscription":
      return actions.cancelAcademySubscriptionAction(slug, idle, fd);
    case "cancel_platform_invoice":
      return actions.cancelPlatformInvoiceAction(slug, INVOICE, idle, fd);
    case "void_platform_payment":
      return actions.voidPlatformPaymentAction(slug, PAYMENT, idle, fd);
    default:
      throw new Error(rpc);
  }
}

describe("validação antes do banco", () => {
  it("motivo vazio não vai ao banco e marca o campo", async () => {
    const state = await actions.reactivateAcademyAction(ACADEMY.slug, idle, form({ reason: "" }));
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.reason?.length).toBeGreaterThan(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("id de fatura ou de pagamento inválido no bind não vai ao banco", async () => {
    expect(
      (await actions.cancelPlatformInvoiceAction(ACADEMY.slug, "x", idle, form({ reason }))).status,
    ).toBe("error");
    expect(
      (await actions.voidPlatformPaymentAction(ACADEMY.slug, "1 or 1=1", idle, form({ reason })))
        .status,
    ).toBe("error");
    expect(
      (
        await actions.recordPlatformPaymentAction(
          ACADEMY.slug,
          "",
          idle,
          form({ amount: "10", paidOn: billingToday(), method: "pix" }),
        )
      ).status,
    ).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("fatura e pagamento da academia da URL (SEG-B1)", () => {
  const OTHER_INVOICE = "66666666-0000-4000-8000-0000000000bb";
  const OTHER_PAYMENT = "55555555-0000-4000-8000-0000000000bb";
  const notFound = translateDbError({ message: "not_found" });

  it("fatura de outra academia: não encontrada, nada grava", async () => {
    const cancel = await actions.cancelPlatformInvoiceAction(
      ACADEMY.slug,
      OTHER_INVOICE,
      idle,
      form({ reason }),
    );
    const pay = await actions.recordPlatformPaymentAction(
      ACADEMY.slug,
      OTHER_INVOICE,
      idle,
      form({ amount: "10,00", paidOn: billingToday(), method: "pix" }),
    );
    expect(cancel).toEqual({ status: "error", message: notFound });
    expect(pay).toEqual({ status: "error", message: notFound });
    expect(mocks.rpc).not.toHaveBeenCalled();
    // As faturas consultadas são as da academia do slug, nunca a do formulário.
    expect(new Set(mocks.invoiceLoads)).toEqual(new Set([ACADEMY.id]));
  });

  it("pagamento de outra academia: não encontrado, nada grava", async () => {
    const state = await actions.voidPlatformPaymentAction(
      ACADEMY.slug,
      OTHER_PAYMENT,
      idle,
      form({ reason }),
    );
    expect(state).toEqual({ status: "error", message: notFound });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o id da fatura não serve como id de pagamento (e vice-versa)", async () => {
    expect(
      (await actions.voidPlatformPaymentAction(ACADEMY.slug, INVOICE, idle, form({ reason })))
        .status,
    ).toBe("error");
    expect(
      (await actions.cancelPlatformInvoiceAction(ACADEMY.slug, PAYMENT, idle, form({ reason })))
        .status,
    ).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("recordPlatformPaymentAction", () => {
  const payment = { amount: "30,00", method: "pix", reference: "" };

  it("valor em centavos inteiros, data de hoje (São Paulo) e o id do pagamento de volta", async () => {
    mocks.rpcResult = { data: PAYMENT, error: null };
    const today = billingToday();
    const state = await actions.recordPlatformPaymentAction(
      ACADEMY.slug,
      INVOICE,
      idle,
      form({ ...payment, paidOn: today }),
    );
    expect(state).toEqual({
      status: "success",
      message: "Pagamento registrado.",
      data: { paymentId: PAYMENT },
    });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("record_platform_payment", {
      p_invoice_id: INVOICE,
      p_amount_cents: 3000,
      p_paid_on: today,
      p_method: "pix",
      p_reference: null,
    });
    expectNoFormAcademy();
  });

  it("valor acima do saldo vai para o campo do valor", async () => {
    mocks.rpcResult = { data: null, error: { message: "platform_payment_exceeds_balance" } };
    const state = await actions.recordPlatformPaymentAction(
      ACADEMY.slug,
      INVOICE,
      idle,
      form({ ...payment, paidOn: billingToday() }),
    );
    expect(state.fieldErrors?.amount).toEqual([
      translateDbError({ message: "platform_payment_exceeds_balance" }),
    ]);
  });
});

const ROW = (n: number) => ({
  academyId: `11111111-0000-4000-8000-00000000000${n}`,
  name: `Academia ${n}`,
  slug: `academia-${n}`,
  amountCents: 6392,
  dueOn: "2027-01-05",
});

describe("previewPlatformInvoicesAction (UX-M4)", () => {
  const period = billingToday().slice(0, 7);

  it("mostra quem seria cobrado, sem gravar nada", async () => {
    mocks.preview = [ROW(1), ROW(2)];
    const state = await actions.previewPlatformInvoicesAction(null, idle, form({ period }));
    expect(state.status).toBe("success");
    expect(state.data).toEqual({ period: `${period}-01`, rows: [ROW(1), ROW(2)] });
    expect(state.message).toMatch(/^Vai gerar 2 faturas de /);
    expect(mocks.previewCalls).toEqual([[`${period}-01`, null]]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expectNoFormAcademy();
  });

  it("uma academia: o id sai do slug", async () => {
    await actions.previewPlatformInvoicesAction(ACADEMY.slug, idle, form({ period }));
    expect(mocks.previewCalls).toEqual([[`${period}-01`, ACADEMY.id]]);
  });

  it("nada a gerar: diz o mês escolhido", async () => {
    const state = await actions.previewPlatformInvoicesAction(null, idle, form({ period }));
    expect(state.message).toMatch(/^Nenhuma fatura a gerar em /);
  });

  it("mês fora da faixa e quem não é da equipe não chegam à prévia", async () => {
    const bad = await actions.previewPlatformInvoicesAction(
      null,
      idle,
      form({ period: "2020-01" }),
    );
    expect(bad.fieldErrors?.period?.length).toBeGreaterThan(0);
    mocks.platformAdmin = false;
    const forbidden = await actions.previewPlatformInvoicesAction(null, idle, form({ period }));
    expect(forbidden.status).toBe("error");
    expect(mocks.previewCalls).toEqual([]);
  });

  it("falha da prévia vira erro genérico, sem detalhe do banco", async () => {
    mocks.previewFails = true;
    const state = await actions.previewPlatformInvoicesAction(null, idle, form({ period }));
    expect(state.status).toBe("error");
    expect(state.message).toBe(translateDbError(null));
  });
});

describe("generatePlatformInvoicesAction", () => {
  const period = billingToday().slice(0, 7);

  it("todas as academias (slug null): p_academy_id nulo, devolve quantas criou", async () => {
    mocks.rpcResult = { data: 3, error: null };
    const state = await actions.generatePlatformInvoicesAction(null, idle, form({ period }));
    expect(state).toMatchObject({ status: "success", data: { created: 3 } });
    expect(state.message).toMatch(/^3 faturas de .+ geradas\.$/);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("generate_platform_invoices", {
      p_period: `${period}-01`,
      p_academy_id: null,
    });
    expect(mocks.resolved).toEqual([]);
    expectNoFormAcademy();
  });

  it("uma academia: o id sai do slug", async () => {
    mocks.rpcResult = { data: 1, error: null };
    const state = await actions.generatePlatformInvoicesAction(
      ACADEMY.slug,
      idle,
      form({ period }),
    );
    expect(state.message).toMatch(/^1 fatura de .+ gerada\.$/);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("generate_platform_invoices", {
      p_period: `${period}-01`,
      p_academy_id: ACADEMY.id,
    });
  });

  it("repetir não duplica: zero criadas tem mensagem própria", async () => {
    mocks.rpcResult = { data: 0, error: null };
    const state = await actions.generatePlatformInvoicesAction(null, idle, form({ period }));
    expect(state.data).toEqual({ created: 0, period: `${period}-01`, rows: [] });
    expect(state.message).toMatch(/^Nenhuma fatura nova: as faturas de .+ já existiam/);
  });

  it("o aviso diz quais academias receberam fatura (a prévia feita junto)", async () => {
    mocks.preview = [ROW(1), ROW(2)];
    mocks.rpcResult = { data: 2, error: null };
    const state = await actions.generatePlatformInvoicesAction(null, idle, form({ period }));
    expect(state.data?.rows).toEqual([ROW(1), ROW(2)]);
    expect(state.message).toContain("Academia 1 (R$ 63,92, vence 05/01/2027)");
    expect(state.message).toContain("Academia 2 (R$ 63,92, vence 05/01/2027)");
  });

  it("número diferente da prévia (outra sessão gerou no meio): só a contagem", async () => {
    mocks.preview = [ROW(1), ROW(2)];
    mocks.rpcResult = { data: 1, error: null };
    const state = await actions.generatePlatformInvoicesAction(null, idle, form({ period }));
    expect(state.data?.rows).toEqual([]);
    expect(state.message).not.toContain("Academia 1");
  });

  it("sem ser da equipe BeltFlow, nada vai ao banco", async () => {
    mocks.platformAdmin = false;
    const state = await actions.generatePlatformInvoicesAction(null, idle, form({ period }));
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("catálogo e configurações (sem academia)", () => {
  it("savePlatformPlanAction: código do bind, preço em centavos e recursos repetidos", async () => {
    const state = await actions.savePlatformPlanAction(
      "pro",
      idle,
      form({ name: "Belt Pro", price: "149,90", studentLimit: "200", features: ["site", "crm"] }),
    );
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_platform_plan", {
      p_code: "pro",
      p_payload: {
        name: "Belt Pro",
        price_cents: 14990,
        student_limit: 200,
        features: ["site", "crm"],
      },
    });
  });

  it("código de plano fora da lista não vai ao banco", async () => {
    const state = await actions.savePlatformPlanAction(
      "gold",
      idle,
      form({ name: "Belt Gold", price: "10", studentLimit: "1" }),
    );
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("savePlatformSettingsAction manda o jsonb e não aceita academia", async () => {
    const state = await actions.savePlatformSettingsAction(
      idle,
      form({
        paymentInstructions: "Texto fictício de instruções.",
        supportContact: "",
        defaultTrialDays: "14",
        defaultGraceDays: "5",
      }),
    );
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_platform_settings", {
      p_payload: {
        payment_instructions: "Texto fictício de instruções.",
        support_contact: null,
        default_trial_days: 14,
        default_grace_days: 5,
      },
    });
    expectNoFormAcademy();
  });

  it("sem ser da equipe BeltFlow, catálogo e configurações não vão ao banco", async () => {
    mocks.platformAdmin = false;
    await actions.savePlatformPlanAction(
      "start",
      idle,
      form({ name: "Belt Start", price: "79,90", studentLimit: "50" }),
    );
    await actions.savePlatformSettingsAction(
      idle,
      form({ defaultTrialDays: "14", defaultGraceDays: "5" }),
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
