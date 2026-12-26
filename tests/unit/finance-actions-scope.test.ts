import { beforeEach, describe, expect, it, vi } from "vitest";

// Server Actions do financeiro (Sprint 05), com o servidor simulado:
// - permissão: só dono e financeiro gravam (D-S5-5); admin e professor não chegam à RPC;
// - escopo: todo id que vem do cliente é conferido contra a academia da URL ANTES da RPC;
// - dinheiro: o texto em reais vira centavos inteiros no argumento da RPC;
// - datas: vazias viram hoje no fuso da academia; pagamento no futuro nem chega à RPC;
// - erros do banco: a chave vira mensagem em português, no campo certo;
// - revalidação com o slug canônico da academia.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const STUDENT_ID = "44444444-0000-4000-8000-000000000001";
const PLAN_ID = "55555555-0000-4000-8000-000000000001";
const SUB_ID = "66666666-0000-4000-8000-000000000001";
const INVOICE_ID = "77777777-0000-4000-8000-000000000001";
const PAYMENT_ID = "88888888-0000-4000-8000-000000000001";
const NOT_FOUND = "Registro não encontrado.";
const FORBIDDEN = "Você não tem permissão para esta ação.";
const TZ = "America/Sao_Paulo";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  role: "owner" as string,
  /** A conta da sessão da requisição. */
  userId: "u",
  scope: {
    student: true as boolean,
    plan: true as boolean,
    owner: "44444444-0000-4000-8000-000000000001" as string | null,
    /** O último dia da assinatura conferida; null: aberta. */
    endsOn: null as string | null,
    throws: false,
    /** Quem parou continua com plano aberto. "down": a leitura falha. */
    openPlan: false as boolean | "down",
  },
  /** O plano gravado, como a edição o relê, e os pagamentos que a mensalidade já tem. */
  savedPlan: { name: "Adulto", amountCents: 15000, description: null, updatedAt: "v1" },
  paymentIds: [] as string[],
  /** As canceladas do mês, por aluno, como a prévia as relê, e a conta do mês. */
  cancelled: [] as { invoiceIds: string[]; amountCents?: number; dueOn?: string }[],
  month: { toCreate: 0, totalCents: 0, dueDates: [] as { dueOn: string; count: number }[] },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => ({ id: mocks.userId }) }));
vi.mock("@/lib/data/academies", () => ({
  // A URL pode trazer o slug em outra forma; a academia resolvida tem o canônico.
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: [] },
    user: { id: "u", email: "dono@beltflow.test", fullName: "Dono" },
  }),
}));
vi.mock("@/lib/data/classes", () => ({
  studentExists: async () => {
    if (mocks.scope.throws) throw new Error("db");
    return mocks.scope.student;
  },
}));
vi.mock("@/lib/data/finance", () => {
  const owner = async () => {
    if (mocks.scope.throws) throw new Error("db");
    return mocks.scope.owner;
  };
  return {
    stoppedWithOpenPlan: async () => {
      if (mocks.scope.openPlan === "down") throw new Error("db");
      return mocks.scope.openPlan;
    },
    planInAcademy: async () => {
      if (mocks.scope.throws) throw new Error("db");
      return mocks.scope.plan;
    },
    subscriptionInAcademy: async () => {
      const studentId = await owner();
      return studentId && { studentId, endsOn: mocks.scope.endsOn };
    },
    getPlan: async () => {
      if (mocks.scope.throws) throw new Error("db");
      return mocks.scope.plan ? mocks.savedPlan : null;
    },
    invoiceForPayment: async () => {
      const studentId = await owner();
      return studentId && { studentId, paymentIds: mocks.paymentIds };
    },
    previewInvoiceGeneration: async () => {
      if (mocks.scope.throws) throw new Error("db");
      return { cancelled: mocks.cancelled, ...mocks.month };
    },
    invoiceStudentId: owner,
    paymentStudentId: owner,
  };
});
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: TZ, phone: null, city: null, state: null }),
}));

const actions = await import("@/features/finance/actions");
const { todayIn, addDaysIso } = await import("@/lib/classes/domain");
const { translateDbError } = await import("@/lib/errors");
const { addMonths, competenceOf, competenceMonth } = await import("@/lib/finance/domain");

const idle = { status: "idle" as const };

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const today = () => todayIn(TZ);

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.rpc.mockResolvedValue({ data: "99999999-0000-4000-8000-000000000001", error: null });
  mocks.revalidatePath.mockClear();
  mocks.role = "owner";
  mocks.userId = "u";
  mocks.scope.student = true;
  mocks.scope.plan = true;
  mocks.scope.owner = STUDENT_ID;
  mocks.scope.endsOn = null;
  mocks.scope.throws = false;
  mocks.savedPlan = { name: "Adulto", amountCents: 15000, description: null, updatedAt: "v1" };
  mocks.paymentIds = [];
  mocks.cancelled = [];
  mocks.month = { toCreate: 0, totalCents: 0, dueDates: [] };
});

/** Chama cada ação com dados válidos. */
const ALL = {
  settings: () =>
    actions.updateFinanceSettingsAction("academia-a", "u", idle, form({ defaultDueDay: "5" })),
  savePlan: () =>
    actions.saveMembershipPlanAction(
      "academia-a",
      null,
      "u",
      idle,
      form({ name: "Adulto", amount: "180,00" }),
    ),
  archivePlan: () => actions.setPlanArchivedAction("academia-a", PLAN_ID, true, "u", idle),
  subscribe: () =>
    actions.subscribeStudentAction(
      "academia-a",
      STUDENT_ID,
      "u",
      idle,
      form({ planId: PLAN_ID, startsOn: "2026-12-01", discountKind: "none" }),
    ),
  endSubscription: () => actions.endSubscriptionAction("academia-a", SUB_ID, "u", idle, form({})),
  correctEnd: () =>
    actions.correctSubscriptionEndAction(
      "academia-a",
      SUB_ID,
      "u",
      idle,
      form({ endsOn: "2026-12-31" }),
    ),
  voidSubscription: () =>
    actions.voidSubscriptionAction(
      "academia-a",
      SUB_ID,
      "u",
      idle,
      form({ reason: "Plano errado" }),
    ),
  generate: () =>
    actions.generateInvoicesAction(
      "academia-a",
      "u",
      idle,
      form({ competence: competenceMonth(competenceOf(today())) }),
    ),
  cancel: () =>
    actions.cancelInvoiceAction("academia-a", INVOICE_ID, "u", idle, form({ reason: "Trancou" })),
  pay: () =>
    actions.recordPaymentAction(
      "academia-a",
      INVOICE_ID,
      "u",
      idle,
      form({ amount: "180", method: "pix" }),
    ),
  reverse: () =>
    actions.reversePaymentAction(
      "academia-a",
      PAYMENT_ID,
      "u",
      idle,
      form({ reason: "Lançado em duplicidade" }),
    ),
};

describe("permissão (D-S5-5): só dono e financeiro gravam", () => {
  it.each(["admin", "instructor"])(
    "%s recebe 'sem permissão' e a RPC não é chamada",
    async (role) => {
      mocks.role = role;
      for (const run of Object.values(ALL)) {
        expect(await run()).toMatchObject({ status: "error", message: FORBIDDEN });
      }
      expect(mocks.rpc).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it.each(["owner", "financial"])("%s chega à RPC em todas as ações", async (role) => {
    mocks.role = role;
    mocks.rpc.mockImplementation(async (fn: string) => ({
      data:
        fn === "generate_invoices"
          ? 0
          : fn.endsWith("_plan") || fn === "subscribe_student" || fn === "record_payment"
            ? "99999999-0000-4000-8000-000000000001"
            : null,
      error: null,
    }));
    for (const run of Object.values(ALL)) {
      expect((await run()).status).toBe("success");
    }
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual([
      "update_finance_settings",
      "save_membership_plan",
      "set_plan_archived",
      "subscribe_student",
      "end_subscription",
      "end_subscription",
      "void_subscription",
      "generate_invoices",
      "cancel_invoice",
      "record_payment",
      "reverse_payment",
    ]);
  });
});

describe("escopo: id de outra academia não chega à RPC", () => {
  it("plano, aluno, assinatura, mensalidade e pagamento de outra academia", async () => {
    mocks.scope.plan = false;
    expect(
      await actions.saveMembershipPlanAction(
        "academia-a",
        PLAN_ID,
        "u",
        idle,
        form({ name: "Adulto", amount: "180" }),
      ),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(await ALL.archivePlan()).toEqual({ status: "error", message: NOT_FOUND });
    expect(await ALL.subscribe()).toMatchObject({ status: "error", message: NOT_FOUND });
    mocks.scope.plan = true;
    mocks.scope.student = false;
    expect(await ALL.subscribe()).toMatchObject({ status: "error", message: NOT_FOUND });
    mocks.scope.owner = null;
    for (const run of [
      ALL.endSubscription,
      ALL.correctEnd,
      ALL.voidSubscription,
      ALL.cancel,
      ALL.pay,
      ALL.reverse,
    ]) {
      expect(await run()).toMatchObject({ status: "error", message: NOT_FOUND });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("id que não é UUID: 'não encontrado' sem consultar", async () => {
    expect(await actions.setPlanArchivedAction("academia-a", "x", true, "u", idle)).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(
      await actions.recordPaymentAction("academia-a", "1 or 1=1", "u", idle, form({ amount: "1" })),
    ).toEqual({ status: "error", message: NOT_FOUND });
    expect(
      await actions.saveMembershipPlanAction("academia-a", "nope", "u", idle, form({})),
    ).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(
      await actions.correctSubscriptionEndAction(
        "academia-a",
        "1 or 1=1",
        "u",
        idle,
        form({ endsOn: "2026-12-31" }),
      ),
    ).toEqual({ status: "error", message: NOT_FOUND });
    // A tela sem plano atual liga a ação a "": não chega ao banco.
    expect(
      await actions.voidSubscriptionAction(
        "academia-a",
        "",
        "u",
        idle,
        form({ reason: "Plano errado" }),
      ),
    ).toEqual({ status: "error", message: NOT_FOUND });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("falha ao conferir o escopo vira a mensagem genérica (sem erro bruto)", async () => {
    mocks.scope.throws = true;
    const result = await ALL.pay();
    expect(result).toMatchObject({
      status: "error",
      message: "Não foi possível concluir a ação. Tente de novo.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("archived que não é booleano não passa", async () => {
    expect(
      await actions.setPlanArchivedAction(
        "academia-a",
        PLAN_ID,
        "true" as unknown as boolean,
        "u",
        idle,
      ),
    ).toEqual({ status: "error", message: NOT_FOUND });
  });
});

describe("editar o plano com a tela velha", () => {
  const save = (fields: Record<string, string>) =>
    actions.saveMembershipPlanAction("academia-a", PLAN_ID, "u", idle, form(fields));

  it("com a versão que a tela leu, salva", async () => {
    const state = await save({ name: "Adulto", amount: "180,00", updatedAt: "v1" });
    expect(state).toMatchObject({ status: "success", message: "Plano salvo." });
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("o preço reajustado por outra pessoa não volta: nada é salvo e o que foi digitado fica", async () => {
    mocks.savedPlan = { ...mocks.savedPlan, amountCents: 18000, updatedAt: "v2" };
    for (const version of [{ updatedAt: "v1" }, {}] as Record<string, string>[]) {
      const state = await save({
        name: "Adulto",
        amount: "150,00",
        description: "3 vezes",
        ...version,
      });
      expect(state).toEqual({
        status: "error",
        message: translateDbError({ message: "stale_record" }),
        values: { name: "Adulto", amount: "150,00", description: "3 vezes" },
      });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reenvio de uma resposta perdida: o plano já está igual ao enviado, e passa", async () => {
    mocks.savedPlan = { ...mocks.savedPlan, amountCents: 18000, updatedAt: "v2" };
    const state = await save({ name: "Adulto", amount: "180,00", updatedAt: "v1" });
    expect(state.status).toBe("success");
  });
});

describe("dinheiro: reais em texto viram centavos inteiros", () => {
  it.each([
    ["180", 18000],
    ["180,5", 18050],
    ["180,50", 18050],
    ["1.234,56", 123456],
    ["R$ 1.234,56", 123456],
    ["0,01", 1],
    ["100.000,00", 10_000_000],
  ])("plano: %s → %i centavos", async (amount, cents) => {
    await actions.saveMembershipPlanAction(
      "academia-a",
      null,
      "u",
      idle,
      form({ name: "Plano", amount }),
    );
    expect(mocks.rpc).toHaveBeenCalledWith("save_membership_plan", {
      p_academy_id: ACADEMY.id,
      p_plan_id: null,
      p_name: "Plano",
      p_amount_cents: cents,
      p_description: null,
    });
  });

  it.each(["0", "0,00", "-1", "1,234", "100.000,01", "1.23,45", "abc", "", "1e3"])(
    "plano: %j é recusado no campo amount sem chegar à RPC",
    async (amount) => {
      const result = await actions.saveMembershipPlanAction(
        "academia-a",
        null,
        "u",
        idle,
        form({ name: "Plano", amount }),
      );
      expect(result.status).toBe("error");
      expect(result.fieldErrors?.amount?.length).toBeGreaterThan(0);
      expect(result.values?.amount).toBe(amount);
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it("pagamento: valor em centavos, data vazia = hoje no fuso da academia", async () => {
    const result = await actions.recordPaymentAction(
      "academia-a",
      INVOICE_ID,
      "u",
      idle,
      form({ amount: "90,25", paidOn: "", method: "cash", reference: "  recibo 12 " }),
    );
    expect(result).toMatchObject({ status: "success", data: { paymentId: expect.any(String) } });
    expect(mocks.rpc).toHaveBeenCalledWith("record_payment", {
      p_invoice_id: INVOICE_ID,
      p_amount_cents: 9025,
      p_paid_on: today(),
      p_method: "cash",
      p_reference: "recibo 12",
    });
  });

  it("pagamento: o id do envio vai para a RPC (reenvio não grava outro); id malformado é recusado", async () => {
    const requestId = "c1000000-0000-4000-8000-000000000001";
    await actions.recordPaymentAction(
      "academia-a",
      INVOICE_ID,
      "u",
      idle,
      form({ amount: "10", method: "pix", requestId }),
    );
    expect(mocks.rpc).toHaveBeenCalledWith(
      "record_payment",
      expect.objectContaining({ p_request_id: requestId }),
    );
    mocks.rpc.mockClear();
    const bad = await actions.recordPaymentAction(
      "academia-a",
      INVOICE_ID,
      "u",
      idle,
      form({ amount: "10", method: "pix", requestId: "x'; drop" }),
    );
    expect(bad).toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reenvio: diz que já estava registrado, e não que registrou de novo", async () => {
    const pay = () => ALL.pay();
    expect((await pay()).message).toBe("Pagamento registrado.");
    mocks.paymentIds = ["99999999-0000-4000-8000-000000000001"];
    expect(await pay()).toEqual({
      status: "success",
      message: "Este pagamento já estava registrado. Nada foi gravado em dobro.",
      data: { paymentId: "99999999-0000-4000-8000-000000000001" },
    });
  });

  it("id do envio recusado: a tela sabe, os valores voltam e a lista não se atualiza agora", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "payment_request_mismatch" } });
    expect(await ALL.pay()).toEqual({
      status: "error",
      message: translateDbError({ message: "payment_request_mismatch" }),
      values: { amount: "180", method: "pix", paidOn: today(), reference: "" },
      data: { requestRefused: true },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("desconto fixo em reais vira centavos; percentual fica inteiro", async () => {
    await actions.subscribeStudentAction(
      "academia-a",
      STUDENT_ID,
      "u",
      idle,
      form({
        planId: PLAN_ID,
        startsOn: "2026-12-01",
        discountKind: "fixed",
        discountAmount: "30,00",
        dueDay: "",
      }),
    );
    expect(mocks.rpc).toHaveBeenLastCalledWith("subscribe_student", {
      p_student_id: STUDENT_ID,
      p_plan_id: PLAN_ID,
      p_starts_on: "2026-12-01",
      p_discount_kind: "fixed",
      p_discount_value: 3000,
      p_due_day: null,
      p_notes: null,
    });
    await actions.subscribeStudentAction(
      "academia-a",
      STUDENT_ID,
      "u",
      idle,
      form({
        planId: PLAN_ID,
        startsOn: today(),
        discountKind: "percent",
        discountPercent: "15",
        dueDay: "31",
        notes: "Irmão",
      }),
    );
    expect(mocks.rpc).toHaveBeenLastCalledWith("subscribe_student", {
      p_student_id: STUDENT_ID,
      p_plan_id: PLAN_ID,
      p_starts_on: today(),
      p_discount_kind: "percent",
      p_discount_value: 15,
      p_due_day: 31,
      p_notes: "Irmão",
    });
  });
});

it("ligar ou trocar de plano sem a data de início: recusa, e nunca vale hoje calado", async () => {
  const answer = (fields: Record<string, string>) =>
    actions.subscribeStudentAction(
      "academia-a",
      STUDENT_ID,
      "u",
      idle,
      form({ planId: PLAN_ID, discountKind: "none", ...fields }),
    );
  for (const fields of [{ startsOn: "" }, { startsOn: "  " }, {}] as Record<string, string>[])
    expect((await answer(fields)).fieldErrors).toEqual({ startsOn: ["Informe a data de início."] });
  expect(mocks.rpc).not.toHaveBeenCalled();
});

describe("datas no fuso da academia", () => {
  it("pagamento com data futura não chega à RPC", async () => {
    const result = await actions.recordPaymentAction(
      "academia-a",
      INVOICE_ID,
      "u",
      idle,
      form({ amount: "10", paidOn: addDaysIso(today(), 1), method: "pix" }),
    );
    expect(result).toMatchObject({
      status: "error",
      fieldErrors: { paidOn: ["A data do pagamento não pode estar no futuro."] },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("encerrar plano: vazio = hoje; data inválida fica no campo", async () => {
    await ALL.endSubscription();
    expect(mocks.rpc).toHaveBeenCalledWith("end_subscription", {
      p_subscription_id: SUB_ID,
      p_ends_on: today(),
    });
    mocks.rpc.mockClear();
    const bad = await actions.endSubscriptionAction(
      "academia-a",
      SUB_ID,
      "u",
      idle,
      form({ endsOn: "2026-02-30" }),
    );
    expect(bad.fieldErrors?.endsOn).toEqual(["Informe o último dia do plano."]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("corrigir o último dia: a data digitada vai para a RPC; vazia não vira hoje", async () => {
    mocks.scope.endsOn = "2027-01-31";
    expect(await ALL.correctEnd()).toEqual({
      status: "success",
      message: "Último dia corrigido: 31/12/2026.",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("end_subscription", {
      p_subscription_id: SUB_ID,
      p_ends_on: "2026-12-31",
    });
    mocks.rpc.mockClear();
    for (const endsOn of ["", "2026-02-30", "31/12/2026"]) {
      const bad = await actions.correctSubscriptionEndAction(
        "academia-a",
        SUB_ID,
        "u",
        idle,
        form({ endsOn }),
      );
      expect(bad).toMatchObject({
        fieldErrors: { endsOn: ["Informe o último dia do plano."] },
        values: { endsOn },
      });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("gerar: aceita até o mês seguinte; dois meses à frente ou formato errado ficam no campo", async () => {
    const next = competenceMonth(addMonths(competenceOf(today()), 1));
    mocks.rpc.mockResolvedValue({ data: 3, error: null });
    const ok = await actions.generateInvoicesAction(
      "academia-a",
      "u",
      idle,
      form({ competence: next }),
    );
    expect(ok).toMatchObject({
      status: "success",
      data: { created: 3, competence: `${next}-01` },
    });
    expect(ok.message).toMatch(/^3 mensalidades geradas para /);
    expect(mocks.rpc).toHaveBeenCalledWith("generate_invoices", {
      p_academy_id: ACADEMY.id,
      p_competence: `${next}-01`,
      p_cancelled_invoice_ids: undefined,
    });
    mocks.rpc.mockClear();
    const tooLate = competenceMonth(addMonths(competenceOf(today()), 2));
    for (const competence of [tooLate, "2026-13", "2026-1", "", "1999-12"]) {
      const result = await actions.generateInvoicesAction(
        "academia-a",
        "u",
        idle,
        form({ competence }),
      );
      expect(result.status).toBe("error");
      expect(result.fieldErrors?.competence?.length).toBe(1);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("gerar de novo: só para quem a tela mostrou", () => {
  const [I1, I2, I3] = [1, 2, 3].map((n) => `77777777-0000-4000-8000-00000000000${n}`) as [
    string,
    string,
    string,
  ];
  const again = (...ids: string[]) => {
    const data = form({ competence: competenceMonth(competenceOf(today())) });
    for (const id of ids) data.append("cancelledInvoice", id);
    return actions.generateInvoicesAction("academia-a", "u", idle, data);
  };
  beforeEach(() => mocks.rpc.mockResolvedValue({ data: 2, error: null }));

  it("a lista é a mesma: a RPC recebe as canceladas que a tela mostrou", async () => {
    mocks.cancelled = [{ invoiceIds: [I2, I1] }, { invoiceIds: [I3] }];
    expect(await again(I1, I2, I3)).toMatchObject({ status: "success" });
    expect(mocks.rpc.mock.lastCall?.[1].p_cancelled_invoice_ids).toEqual([I1, I2, I3]);
  });

  it.each([
    ["outra pessoa cancelou mais uma", [{ invoiceIds: [I1] }, { invoiceIds: [I2] }]],
    ["a do mesmo aluno foi gerada e cancelada de novo", [{ invoiceIds: [I1, I2] }]],
    ["outra pessoa já gerou de novo", []],
  ])("a lista mudou (%s): nada é gerado, e a tela se atualiza", async (_name, now) => {
    mocks.cancelled = now;
    const result = await again(I1);
    expect(result.status).toBe("error");
    expect(result.message).toContain("nada foi gerado");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app/academia-a/finance");
  });

  it("id malformado ou falha ao conferir: nada é gerado", async () => {
    mocks.cancelled = [{ invoiceIds: [I1] }];
    expect((await again("x")).status).toBe("error");
    mocks.scope.throws = true;
    expect((await again(I1)).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("gerar: só a conta que a pessoa confirmou", () => {
  const ID = "77777777-0000-4000-8000-000000000001";
  const confirm = (shownTotal: string, ...cancelledIds: string[]) => {
    const data = form({ competence: competenceMonth(competenceOf(today())), shownTotal });
    for (const id of cancelledIds) data.append("cancelledInvoice", id);
    return actions.generateInvoicesAction("academia-a", "u", idle, data);
  };
  beforeEach(() => {
    mocks.rpc.mockResolvedValue({ data: 2, error: null });
    const dueDates = [
      { dueOn: "2027-03-05", count: 1 },
      { dueOn: "2027-03-10", count: 1 },
    ];
    mocks.month = { toCreate: 2, totalCents: 30000, dueDates };
  });

  it("a mesma: gera", async () => {
    expect((await confirm("2/30000 1/2027-03-05 1/2027-03-10")).status).toBe("success");
    mocks.cancelled = [{ invoiceIds: [ID], amountCents: 15000, dueOn: "2027-03-10" }];
    // Quem teve a dele cancelada só entra na conta de "Gerar de novo".
    expect((await confirm("2/30000 1/2027-03-05 1/2027-03-10")).status).toBe("success");
    expect((await confirm("3/45000 1/2027-03-05 2/2027-03-10", ID)).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["alguém ligou mais um aluno", "1/15000 1/2027-03-10", []],
    ["mudou só o preço de um plano", "2/29000 1/2027-03-05 1/2027-03-10", []],
    ["mudou só o vencimento padrão", "2/30000 1/2027-03-05 1/2027-03-20", []],
    ["mudou só quantas vencem em cada dia", "2/30000 2/2027-03-05", []],
    ["em Gerar de novo, mudou o valor da nova", "3/44000 1/2027-03-05 2/2027-03-10", [ID]],
    [
      "em Gerar de novo, mudou o vencimento",
      "3/45000 1/2027-03-05 1/2027-03-10 1/2027-03-20",
      [ID],
    ],
    ["valor malformado", "x", []],
  ])("outra (%s): nada é gerado, e a tela se atualiza", async (_name, shown, ids) => {
    mocks.cancelled = [{ invoiceIds: [ID], amountCents: 15000, dueOn: "2027-03-10" }];
    const result = await confirm(shown, ...ids);
    expect(result).toMatchObject({
      status: "error",
      message:
        "As mensalidades deste mês mudaram depois que você abriu a tela, e nada foi gerado. O total e os vencimentos já estão atualizados: confira antes de confirmar.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app/academia-a/finance");
  });

  it("nada mais a gerar (a resposta se perdeu, ou outra pessoa gerou): quem responde é o banco", async () => {
    mocks.month = { toCreate: 0, totalCents: 0, dueDates: [] };
    mocks.rpc.mockResolvedValue({ data: 0, error: null });
    expect(await confirm("2/30000")).toMatchObject({
      status: "success",
      message: expect.stringMatching(/^Nenhuma mensalidade nova: não havia nada a gerar em /),
    });
  });

  it("falha ao conferir: nada é gerado", async () => {
    mocks.scope.throws = true;
    expect((await confirm("2/30000")).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("erros do banco: chave traduzida, no campo certo", () => {
  const rpcError = (message: string, code = "P0001") =>
    mocks.rpc.mockResolvedValue({ data: null, error: { message, code } });

  it("pagamento acima do saldo vai para amount; mensalidade paga é mensagem geral", async () => {
    rpcError("payment_exceeds_balance");
    expect(await ALL.pay()).toMatchObject({
      status: "error",
      fieldErrors: { amount: ["O valor passa do que falta pagar nesta mensalidade."] },
      values: { amount: "180", method: "pix", paidOn: today() },
    });
    rpcError("invoice_paid");
    expect(await ALL.pay()).toMatchObject({
      status: "error",
      message: "Esta mensalidade já está paga.",
    });
  });

  it("nome de plano repetido vai para name", async () => {
    rpcError("plan_name_taken");
    expect((await ALL.savePlan()).fieldErrors).toEqual({
      name: ["Já existe um plano com esse nome."],
    });
  });

  it("desarquivar com nome repetido tem mensagem própria; plano em uso é geral", async () => {
    rpcError("plan_name_taken");
    expect(
      (await actions.setPlanArchivedAction("academia-a", PLAN_ID, false, "u", idle)).message,
    ).toMatch(/Renomeie um deles/);
    rpcError("plan_in_use");
    expect((await ALL.archivePlan()).message).toBe(
      "Este plano tem alunos ligados. Troque o plano deles antes de arquivar.",
    );
  });

  it("assinatura: desconto no campo do tipo, sobreposição e mês cobrado no início", async () => {
    rpcError("invalid_discount");
    const pct = await actions.subscribeStudentAction(
      "academia-a",
      STUDENT_ID,
      "u",
      idle,
      form({
        planId: PLAN_ID,
        startsOn: "2026-12-01",
        discountKind: "percent",
        discountPercent: "10",
      }),
    );
    expect(Object.keys(pct.fieldErrors ?? {})).toEqual(["discountPercent"]);
    // A sobreposição mostra as três saídas: outra data, anular a ligação errada ou corrigir o fim.
    rpcError("subscription_overlap");
    expect((await ALL.subscribe()).fieldErrors).toEqual({
      startsOn: [
        "O aluno já tem um plano nessa data. Se o plano novo vale desde o começo desse, não mude a data: anule a ligação errada e ligue de novo. Com uma data mais à frente, os meses até ela ficam no plano de antes. Se só o último dia dele está errado, corrija-o em Planos anteriores.",
      ],
    });
    rpcError("subscription_has_invoices");
    expect(Object.keys((await ALL.subscribe()).fieldErrors ?? {})).toEqual(["startsOn"]);
    rpcError("student_not_eligible");
    expect((await ALL.subscribe()).message).toBe(
      "Este aluno não pode receber um plano agora (arquivado, inativo ou cancelado).",
    );
  });

  it("encerrar antes do início: mensagem própria no campo endsOn", async () => {
    rpcError("invalid_subscription");
    expect((await ALL.endSubscription()).fieldErrors).toEqual({
      endsOn: ["O último dia não pode ser antes do início do plano."],
    });
  });

  it("encerrar numa tela antiga: outra pessoa já encerrou, e a data dela não muda", async () => {
    // A RPC aceita antecipar o fim de quem já tem um: a recusa é daqui.
    mocks.scope.endsOn = "2027-01-31";
    expect(await ALL.endSubscription()).toEqual({
      status: "error",
      message: "Este plano do aluno já foi encerrado.",
      values: { endsOn: today() },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("corrigir o último dia: cada recusa do banco no campo endsOn, com a data de volta", async () => {
    for (const [key, message] of [
      [
        "subscription_ended",
        "Escolha um dia antes do último dia marcado. Para o aluno ficar mais tempo no plano, ligue de novo a partir do dia seguinte.",
      ],
      ["invalid_subscription", "O último dia não pode ser antes do início do plano."],
      ["subscription_has_invoices", expect.stringMatching(/mensalidade/)],
    ]) {
      rpcError(String(key));
      expect(await ALL.correctEnd(), String(key)).toEqual({
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { endsOn: [message] },
        values: { endsOn: "2026-12-31" },
      });
    }
    rpcError("subscription_voided");
    expect((await ALL.correctEnd()).message).toBe(
      "Esta ligação com o plano já foi anulada. Atualize a página.",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("anular: motivo aparado na RPC; curto é recusado antes; o do banco também vai para reason", async () => {
    const ok = await actions.voidSubscriptionAction(
      "academia-a",
      SUB_ID,
      "u",
      idle,
      form({ reason: "  Bolsa por engano \n" }),
    );
    expect(ok).toEqual({ status: "success", message: "Ligação anulada." });
    expect(mocks.rpc).toHaveBeenCalledWith("void_subscription", {
      p_subscription_id: SUB_ID,
      p_reason: "Bolsa por engano",
    });
    mocks.rpc.mockClear();
    const reasonError = ["Informe o motivo da anulação (de 3 a 300 caracteres)."];
    const short = await actions.voidSubscriptionAction(
      "academia-a",
      SUB_ID,
      "u",
      idle,
      form({ reason: " ab " }),
    );
    expect(short).toMatchObject({
      fieldErrors: { reason: reasonError },
      values: { reason: " ab " },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    rpcError("reason_required");
    expect(await ALL.voidSubscription()).toMatchObject({
      fieldErrors: { reason: reasonError },
      values: { reason: "Plano errado" },
    });
  });

  it("anular com mensalidade não cancelada, ou de novo: mensagem geral, com o motivo de volta", async () => {
    rpcError("subscription_void_has_invoices");
    expect(await ALL.voidSubscription()).toEqual({
      status: "error",
      message: "Esta ligação já tem mensalidade. Cancele a mensalidade antes de anular a ligação.",
      values: { reason: "Plano errado" },
    });
    rpcError("subscription_voided");
    expect((await ALL.voidSubscription()).message).toBe(
      "Esta ligação com o plano já foi anulada. Atualize a página.",
    );
    // Encerrar uma ligação que outra pessoa acabou de anular.
    expect((await ALL.endSubscription()).message).toBe(
      "Esta ligação com o plano já foi anulada. Atualize a página.",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("motivo curto do estorno é recusado antes; o do banco também vai para reason", async () => {
    const short = await actions.reversePaymentAction(
      "academia-a",
      PAYMENT_ID,
      "u",
      idle,
      form({ reason: "erro" }),
    );
    expect(short.fieldErrors?.reason?.length).toBe(1);
    expect(mocks.rpc).not.toHaveBeenCalled();
    rpcError("payment_reversed");
    expect((await ALL.reverse()).message).toBe("Este pagamento já foi estornado.");
  });

  it("cancelar com pagamento ativo: mensagem geral; erro bruto do sistema nunca sai", async () => {
    rpcError("invoice_has_payments");
    expect((await ALL.cancel()).message).toMatch(/Estorne o pagamento/);
    rpcError('duplicate key value violates unique constraint "invoices_pkey"', "XX000");
    const raw = await ALL.cancel();
    expect(raw.message).toBe("Não foi possível concluir a ação. Tente de novo.");
    expect(JSON.stringify(raw)).not.toContain("invoices_pkey");
  });

  it("cancelar a de quem parou com plano aberto: diz que as próximas ainda saem e leva o aluno para o atalho", async () => {
    expect(await ALL.cancel()).toEqual({ status: "success", message: "Mensalidade cancelada." });
    mocks.scope.openPlan = true;
    expect(await ALL.cancel()).toEqual({
      status: "success",
      message:
        "Mensalidade cancelada. O aluno parou, mas o plano dele continua aberto, e as próximas ainda saem.",
      data: { stopStudentId: mocks.scope.owner },
    });
    // O cancelamento já foi gravado: sem esta leitura, só o atalho falta.
    mocks.scope.openPlan = "down";
    expect(await ALL.cancel()).toEqual({ status: "success", message: "Mensalidade cancelada." });
    mocks.scope.openPlan = false;
  });

  it("vencimento padrão fora de 1 a 31: recusado no campo antes da RPC", async () => {
    for (const defaultDueDay of ["0", "32", "", "dez", "1.5"]) {
      const result = await actions.updateFinanceSettingsAction(
        "academia-a",
        "u",
        idle,
        form({ defaultDueDay }),
      );
      expect(result.fieldErrors?.defaultDueDay).toEqual(["O dia de vencimento vai de 1 a 31."]);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("revalidação com o slug canônico", () => {
  it("pagamento revalida o financeiro, os planos, o início, Ações e a ficha do aluno", async () => {
    await actions.recordPaymentAction(
      "ACADEMIA-A",
      INVOICE_ID,
      "u",
      idle,
      form({ amount: "180", method: "pix" }),
    );
    const paths = mocks.revalidatePath.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/app/academia-a/finance",
        "/app/academia-a/finance/plans",
        "/app/academia-a",
        "/app/academia-a/actions",
        `/app/academia-a/students/${STUDENT_ID}`,
      ]),
    );
    expect(paths.every((p: string) => !p.includes("ACADEMIA-A"))).toBe(true);
  });

  it("anular ou corrigir o fim revalida a ficha, os alunos por plano e a prévia da geração", async () => {
    for (const run of [ALL.voidSubscription, ALL.correctEnd]) {
      mocks.revalidatePath.mockClear();
      await run();
      expect(mocks.revalidatePath.mock.calls.map((c) => c[0])).toEqual(
        expect.arrayContaining([
          `/app/academia-a/students/${STUDENT_ID}`,
          "/app/academia-a/finance/plans",
          "/app/academia-a/finance",
        ]),
      );
    }
  });

  it("nada é revalidado quando a RPC falha", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "invoice_cancelled" } });
    await ALL.pay();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("cada um com a sua conta (Sprint 18a)", () => {
  // Alguém entrou com a própria conta noutra aba: a tela aberta por "u" agora manda com a sessão de "outra".
  const REASON = { reason: "Lançado duas vezes" };
  const LAST_DAY = { endsOn: "2026-12-31" };
  const PLAN = { name: "Adulto", amount: "180,00", description: "3 treinos por semana" };
  const SUBSCRIPTION = {
    ...{ planId: PLAN_ID, startsOn: "2026-12-01", discountKind: "percent", discountPercent: "10" },
    ...{ discountAmount: "", dueDay: "10", notes: "Irmão do Theo" },
  };
  const PAYMENT = { amount: "150,00", paidOn: "2026-12-10", method: "cash", reference: "Recibo 3" };
  const sends = {
    "o pagamento não foi registrado": [
      () => actions.recordPaymentAction("academia-a", INVOICE_ID, "u", idle, form({ ...PAYMENT })),
      PAYMENT,
    ],
    "o pagamento não foi estornado": [
      () => actions.reversePaymentAction("academia-a", PAYMENT_ID, "u", idle, form(REASON)),
      REASON,
    ],
    "a mensalidade não foi cancelada": [
      () => actions.cancelInvoiceAction("academia-a", INVOICE_ID, "u", idle, form(REASON)),
      REASON,
    ],
    "as mensalidades não foram geradas": [
      () =>
        actions.generateInvoicesAction("academia-a", "u", idle, form({ competence: "2026-12" })),
      { competence: "2026-12" },
    ],
    "o plano do aluno não foi salvo": [
      () => actions.subscribeStudentAction("academia-a", STUDENT_ID, "u", idle, form(SUBSCRIPTION)),
      SUBSCRIPTION,
    ],
    "o plano do aluno não foi encerrado": [
      () => actions.endSubscriptionAction("academia-a", SUB_ID, "u", idle, form(LAST_DAY)),
      LAST_DAY,
    ],
    "o último dia do plano não foi corrigido": [
      () => actions.correctSubscriptionEndAction("academia-a", SUB_ID, "u", idle, form(LAST_DAY)),
      LAST_DAY,
    ],
    "a ligação não foi anulada": [
      () => actions.voidSubscriptionAction("academia-a", SUB_ID, "u", idle, form(REASON)),
      REASON,
    ],
    "o plano não foi salvo": [
      () => actions.saveMembershipPlanAction("academia-a", PLAN_ID, "u", idle, form(PLAN)),
      PLAN,
    ],
    "o plano não foi arquivado": [
      () => actions.setPlanArchivedAction("academia-a", PLAN_ID, true, "u", idle),
      undefined,
    ],
    "o plano não foi desarquivado": [
      () => actions.setPlanArchivedAction("academia-a", PLAN_ID, false, "u", idle),
      undefined,
    ],
    "o vencimento padrão não foi salvo": [
      () =>
        actions.updateFinanceSettingsAction("academia-a", "u", idle, form({ defaultDueDay: "5" })),
      { defaultDueDay: "5" },
    ],
  } as const;

  it("recusa a sessão de outra conta, com Entrar de novo e o que foi digitado, sem gravar", async () => {
    mocks.userId = "outra";
    for (const [undone, [send, values]] of Object.entries(sends)) {
      expect(await send(), undone).toEqual({
        status: "error",
        message: `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`,
        code: "session_changed",
        ...(values && { values }),
      });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("o id da tela só recusa: a mesma conta, sem o papel, continua sem permissão", async () => {
    mocks.role = "instructor";
    for (const [send] of Object.values(sends)) {
      expect(await send()).toMatchObject({ status: "error", message: FORBIDDEN });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
