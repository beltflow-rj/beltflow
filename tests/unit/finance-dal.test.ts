import { beforeEach, describe, expect, it, vi } from "vitest";

// DAL do financeiro (src/lib/data/finance.ts) com o cliente do Supabase simulado: cada consulta
// grava os filtros que recebeu e devolve as linhas do teste. Confere o filtro de academia, a
// situação "vencida" calculada no fuso da academia, a busca, o mapeamento para camelCase e o
// escopo das Server Actions.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const STUDENT = "44444444-0000-4000-8000-000000000001";

type Call = [string, ...unknown[]];
type Result = { data: unknown; error: unknown; count?: number | null };

const mocks = vi.hoisted(() => ({
  queries: [] as { table: string; calls: Call[] }[],
  /** Resposta por tabela (ou "rpc:<nome>"). */
  results: {} as Record<string, Result>,
}));

function builder(table: string) {
  const entry = { table, calls: [] as Call[] };
  mocks.queries.push(entry);
  const result = () => mocks.results[table] ?? { data: [], error: null, count: 0 };
  const proxy: Record<string, unknown> = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "then") {
          return (resolve: (v: Result) => void) => resolve(result());
        }
        if (prop === "maybeSingle") {
          return () => {
            entry.calls.push(["maybeSingle"]);
            const r = result();
            return Promise.resolve({
              ...r,
              data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
            });
          };
        }
        return (...args: unknown[]) => {
          entry.calls.push([prop, ...args]);
          return proxy;
        };
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => builder(table),
    rpc: (fn: string, args: unknown) => {
      mocks.queries.push({ table: `rpc:${fn}`, calls: [["rpc", args]] });
      return Promise.resolve(mocks.results[`rpc:${fn}`] ?? { data: [], error: null });
    },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({
    timezone: "America/Sao_Paulo",
    phone: null,
    city: null,
    state: null,
  }),
}));

const dal = await import("@/lib/data/finance");
const { todayIn, addDaysIso } = await import("@/lib/classes/domain");
const today = todayIn("America/Sao_Paulo");
const thisMonth = `${today.slice(0, 7)}-01`;

const calls = (table: string) => mocks.queries.filter((q) => q.table === table);

function invoiceRow(over: Record<string, unknown> = {}) {
  return {
    id: "77777777-0000-4000-8000-000000000001",
    student_id: STUDENT,
    plan_id: "55555555-0000-4000-8000-000000000001",
    competence: thisMonth,
    due_on: addDaysIso(today, -1),
    base_amount_cents: 18000,
    discount_cents: 1800,
    amount_cents: 16200,
    paid_cents: 5000,
    status: "partial",
    cancel_reason: null,
    cancelled_at: null,
    students: { full_name: "Ana", registration_number: 3, status: "active", archived_at: null },
    membership_plans: { name: "Adulto" },
    ...over,
  };
}

beforeEach(() => {
  mocks.queries.length = 0;
  mocks.results = { academy_settings: { data: [{ default_due_day: 5 }], error: null } };
});

describe("getFinanceSettings", () => {
  it("vencimento padrão, hoje e competências no fuso da academia", async () => {
    const s = await dal.getFinanceSettings(ACADEMY);
    expect(s).toMatchObject({ defaultDueDay: 5, timezone: "America/Sao_Paulo", today });
    expect(s.currentCompetence).toBe(thisMonth);
    expect(s.maxCompetence > s.currentCompetence).toBe(true);
    expect(calls("academy_settings")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
  });
  it("sem configuração: dia 10", async () => {
    mocks.results.academy_settings = { data: null, error: null };
    expect((await dal.getFinanceSettings(ACADEMY)).defaultDueDay).toBe(10);
  });
});

describe("getFinanceSummary", () => {
  it("chama finance_summary com a academia e o mês; números e taxa em number", async () => {
    mocks.results["rpc:finance_summary"] = {
      data: [
        {
          expected_cents: 36000,
          received_cents: 18000,
          open_cents: 18000,
          overdue_cents: 18000,
          invoices_count: 2,
          paid_count: 1,
          partial_count: 0,
          open_count: 1,
          overdue_count: 1,
          cancelled_count: 0,
          delinquency_rate: 50.0,
        },
      ],
      error: null,
    };
    const summary = await dal.getFinanceSummary(ACADEMY, "2026-11-01");
    expect(calls("rpc:finance_summary")[0]?.calls[0]).toEqual([
      "rpc",
      { p_academy_id: ACADEMY, p_competence: "2026-11-01" },
    ]);
    expect(summary).toMatchObject({
      competence: "2026-11-01",
      expectedCents: 36000,
      overdueCount: 1,
      delinquencyRate: 50,
    });
  });
  it("sem nada vencido a taxa é null; mês inválido nem chega ao banco", async () => {
    mocks.results["rpc:finance_summary"] = {
      data: [{ delinquency_rate: null, expected_cents: 0 }],
      error: null,
    };
    expect((await dal.getFinanceSummary(ACADEMY)).delinquencyRate).toBeNull();
    await expect(dal.getFinanceSummary(ACADEMY, "2026-11-15")).rejects.toThrow();
  });
  it("erro do banco vira mensagem própria, sem o texto bruto", async () => {
    mocks.results["rpc:finance_summary"] = { data: null, error: { message: "forbidden" } };
    await expect(dal.getFinanceSummary(ACADEMY)).rejects.toThrow(
      "Falha ao carregar o resumo do financeiro.",
    );
  });
});

describe("listInvoices", () => {
  it("mapeia e calcula vencida e saldo; filtra a academia e o mês", async () => {
    mocks.results.invoices = { data: [invoiceRow()], error: null, count: 1 };
    const list = await dal.listInvoices(ACADEMY);
    expect(list.competence).toBe(thisMonth);
    expect(list.items[0]).toMatchObject({
      studentName: "Ana",
      planName: "Adulto",
      amountCents: 16200,
      paidCents: 5000,
      balanceCents: 11200,
      status: "partial",
      displayStatus: "overdue",
      overdue: true,
    });
    const q = calls("invoices")[0]?.calls ?? [];
    expect(q).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(q).toContainEqual(["eq", "competence", thisMonth]);
  });

  it("filtro 'overdue': em aberto ou parcial com vencimento antes de hoje", async () => {
    await dal.listInvoices(ACADEMY, { filter: "overdue" });
    const q = calls("invoices")[0]?.calls ?? [];
    expect(q).toContainEqual(["in", "status", ["open", "partial"]]);
    expect(q).toContainEqual(["lt", "due_on", today]);
  });

  it("filtros 'pending' e 'paid'", async () => {
    await dal.listInvoices(ACADEMY, { filter: "pending" });
    await dal.listInvoices(ACADEMY, { filter: "paid" });
    const [pending, paid] = calls("invoices");
    expect(pending?.calls).toContainEqual(["in", "status", ["open", "partial"]]);
    expect(pending?.calls.some((c) => c[0] === "lt")).toBe(false);
    expect(paid?.calls).toContainEqual(["eq", "status", "paid"]);
  });

  it("busca por nome sem acento e por matrícula; busca de uma letra não consulta", async () => {
    await dal.listInvoices(ACADEMY, { q: "Jóse" });
    expect(calls("invoices")[0]?.calls).toContainEqual(["ilike", "students.search_name", "%jose%"]);
    await dal.listInvoices(ACADEMY, { q: "12" });
    expect(calls("invoices")[1]?.calls).toContainEqual([
      "or",
      "search_name.ilike.%12%,registration_number.eq.12",
      { referencedTable: "students" },
    ]);
    mocks.queries.length = 0;
    expect((await dal.listInvoices(ACADEMY, { q: "a" })).items).toEqual([]);
    expect((await dal.listInvoices(ACADEMY, { competence: "2026-12-15" })).items).toEqual([]);
    expect(calls("invoices")).toHaveLength(0);
  });
});

describe("listPlans", () => {
  it("separa ativos e arquivados e conta os alunos ligados", async () => {
    mocks.results.membership_plans = {
      data: [
        { id: "p1", name: "Kids", amount_cents: 15000, description: null, archived_at: null },
        {
          id: "p2",
          name: "Antigo",
          amount_cents: 9000,
          description: "x",
          archived_at: "2026-01-01",
        },
        { id: "p3", name: "Adulto", amount_cents: 18000, description: null, archived_at: null },
      ],
      error: null,
      count: 3,
    };
    mocks.results.student_subscriptions = {
      data: [
        { id: "s1", plan_id: "p1" },
        { id: "s2", plan_id: "p1" },
        { id: "s3", plan_id: "p3" },
      ],
      error: null,
      count: 3,
    };
    const plans = await dal.listPlans(ACADEMY);
    expect(plans.active.map((p) => [p.name, p.activeSubscriptions])).toEqual([
      ["Adulto", 1],
      ["Kids", 2],
    ]);
    expect(plans.archived).toMatchObject([{ id: "p2", archived: true, activeSubscriptions: 0 }]);
    expect(calls("student_subscriptions")[0]?.calls).toContainEqual(["is", "ends_on", null]);
  });
});

describe("mapSubscriptionRow", () => {
  it("desconto e valor da próxima mensalidade; vencimento padrão quando o do aluno é nulo", () => {
    const row = {
      id: "s1",
      plan_id: "p1",
      starts_on: "2026-01-01",
      ends_on: null,
      discount_kind: "percent" as const,
      discount_value: 15,
      due_day: null,
      notes: null,
      created_at: "2026-01-01T00:00:00Z",
      membership_plans: { name: "Adulto", amount_cents: 18050, archived_at: null },
    };
    expect(dal.mapSubscriptionRow(row, 5)).toMatchObject({
      discountCents: 2708, // 18050 × 15% = 2707,5 → meio para cima, como private.discount_cents
      expectedAmountCents: 15342,
      dueDay: null,
      effectiveDueDay: 5,
    });
    expect(
      dal.mapSubscriptionRow(
        { ...row, discount_kind: "scholarship", discount_value: null, due_day: 31 },
        5,
      ),
    ).toMatchObject({ expectedAmountCents: 0, effectiveDueDay: 31 });
  });
});

describe("getStudentFinance", () => {
  it("aluno de outra academia (ou id inválido): null", async () => {
    mocks.results.students = { data: null, error: null };
    expect(await dal.getStudentFinance(ACADEMY, STUDENT)).toBeNull();
    expect(await dal.getStudentFinance(ACADEMY, "x")).toBeNull();
  });

  it("plano atual, histórico, pagamentos com nomes e saldo devedor", async () => {
    mocks.results.students = { data: [{ status: "inactive", archived_at: null }], error: null };
    const plan = { name: "Adulto", amount_cents: 18000, archived_at: null };
    mocks.results.student_subscriptions = {
      data: [
        {
          id: "s2",
          plan_id: "p1",
          starts_on: "2026-06-01",
          ends_on: null,
          discount_kind: "none",
          discount_value: null,
          due_day: null,
          notes: null,
          created_at: "x",
          membership_plans: plan,
        },
        {
          id: "s1",
          plan_id: "p1",
          starts_on: "2026-01-01",
          ends_on: "2026-05-31",
          discount_kind: "fixed",
          discount_value: 3000,
          due_day: 15,
          notes: null,
          created_at: "x",
          membership_plans: plan,
        },
      ],
      error: null,
    };
    const recorder = "aaaaaaaa-0000-4000-8000-000000000001";
    mocks.results.invoices = {
      data: [
        {
          ...invoiceRow(),
          payments: [
            {
              id: "pay1",
              amount_cents: 5000,
              paid_on: "2026-12-02",
              method: "pix",
              reference: null,
              recorded_by: recorder,
              recorded_at: "2026-12-02T10:00:00Z",
              reversed_by: null,
              reversed_at: null,
              reversal_reason: null,
            },
          ],
        },
      ],
      error: null,
    };
    mocks.results.profiles = { data: [{ id: recorder, full_name: "Fin" }], error: null };
    const f = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(f?.current?.id).toBe("s2");
    expect(f?.history.map((s) => s.id)).toEqual(["s1"]);
    expect(f?.invoices[0]?.payments[0]).toMatchObject({
      recordedByName: "Fin",
      reversed: false,
      method: "pix",
    });
    // A terceira consulta de invoices (saldo) devolve a mesma linha: 16200 − 5000, já vencida.
    expect(f?.pendingCents).toBe(11200);
    expect(f?.overdueCents).toBe(11200);
    expect(f?.inactiveWithOpenSubscription).toBe(true);
    for (const q of [...calls("invoices"), ...calls("student_subscriptions")]) {
      expect(q.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
      expect(q.calls).toContainEqual(["eq", "student_id", STUDENT]);
    }
  });
});

describe("previewInvoiceGeneration", () => {
  it("lê assinaturas e mensalidades da academia e conta pela regra da RPC", async () => {
    mocks.results.student_subscriptions = {
      data: [
        {
          id: "s1",
          student_id: "a1",
          starts_on: "2026-01-01",
          ends_on: null,
          discount_kind: "none",
          discount_value: null,
          membership_plans: { amount_cents: 18000 },
          students: { archived_at: null },
        },
        {
          id: "s2",
          student_id: "a2",
          starts_on: "2026-01-01",
          ends_on: null,
          discount_kind: "none",
          discount_value: null,
          membership_plans: { amount_cents: 18000 },
          students: { archived_at: null },
        },
      ],
      error: null,
      count: 2,
    };
    mocks.results.invoices = {
      data: [{ id: "i1", subscription_id: "s2", student_id: "a2", status: "open" }],
      error: null,
      count: 1,
    };
    expect(await dal.previewInvoiceGeneration(ACADEMY, "2026-12-01")).toEqual({
      competence: "2026-12-01",
      toCreate: 1,
      alreadyGenerated: 1,
      zeroAmount: 0,
    });
    expect(calls("student_subscriptions")[0]?.calls).toContainEqual([
      "lte",
      "starts_on",
      "2026-12-31",
    ]);
    expect(calls("invoices")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
    await expect(dal.previewInvoiceGeneration(ACADEMY, "2026-12")).rejects.toThrow();
  });
});

describe("escopo para as Server Actions", () => {
  it("id inválido não consulta; fora da academia devolve null/false", async () => {
    expect(await dal.planInAcademy(ACADEMY, "x")).toBe(false);
    expect(await dal.invoiceStudentId(ACADEMY, "x")).toBeNull();
    expect(mocks.queries).toHaveLength(0);
    mocks.results.invoices = { data: null, error: null };
    expect(await dal.invoiceStudentId(ACADEMY, "77777777-0000-4000-8000-000000000001")).toBeNull();
    expect(calls("invoices")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
  });
  it("pagamento: aluno pela mensalidade", async () => {
    mocks.results.payments = { data: [{ invoices: { student_id: STUDENT } }], error: null };
    expect(await dal.paymentStudentId(ACADEMY, "88888888-0000-4000-8000-000000000001")).toBe(
      STUDENT,
    );
    expect(calls("payments")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
  });
});
