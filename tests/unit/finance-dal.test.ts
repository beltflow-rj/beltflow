import { beforeEach, describe, expect, it, vi } from "vitest";

// DAL do financeiro (src/lib/data/finance.ts) com o cliente do Supabase simulado: cada consulta
// grava os filtros que recebeu e devolve as linhas do teste. Confere o filtro de academia, a
// situação "vencida" calculada no fuso da academia, a busca, o mapeamento para camelCase e o
// escopo das Server Actions.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const STUDENT = "44444444-0000-4000-8000-000000000001";

type Call = [string, ...unknown[]];
type Result = { data: unknown; error: unknown; count?: number | null };
/** A resposta de uma tabela, fixa ou conforme os filtros (duas consultas da mesma tabela). */
type Answer = Result | ((calls: Call[]) => Result);

const mocks = vi.hoisted(() => ({
  queries: [] as { table: string; calls: Call[] }[],
  /** Resposta por tabela (ou "rpc:<nome>"). */
  results: {} as Record<string, Answer>,
}));

function builder(table: string) {
  const entry = { table, calls: [] as Call[] };
  mocks.queries.push(entry);
  const result = (): Result => {
    const answer = mocks.results[table] ?? { data: [], error: null, count: 0 };
    return typeof answer === "function" ? answer(entry.calls) : answer;
  };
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

/** Uma linha de payment_people. */
const person = (user_id: string, full_name: string) => ({
  user_id,
  full_name,
  role: "financial",
  removed: false,
  email: null,
});

/** Ligação do aluno com um plano como o banco devolve: aberta e não anulada. */
function subscriptionRow(over: Record<string, unknown> = {}) {
  return {
    id: "s1",
    plan_id: "p1",
    starts_on: "2026-06-01",
    ends_on: null,
    discount_kind: "none" as const,
    discount_value: null,
    due_day: null,
    notes: null,
    created_at: "2026-06-01T12:00:00Z",
    voided_at: null,
    voided_by: null,
    void_reason: null,
    membership_plans: { name: "Adulto", amount_cents: 18000, archived_at: null },
    ...over,
  };
}

function invoiceRow(over: Record<string, unknown> = {}) {
  return {
    id: "77777777-0000-4000-8000-000000000001",
    student_id: STUDENT,
    subscription_id: "s2",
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
    payments: [],
    ...over,
  };
}

/** O aluno com as mudanças de status dele, em qualquer ordem. */
const studentRow = (over: Record<string, unknown> = {}) => ({
  status: "active",
  archived_at: null,
  student_status_events: [],
  ...over,
});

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

  it("a data do último pagamento não estornado", async () => {
    const paid_on = (day: string) => ({ paid_on: day });
    mocks.results.invoices = {
      data: [
        invoiceRow({
          payments: [paid_on("2026-12-10"), paid_on("2026-12-12"), paid_on("2026-11-30")],
        }),
        invoiceRow({ id: "sem" }),
      ],
      error: null,
      count: 2,
    };
    const { items } = await dal.listInvoices(ACADEMY);
    expect(items.map((i) => i.lastPaidOn)).toEqual(["2026-12-12", null]);
    expect(calls("invoices")[0]?.calls).toContainEqual(["is", "payments.reversed_at", null]);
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

  it("filtro 'due_soon': de hoje a 7 dias, de qualquer mês, e só ele lê o contato", async () => {
    const guardians = {
      is_legal_guardian: true,
      linked_at: "2026-12-01T10:00:00Z",
      guardians: { id: "g", full_name: "Carla", phone: "+5521977776666", contact_opt_out: false },
    };
    const base = invoiceRow({ due_on: addDaysIso(today, 7) });
    mocks.results.invoices = {
      data: [
        {
          ...base,
          students: {
            ...base.students,
            ...{ birth_date: addDaysIso(today, -3000), phone: null, contact_opt_out: false },
            student_guardians: [guardians],
          },
        },
      ],
      error: null,
      count: 1,
    };
    const { items, stopped } = await dal.listInvoices(ACADEMY, {
      filter: "due_soon",
      competence: "2020-01-01",
    });
    expect(items[0]).toMatchObject({ contact: { target: "guardian", name: "Carla" } });
    expect(stopped).toBeNull();
    const q = calls("invoices")[0]?.calls ?? [];
    expect(q).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(q).toContainEqual(["in", "status", ["open", "partial"]]);
    expect(q).toContainEqual(["gte", "due_on", today]);
    expect(q).toContainEqual(["lte", "due_on", addDaysIso(today, 7)]);
    expect(q.some(([, column]) => column === "competence")).toBe(false);

    await dal.listInvoices(ACADEMY, { filter: "pending" });
    expect(JSON.stringify(calls("invoices")[1]?.calls)).not.toContain("phone");
  });

  /** Theo, filho de Ana Lima (legal) e Beto Conceição; Bia Lima, adulta. */
  const family = () => {
    const guardian = (full_name: string, is_legal_guardian: boolean) => ({
      is_legal_guardian,
      guardians: { full_name },
    });
    const row = (id: string, full_name: string, n: number, guardians: object[]) => {
      const base = invoiceRow({ id });
      const students = { ...base.students, full_name, registration_number: n };
      return { ...base, students: { ...students, student_guardians: guardians } };
    };
    mocks.results.invoices = {
      data: [
        row("theo", "Theo Martins", 7, [
          guardian("Beto Conceição", false),
          guardian("Ana Lima", true),
        ]),
        row("bia", "Bia Lima", 12, []),
      ],
      error: null,
      count: 2,
    };
  };
  const found = async (q: string) => (await dal.listInvoices(ACADEMY, { q })).items;

  it("a busca acha pelo aluno, pelo responsável, sem acento, e pela matrícula", async () => {
    family();
    expect((await found("lima")).map((i) => i.id)).toEqual(["bia", "theo"]);
    expect((await found("CONCEICAO beto")).map((i) => i.id)).toEqual(["theo"]);
    expect((await found("martins theo")).map((i) => i.id)).toEqual(["theo"]);
    expect((await found("0012")).map((i) => i.id)).toEqual(["bia"]);
    // As palavras têm de ser da mesma pessoa.
    expect(await found("ana conceicao")).toEqual([]);
  });

  it("achada pelo responsável, a linha diz quem são, o legal primeiro; pelo aluno, não", async () => {
    family();
    expect((await found("beto"))[0]?.foundByGuardians).toEqual(["Ana Lima", "Beto Conceição"]);
    expect((await found("theo"))[0]?.foundByGuardians).toBeUndefined();
  });

  it("o que foi digitado não vai na consulta, e sem busca os responsáveis não são lidos", async () => {
    family();
    await found("beto");
    await dal.listInvoices(ACADEMY);
    const [searched, all] = calls("invoices").map((q) => JSON.stringify(q.calls));
    expect(searched).toContain("student_guardians(");
    expect(searched).not.toContain("beto");
    expect(searched).toContain(ACADEMY);
    expect(all).not.toContain("guardians");
  });

  it("busca de uma letra não consulta, nem mês inválido", async () => {
    mocks.queries.length = 0;
    expect(await found("a")).toEqual([]);
    expect((await dal.listInvoices(ACADEMY, { competence: "2026-12-15" })).items).toEqual([]);
    expect(calls("invoices")).toHaveLength(0);
  });
});

describe("listStoppedOwing", () => {
  it("lê todas as páginas, e o mês inválido nem consulta", async () => {
    const row = (n: number) => ({
      ...{ id: `i${n}`, status: "open", amount_cents: 18000, paid_cents: 0 },
      students: {
        ...{ id: `s${n}`, full_name: `Aluno ${String(n).padStart(4, "0")}` },
        ...{ status: "inactive", archived_at: null },
      },
    });
    const all = Array.from({ length: 1003 }, (_, n) => row(n));
    mocks.results.invoices = (sent) => {
      const [, from, to] = sent.find(([op]) => op === "range") as [string, number, number];
      return { data: all.slice(from, to + 1), error: null, count: all.length };
    };
    const stopped = await dal.listStoppedOwing(ACADEMY, thisMonth);
    expect(stopped).toHaveLength(1003);
    expect(stopped.at(-1)).toEqual({
      ...{ id: "s1002", name: "Aluno 1002", status: "inactive", archived: false },
      balanceCents: 18000,
    });
    expect(calls("invoices")).toHaveLength(2);
    expect(await dal.listStoppedOwing(ACADEMY, "2026-12-15")).toEqual([]);
    expect(calls("invoices")).toHaveLength(2);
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
    // Aluno com a ligação anulada não prende o plano (set_plan_archived também não conta).
    expect(calls("student_subscriptions")[0]?.calls).toContainEqual(["is", "voided_at", null]);
  });

  it("um plano (getPlan) conta pela mesma regra: ligação aberta e não anulada", async () => {
    mocks.results.membership_plans = {
      data: [
        {
          id: "p1",
          name: "Kids",
          amount_cents: 15000,
          description: null,
          archived_at: null,
          updated_at: "2026-12-01T10:00:00.123456+00:00",
        },
      ],
      error: null,
    };
    mocks.results.student_subscriptions = { data: null, error: null, count: 2 };
    const plan = await dal.getPlan(ACADEMY, "55555555-0000-4000-8000-000000000001");
    // A data vai como texto: passar por Date perderia os microssegundos, e a tela pareceria velha.
    expect(plan).toMatchObject({
      name: "Kids",
      updatedAt: "2026-12-01T10:00:00.123456+00:00",
      activeSubscriptions: 2,
    });
    const q = calls("student_subscriptions")[0]?.calls ?? [];
    expect(q).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(q).toContainEqual(["is", "ends_on", null]);
    expect(q).toContainEqual(["is", "voided_at", null]);
  });
});

describe("mapSubscriptionRow", () => {
  it("desconto e valor da próxima mensalidade; vencimento padrão quando o do aluno é nulo", () => {
    const row = {
      ...subscriptionRow(),
      discount_kind: "percent" as const,
      discount_value: 15,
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

  it("anulação e meses com mensalidade: vazios quando não há; nome e meses só da própria ligação", () => {
    expect(dal.mapSubscriptionRow(subscriptionRow(), 5)).toMatchObject({
      voidedAt: null,
      voidReason: null,
      voidedByName: null,
      billedCompetences: [],
      cancelledCompetences: [],
    });
    const voided = subscriptionRow({
      voided_at: "2026-06-02T10:00:00Z",
      voided_by: "u1",
      void_reason: "Plano errado",
    });
    const billed = new Map([["s9", ["2026-06-01"]]]);
    const cancelled = new Map([["s1", ["2026-07-01"]]]);
    expect(
      dal.mapSubscriptionRow(voided, 5, new Map([["u1", "Fin"]]), billed, cancelled),
    ).toMatchObject({
      voidedAt: "2026-06-02T10:00:00Z",
      voidReason: "Plano errado",
      voidedByName: "Fin",
      billedCompetences: [],
      cancelledCompetences: ["2026-07-01"],
    });
    // Quem anulou saiu da academia: sem nome (a tela mostra "conta removida").
    expect(dal.mapSubscriptionRow(voided, 5).voidedByName).toBeNull();
  });
});

describe("getStudentFinance", () => {
  it("aluno de outra academia (ou id inválido): null", async () => {
    mocks.results.students = { data: null, error: null };
    expect(await dal.getStudentFinance(ACADEMY, STUDENT)).toBeNull();
    expect(await dal.getStudentFinance(ACADEMY, "x")).toBeNull();
  });

  it("plano atual, histórico, pagamentos com nomes e saldo devedor", async () => {
    mocks.results.students = { data: [studentRow({ status: "inactive" })], error: null };
    mocks.results.student_subscriptions = {
      data: [
        subscriptionRow({ id: "s2" }),
        subscriptionRow({
          id: "s1",
          starts_on: "2026-01-01",
          ends_on: "2026-05-31",
          discount_kind: "fixed",
          discount_value: 3000,
          due_day: 15,
        }),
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
    mocks.results["rpc:payment_people"] = {
      data: [person(recorder, "Fin")],
      error: null,
    };
    const f = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(f?.current?.id).toBe("s2");
    expect(f?.history.map((s) => s.id)).toEqual(["s1"]);
    expect(f?.invoices[0]?.payments[0]).toMatchObject({
      recordedByName: "Fin (financeiro)",
      reversed: false,
      method: "pix",
    });
    // A terceira consulta de invoices (saldo) devolve a mesma linha: 16200 − 5000, já vencida.
    expect(f?.pendingCents).toBe(11200);
    expect(f?.overdueCents).toBe(11200);
    for (const q of [...calls("invoices"), ...calls("student_subscriptions")]) {
      expect(q.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
      expect(q.calls).toContainEqual(["eq", "student_id", STUDENT]);
    }
  });

  // "Registrado por , 24/12/2026": a conta existe, só não tem nome. A removida continua null.
  it("pagamento de quem não tem nome: diz isso; conta removida continua sem nome", async () => {
    const unnamed = "aaaaaaaa-0000-4000-8000-000000000003";
    const removed = "aaaaaaaa-0000-4000-8000-000000000004";
    const payment = {
      id: "pay1",
      amount_cents: 5000,
      paid_on: "2026-12-02",
      method: "pix",
      reference: null,
      recorded_by: unnamed,
      recorded_at: "2026-12-02T10:00:00Z",
      reversed_by: removed,
      reversed_at: "2026-12-03T10:00:00Z",
      reversal_reason: "Engano",
    };
    mocks.results.students = { data: [studentRow()], error: null };
    mocks.results.invoices = { data: [{ ...invoiceRow(), payments: [payment] }], error: null };
    mocks.results["rpc:payment_people"] = {
      data: [person(unnamed, "")],
      error: null,
    };
    const f = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(f?.invoices[0]?.payments[0]).toMatchObject({
      recordedByName: "Pessoa sem nome (financeiro)",
      reversedByName: null,
    });
  });

  it("ligação anulada não é o plano atual, mesmo sem fim: vai para o histórico, com motivo e autor", async () => {
    const voider = "aaaaaaaa-0000-4000-8000-000000000002";
    mocks.results.students = { data: [studentRow({ status: "inactive" })], error: null };
    const voided = subscriptionRow({
      id: "wrong",
      voided_at: "2026-06-02T10:00:00Z",
      voided_by: voider,
      void_reason: "Bolsa por engano",
    });
    mocks.results.student_subscriptions = { data: [voided], error: null };
    mocks.results["rpc:payment_people"] = {
      data: [person(voider, "Dona Ana")],
      error: null,
    };
    const alone = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(alone?.current).toBeNull();
    expect(alone?.history).toMatchObject([
      {
        id: "wrong",
        endsOn: null,
        voidReason: "Bolsa por engano",
        voidedByName: "Dona Ana (financeiro)",
      },
    ]);

    // A certa entrou no mesmo dia: ela é a atual, venha antes ou depois da anulada.
    for (const rows of [
      [subscriptionRow({ id: "right" }), voided],
      [voided, subscriptionRow({ id: "right" })],
    ]) {
      mocks.results.student_subscriptions = { data: rows, error: null };
      const both = await dal.getStudentFinance(ACADEMY, STUDENT);
      expect(both?.current?.id).toBe("right");
      expect(both?.history.map((s) => s.id)).toEqual(["wrong"]);
    }
  });

  it("cada ligação sabe os meses que valem e os cancelados, sem corte, e só o que falta pagar entra nos totais", async () => {
    mocks.results.students = { data: [studentRow()], error: null };
    mocks.results.student_subscriptions = {
      data: [
        subscriptionRow({ id: "s2" }),
        subscriptionRow({ id: "s1", starts_on: "2026-01-01", ends_on: "2026-05-31" }),
        subscriptionRow({ id: "s0", starts_on: "2025-01-01", ends_on: "2025-12-31" }),
      ],
      error: null,
    };
    const all = [
      invoiceRow({
        id: "i0",
        subscription_id: "s0",
        competence: "2025-03-01",
        status: "cancelled",
      }),
      invoiceRow({ id: "i1", subscription_id: "s1", competence: "2026-01-01", status: "paid" }),
      invoiceRow({ id: "i2", subscription_id: "s1", competence: "2026-02-01" }),
      invoiceRow({
        id: "i3",
        subscription_id: "s2",
        competence: "2026-06-01",
        due_on: today,
        paid_cents: 0,
        status: "open",
      }),
    ];
    // A lista da ficha tem limite: uma cancelada antiga só aparece na consulta de todas.
    mocks.results.invoices = (c) => ({
      data: c.some(([method]) => method === "limit")
        ? [invoiceRow({ id: "i4", subscription_id: "s0", status: "cancelled", paid_cents: 0 })]
        : all,
      error: null,
    });
    const f = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(f?.invoices).toMatchObject([{ id: "i4", subscriptionId: "s0", status: "cancelled" }]);
    expect(f?.current?.billedCompetences).toEqual(["2026-06-01"]);
    expect(f?.current?.cancelledCompetences).toEqual([]);
    expect(f?.history.map((s) => [s.id, s.billedCompetences, s.cancelledCompetences])).toEqual([
      ["s1", ["2026-01-01", "2026-02-01"], []],
      ["s0", [], ["2025-03-01"]],
    ]);
    // Falta 11200 da parcial, vencida, e 16200 da que vence hoje.
    expect(f?.pendingCents).toBe(27400);
    expect(f?.overdueCents).toBe(11200);
    const q = calls("invoices").find((i) => !i.calls.some(([method]) => method === "limit"));
    expect(JSON.stringify(q?.calls)).not.toContain("cancelled");
    expect(q?.calls).toContainEqual(["order", "competence"]);
  });
});

// Saber se ele já estava parado é o que separa a mensalidade a cancelar da dívida de quem treinou.
describe("a mensalidade saiu com o aluno treinando ou já parado", () => {
  const LEFT = "2026-12-10T12:00:00+00:00";
  const changes = [
    { from_status: "active", changed_at: LEFT },
    { from_status: null, changed_at: "2026-01-05T12:00:00+00:00" },
  ];
  const generated = (id: string, competence: string, generated_at: string) =>
    invoiceRow({ id, competence, generated_at, status: "open", paid_cents: 0 });

  it("na ficha: antes ou depois da mudança de status", async () => {
    mocks.results.students = {
      data: [studentRow({ status: "on_leave", student_status_events: changes })],
      error: null,
    };
    mocks.results.invoices = {
      data: [
        generated("after", "2026-12-01", "2026-12-10T12:00:01+00:00"),
        generated("before", "2026-11-01", "2026-12-10T11:59:59+00:00"),
      ],
      error: null,
    };
    const f = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(f?.invoices.map((i) => [i.id, i.billedAway])).toEqual([
      ["after", true],
      ["before", false],
    ]);
    // Voltou a treinar: a que saiu no meio saiu com ele parado, e a de depois não.
    const back = { from_status: "on_leave", changed_at: "2026-12-20T12:00:00+00:00" };
    mocks.results.students = {
      data: [studentRow({ student_status_events: [back, ...changes] })],
      error: null,
    };
    mocks.results.invoices = {
      data: [
        generated("after", "2026-12-01", "2026-12-21T12:00:00+00:00"),
        generated("away", "2026-11-01", "2026-12-15T12:00:00+00:00"),
        generated("before", "2026-10-01", "2026-12-05T12:00:00+00:00"),
      ],
      error: null,
    };
    const again = await dal.getStudentFinance(ACADEMY, STUDENT);
    expect(again?.invoices.map((i) => [i.id, i.billedAway])).toEqual([
      ["after", false],
      ["away", true],
      ["before", false],
    ]);
  });

  it("no cartão: o nome de quem falta cancelar, e só dele", async () => {
    const people = ["left", "trained"];
    mocks.results.student_subscriptions = {
      data: people.map((id) => ({
        ...subscriptionRow({ id }),
        student_id: `a-${id}`,
        students: { full_name: id, status: "on_leave", archived_at: null },
      })),
      error: null,
      count: 2,
    };
    const students = { status: "on_leave", student_status_events: changes };
    mocks.results.invoices = (c) => ({
      data: people.map((id) => ({
        ...{ id, student_id: `a-${id}`, subscription_id: id, status: "open" },
        ...(c.some(([method]) => method === "neq")
          ? { competence: "2026-12-01", generated_at: "2026-12-01T12:00:00+00:00", students }
          : {
              generated_at:
                id === "left" ? "2026-12-15T12:00:00+00:00" : "2026-12-05T12:00:00+00:00",
            }),
      })),
      error: null,
      count: 2,
    });
    const { toCancel, alreadyGenerated } = await dal.previewInvoiceGeneration(
      ACADEMY,
      "2026-11-01",
    );
    expect(alreadyGenerated).toBe(2);
    expect(toCancel).toEqual([{ id: "a-left", name: "left", status: "on_leave" }]);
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
          due_day: null,
          discount_kind: "none",
          discount_value: null,
          voided_at: null,
          membership_plans: { amount_cents: 18000 },
          students: { full_name: "Ana Fictícia", status: "inactive", archived_at: null },
        },
        {
          id: "s2",
          student_id: "a2",
          starts_on: "2026-01-01",
          ends_on: null,
          due_day: null,
          discount_kind: "none",
          discount_value: null,
          voided_at: null,
          membership_plans: { amount_cents: 18000 },
          students: { full_name: "Ana Fictícia", status: "inactive", archived_at: null },
        },
        {
          id: "s3",
          student_id: "a3",
          starts_on: "2026-01-01",
          ends_on: null,
          due_day: null,
          discount_kind: "none",
          discount_value: null,
          voided_at: "2026-12-02T10:00:00Z",
          membership_plans: { amount_cents: 18000 },
          students: { full_name: "Ana Fictícia", status: "inactive", archived_at: null },
        },
      ],
      error: null,
      count: 3,
    };
    mocks.results.invoices = (c) => ({
      data: c.some(([method]) => method === "neq")
        ? []
        : [{ id: "i1", subscription_id: "s2", student_id: "a2", status: "open" }],
      error: null,
      count: null,
    });
    expect(await dal.previewInvoiceGeneration(ACADEMY, "2026-12-01")).toMatchObject({
      competence: "2026-12-01",
      toCreate: 1,
      left: [{ id: "a1", name: "Ana Fictícia", status: "inactive" }],
      cancelled: [],
      alreadyGenerated: 1,
      zeroAmount: 0,
    });
    // A que acabou no mês anterior e a que só começa depois também vêm: elas mudam a saída que a ficha oferece.
    expect(calls("student_subscriptions")[0]?.calls).toContainEqual([
      "or",
      "ends_on.is.null,ends_on.gte.2026-11-01",
    ]);
    expect(JSON.stringify(calls("student_subscriptions")[0]?.calls)).not.toContain('"lte"');
    // Sem ler voided_at, a anulada (s3) contaria como mais uma a gerar.
    expect(String(calls("student_subscriptions")[0]?.calls[0]?.[1])).toContain("voided_at");
    expect(calls("invoices")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
    await expect(dal.previewInvoiceGeneration(ACADEMY, "2026-12")).rejects.toThrow();
  });

  it("quem não está treinando: as mensalidades dos outros meses, e a saída de cada um", async () => {
    const row = (id: string) => ({
      ...subscriptionRow({ id }),
      student_id: `a-${id}`,
      students: { full_name: id, status: "on_leave", archived_at: null },
    });
    const invoice = (id: string, competence: string, status: string) => ({
      ...{ student_id: `a-${id}`, subscription_id: id, competence, status },
    });
    mocks.results.student_subscriptions = {
      data: [row("Ana"), row("Bia"), row("Caio")],
      error: null,
      count: 3,
    };
    mocks.results.invoices = (c) => ({
      data: c.some(([method]) => method === "neq")
        ? [invoice("Bia", "2027-01-01", "open"), invoice("Caio", "2026-11-01", "cancelled")]
        : [],
      error: null,
      count: null,
    });
    const { onLeave } = await dal.previewInvoiceGeneration(ACADEMY, "2026-12-01");
    expect(onLeave.map((s) => [s.name, s.exit])).toEqual([
      ["Ana", "end"],
      ["Bia", "ahead"],
      ["Caio", "notice"],
    ]);
    const nearby = calls("invoices").find((q) => q.calls.some(([method]) => method === "neq"));
    expect(nearby?.calls).toEqual(
      expect.arrayContaining([
        ["eq", "academy_id", ACADEMY],
        ["neq", "competence", "2026-12-01"],
        // Só de quem o cartão cita, e das ligações da prévia: a academia inteira seria uma linha por aluno e por mês.
        ["in", "students.status", ["on_leave", "inactive", "cancelled"]],
        [
          "or",
          "ends_on.is.null,ends_on.gte.2026-11-01",
          { referencedTable: "student_subscriptions" },
        ],
      ]),
    );
    // De todos os meses: um plano cobrado lá atrás não se anula, e a ficha não diria isso.
    expect(nearby?.calls.map(([method]) => method)).not.toContain("gte");
  });
});

describe("contar o total não cruza tabelas", () => {
  // Na academia que acaba de importar a planilha, o cruzamento só para contar levou o Financeiro aos 8 segundos em que o
  // banco corta. Cruzar é preciso só onde a consulta filtra pela outra tabela.
  it("listas longas do Financeiro e a prévia leem o aluno e o plano sem !inner", async () => {
    for (const table of ["invoices", "payments", "students", "student_subscriptions"])
      mocks.results[table] = { data: [], error: null, count: 0 };
    await dal.listInvoices(ACADEMY);
    await dal.listInvoices(ACADEMY, { q: "ana" });
    await dal.listInvoices(ACADEMY, { filter: "due_soon" });
    await dal.listPendingInvoices(ACADEMY);
    await dal.previewInvoiceGeneration(ACADEMY, "2026-12-01");
    const counted = mocks.queries.filter((q) => JSON.stringify(q.calls[0]).includes('"exact"'));
    expect(counted.length).toBeGreaterThanOrEqual(8);
    for (const { table, calls: made } of counted)
      for (const [, embedded] of String(made[0]?.[1]).matchAll(/(\w+)!inner/g))
        expect(
          made.some(
            (call) => JSON.stringify(call.slice(1)).includes(embedded!) && call[0] !== "select",
          ),
          `${table}: ${embedded}!inner sem filtro nele`,
        ).toBe(true);
  });
});

describe("listWithoutPlan", () => {
  const TODAY = "2027-03-01";
  const student = (id: string, full_name: string, over: Record<string, unknown> = {}) => ({
    ...{ id, full_name, status: "active", enrolled_on: "2027-02-01", student_subscriptions: [] },
    ...over,
  });
  const trial = (id: string, full_name: string, enrolled_on: string) =>
    student(id, full_name, { status: "experimental", enrolled_on });
  const list = (competence = "2027-03-01") => dal.listWithoutPlan(ACADEMY, competence, TODAY);

  it("pede ao banco, numa leitura, ativos e experimentais daqui sem ligação que valha do mês em diante", async () => {
    mocks.results.students = {
      data: [
        student("a3", "Zeca"),
        trial("e1", "Duda", "2027-03-01"),
        student("a2", "Bia"),
        student("a1", "Ágata"),
        // As ligações vêm junto, e quem tem uma sai aqui.
        student("a4", "Caio", { student_subscriptions: [{ id: "l1" }] }),
      ],
      error: null,
      count: 5,
    };
    expect(await list()).toEqual({
      active: [
        { id: "a1", name: "Ágata", status: "active" },
        { id: "a2", name: "Bia", status: "active" },
        { id: "a3", name: "Zeca", status: "active" },
      ],
      trial: [{ id: "e1", name: "Duda", status: "experimental", days: 0 }],
    });
    // Só dos alunos e das ligações: presença e observação o financeiro não lê.
    expect(mocks.queries.map((q) => q.table)).toEqual(["students"]);
    const [query] = calls("students");
    expect(query?.calls[0]?.[1]).toBe(
      "id, full_name, status, enrolled_on, student_subscriptions(id)",
    );
    expect(query?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(query?.calls).toContainEqual(["in", "status", ["active", "experimental"]]);
    expect(query?.calls).toContainEqual(["is", "archived_at", null]);
    // Só fica quem não tem nenhuma: a anulada não conta, e a encerrada conta até o mês do último dia.
    // Sem pedir isso ao banco: para contar o total, ele comparava cada aluno com todas as ligações.
    expect(query?.calls).not.toContainEqual(["is", "student_subscriptions", null]);
    expect(query?.calls).toContainEqual(["is", "student_subscriptions.voided_at", null]);
    expect(query?.calls).toContainEqual([
      "or",
      "ends_on.is.null,ends_on.gte.2027-03-01",
      { referencedTable: "student_subscriptions" },
    ]);
    // Plano que começa depois e bolsa contam como ter plano: nada disso entra na conta.
    expect(JSON.stringify(query?.calls)).not.toMatch(/starts_on|discount_kind/);
  });

  it("experimentais: quem entrou há mais tempo vem primeiro e, no mesmo dia, por nome", async () => {
    mocks.results.students = {
      data: [
        trial("e1", "Zeca", "2027-02-15"),
        trial("e2", "Bia", "2027-02-28"),
        trial("e3", "Ágata", "2027-02-15"),
        trial("e4", "Caio", "2026-03-01"),
        // Matrícula marcada para a frente: nunca "há -4 dias".
        trial("e5", "Duda", "2027-03-05"),
      ],
      error: null,
      count: 5,
    };
    expect((await list()).trial.map((s) => [s.name, s.days])).toEqual([
      ["Caio", 365],
      ["Ágata", 14],
      ["Zeca", 14],
      ["Bia", 1],
      ["Duda", 0],
    ]);
  });

  it("lê todas as páginas: academia grande sem plano nenhum não é cortada em mil", async () => {
    const people = Array.from({ length: 1200 }, (_, i) => student(`s${i}`, `Aluno ${i}`));
    mocks.results.students = (c) => {
      const [, from, to] = c.find(([method]) => method === "range") as [string, number, number];
      return { data: people.slice(from, to + 1), error: null, count: people.length };
    };
    expect((await list()).active).toHaveLength(1200);
  });

  it("falha da leitura é erro, nunca 'ninguém sem plano'; mês inválido nem consulta", async () => {
    mocks.results.students = { data: null, error: { message: "tempo esgotado" } };
    await expect(list()).rejects.toThrow("Falha ao conferir os alunos sem plano.");
    mocks.queries.length = 0;
    await expect(list("2027-03")).rejects.toThrow();
    expect(mocks.queries).toEqual([]);
  });
});

describe("listPendingInvoices", () => {
  const guardian = (full_name: string, is_legal_guardian: boolean) => ({
    is_legal_guardian,
    guardians: { full_name },
  });
  const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({
    ...{ id, student_id: `s-${name}`, competence: "2027-03-01", due_on: "2027-03-10" },
    ...{ status: "open", amount_cents: 15000, paid_cents: 0, updated_at: "v1" },
    students: { full_name: name, registration_number: 7, student_guardians: [] },
    ...over,
  });
  const REQUEST = "99999999-0000-4000-8000-000000000001";
  const payment = (id: string, name: string, over: Record<string, unknown> = {}) => ({
    invoices: { student_id: `s-${name}` },
    ...{ id, paid_on: "2027-03-10", amount_cents: 18000, method: "pix", request_id: null },
    ...over,
  });
  /** O que a tela recebe de cada pagamento. */
  const seen = (id: string) => ({
    ...{ id, paidOn: "2027-03-10", amountCents: 18000, method: "pix" },
  });

  it("todas as que faltam receber, de todos os meses: por nome e da mais antiga para a mais nova", async () => {
    mocks.results.invoices = {
      data: [
        row("i1", "Theo", {
          students: {
            ...{ full_name: "Theo", registration_number: 7 },
            student_guardians: [
              guardian("Ana Avó", false),
              guardian("Beto Lima", true),
              guardian("Ágata Lima", true),
            ],
          },
        }),
        row("i2", "Theo", { competence: "2027-02-01", due_on: "2027-02-10" }),
        row("i3", "Ágata", { status: "partial", paid_cents: 5000 }),
      ],
      error: null,
      count: 3,
    };
    mocks.results.payments = {
      data: [payment("p1", "Theo"), payment("p2", "Theo"), payment("p3", "Quem não deve")],
      ...{ error: null, count: 3 },
    };
    const list = await dal.listPendingInvoices(ACADEMY);
    expect(list.map((i) => [i.id, i.balanceCents])).toEqual([
      ["i3", 10000],
      ["i2", 15000],
      ["i1", 15000],
    ]);
    // Os legais primeiro.
    expect(list[2]).toEqual({
      ...{ id: "i1", studentId: "s-Theo", studentName: "Theo", registrationNumber: 7 },
      ...{ competence: "2027-03-01", dueOn: "2027-03-10", balanceCents: 15000 },
      guardians: ["Ágata Lima", "Beto Lima", "Ana Avó"],
      ...{ homonym: false, version: "v1", payments: [seen("p1"), seen("p2")] },
    });
    // Os dois meses do mesmo aluno levam a mesma lista de pagamentos, uma vez só.
    expect(list[1]!.payments).toBe(list[2]!.payments);
    const [query] = calls("invoices");
    expect(query?.calls.slice(1)).toEqual([
      ["eq", "academy_id", ACADEMY],
      // Sem mês e sem situação do aluno: quem saiu ou foi arquivado continua devendo.
      ["in", "status", ["open", "partial"]],
      ["order", "id"],
      ["range", 0, 999],
    ]);
  });

  it("homônimo de quem não deve nada também conta", async () => {
    mocks.results.invoices = { data: [row("i1", "Theo"), row("i2", "Bia")], error: null, count: 2 };
    mocks.results.students = {
      data: ["Theo", "theo ", "Bia"].map((full_name) => ({ full_name })),
      ...{ error: null, count: 3 },
    };
    const list = await dal.listPendingInvoices(ACADEMY);
    expect(list.map((i) => [i.studentName, i.homonym])).toEqual([
      ["Bia", false],
      ["Theo", true],
    ]);
    expect(calls("students")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
  });

  it("o envio que a aba guardou: o valor gravado ou o que falta; a que mudou vem marcada", async () => {
    mocks.results.invoices = {
      data: [
        // Entrou: o pagamento do próprio envio não vira aviso.
        row("i1", "Ana", {
          ...{ status: "paid", paid_cents: 15000, updated_at: "v2" },
          payments: [{ amount_cents: 12000 }],
          students: {
            ...{ full_name: "Ana", registration_number: 1, student_guardians: [] },
          },
        }),
        row("i2", "Bia", { status: "partial", paid_cents: 5000, payments: [] }),
        row("i3", "Caio", { status: "partial", paid_cents: 5000, updated_at: "v2", payments: [] }),
        row("i4", "Duda", { status: "paid", paid_cents: 15000, updated_at: "v2", payments: [] }),
      ],
      error: null,
    };
    mocks.results.payments = {
      data: [payment("p1", "Ana", { request_id: REQUEST }), payment("p2", "Ana")],
      ...{ error: null, count: 2 },
    };
    const items = ["i1", "i2", "i3", "i4"].map((invoiceId) => ({ invoiceId, version: "v1" }));
    const list = await dal.lostBatchInvoices(ACADEMY, { requestId: REQUEST, items });
    expect(list.map((i) => i.balanceCents)).toEqual([12000, 10000, 10000, 15000]);
    // O valor de antes pode voltar a bater, com um estorno: quem diz que mudou é a marca.
    expect(list.map((i) => i.stale ?? false)).toEqual([false, false, true, true]);
    expect(list[0]!.payments).toEqual([seen("p2")]);
    const [query] = calls("invoices");
    expect(query?.calls).toEqual(
      expect.arrayContaining([
        ["eq", "academy_id", ACADEMY],
        ["in", "id", ["i1", "i2", "i3", "i4"]],
        ["eq", "payments.request_id", REQUEST],
      ]),
    );
  });

  it("os pagamentos de um dia, por aluno: sem os estornados", async () => {
    mocks.results.payments = {
      data: [payment("p1", "Ana"), payment("p2", "Bia"), payment("p3", "Ana")],
      ...{ error: null, count: 3 },
    };
    const day = await dal.paymentsBetween(ACADEMY, "2027-03-10", "2027-03-10");
    expect([...day].map(([s, all]) => [s, all.map((p) => p.id)])).toEqual([
      ["s-Ana", ["p1", "p3"]],
      ["s-Bia", ["p2"]],
    ]);
    expect(calls("payments")[0]?.calls).toEqual(
      expect.arrayContaining([
        ["eq", "academy_id", ACADEMY],
        ["is", "reversed_at", null],
        ["gte", "paid_on", "2027-03-10"],
        ["lte", "paid_on", "2027-03-10"],
      ]),
    );
  });

  it("lê todas as páginas, e a falha é erro, nunca lista vazia", async () => {
    const all = Array.from({ length: 1200 }, (_, i) => row(`i${i}`, `Aluno ${i}`));
    mocks.results.invoices = (c) => {
      const [, from, to] = c.find(([method]) => method === "range") as [string, number, number];
      return { data: all.slice(from, to + 1), error: null, count: all.length };
    };
    expect(await dal.listPendingInvoices(ACADEMY)).toHaveLength(1200);
    mocks.results.invoices = { data: null, error: { message: "tempo esgotado" } };
    await expect(dal.listPendingInvoices(ACADEMY)).rejects.toThrow(
      "Falha ao carregar as mensalidades.",
    );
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
  it("assinatura: o aluno e o último dia, só dentro da academia", async () => {
    const id = "66666666-0000-4000-8000-000000000001";
    expect(await dal.subscriptionInAcademy(ACADEMY, "x")).toBeNull();
    expect(mocks.queries).toHaveLength(0);
    mocks.results.student_subscriptions = {
      data: { student_id: STUDENT, ends_on: "2027-01-31" },
      error: null,
    };
    expect(await dal.subscriptionInAcademy(ACADEMY, id)).toEqual({
      studentId: STUDENT,
      endsOn: "2027-01-31",
    });
    const [query] = calls("student_subscriptions");
    expect(query?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(query?.calls).toContainEqual(["eq", "id", id]);
    mocks.results.student_subscriptions = { data: null, error: null };
    expect(await dal.subscriptionInAcademy(ACADEMY, id)).toBeNull();
    mocks.results.student_subscriptions = { data: null, error: { message: "boom" } };
    await expect(dal.subscriptionInAcademy(ACADEMY, id)).rejects.toThrow(
      "Falha ao conferir o registro.",
    );
  });
  it("mensalidade a pagar: o aluno e os pagamentos que ela já tem, só dentro da academia", async () => {
    const id = "77777777-0000-4000-8000-000000000001";
    expect(await dal.invoiceForPayment(ACADEMY, "x")).toBeNull();
    expect(mocks.queries).toHaveLength(0);
    mocks.results.invoices = {
      data: { student_id: STUDENT, payments: [{ id: "p1" }, { id: "p2" }] },
      error: null,
    };
    expect(await dal.invoiceForPayment(ACADEMY, id)).toEqual({
      studentId: STUDENT,
      paymentIds: ["p1", "p2"],
    });
    expect(calls("invoices")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
    expect(calls("invoices")[0]?.calls).toContainEqual(["eq", "id", id]);
    mocks.results.invoices = { data: null, error: null };
    expect(await dal.invoiceForPayment(ACADEMY, id)).toBeNull();
    mocks.results.invoices = { data: null, error: { message: "boom" } };
    await expect(dal.invoiceForPayment(ACADEMY, id)).rejects.toThrow(
      "Falha ao conferir o registro.",
    );
  });
  it("quem parou com plano aberto: só dentro da academia, e só a ligação aberta e não anulada conta", async () => {
    const answer = (status: string, archived_at: string | null, links: number) => {
      mocks.results.students = {
        data: { status, archived_at, student_subscriptions: Array(links).fill({ id: "s1" }) },
        error: null,
      };
      return dal.stoppedWithOpenPlan(ACADEMY, STUDENT);
    };
    for (const status of ["on_leave", "inactive", "cancelled"])
      expect(await answer(status, null, 1), status).toBe(true);
    expect(await answer("active", "2026-12-01T12:00:00Z", 1)).toBe(true);
    expect(await answer("active", null, 1)).toBe(false);
    expect(await answer("on_leave", null, 0)).toBe(false);
    for (const call of [
      ["eq", "academy_id", ACADEMY],
      ["eq", "id", STUDENT],
      ["is", "student_subscriptions.ends_on", null],
      ["is", "student_subscriptions.voided_at", null],
    ])
      expect(calls("students")[0]?.calls).toContainEqual(call);
    mocks.results.students = { data: null, error: null };
    expect(await dal.stoppedWithOpenPlan(ACADEMY, STUDENT)).toBe(false);
  });
  it("pagamento: aluno pela mensalidade", async () => {
    mocks.results.payments = { data: [{ invoices: { student_id: STUDENT } }], error: null };
    expect(await dal.paymentStudentId(ACADEMY, "88888888-0000-4000-8000-000000000001")).toBe(
      STUDENT,
    );
    expect(calls("payments")[0]?.calls).toContainEqual(["eq", "academy_id", ACADEMY]);
  });
});
