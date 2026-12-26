import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 19a: a leitura do Caixa, a planilha e o recibo, com o Supabase simulado. Confere a academia em cada leitura, as
// páginas (mais de 1.000 pagamentos), o dia do estorno no fuso da academia e quem é recusado antes de ler.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Onda", slug: "onda" };
const STAFF = "22222222-0000-4000-8000-000000000001";
const TEACHER = "22222222-0000-4000-8000-000000000002";
const PAYMENT = "88888888-0000-4000-8000-000000000001";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  role: "financial" as string,
  /** Por tabela, na ordem das consultas: as linhas, já como o banco as filtraria. */
  answers: {} as Record<string, Record<string, unknown>[][]>,
  /** Quantas linhas o servidor devolve por vez. */
  maxRows: 1000,
  queries: [] as { table: string; calls: [string, ...unknown[]][] }[],
}));

/** Uma consulta. A dos estornos de antes do período é a que usa lt("paid_on"). */
function query(table: string) {
  const calls: [string, ...unknown[]][] = [];
  mocks.queries.push({ table, calls });
  const rows = (): Row[] => {
    const before = calls.some(([name, column]) => name === "lt" && column === "paid_on");
    const all = mocks.answers[table]?.[before ? 1 : 0] ?? [];
    const ids = calls.find(([name, column]) => name === "in" && column === "id")?.[2];
    if (table === "payments" && Array.isArray(ids)) return all.filter((r) => ids.includes(r.id));
    // A página seguinte continua depois do último lido: o cursor diz qual foi.
    const last = calls.find(([name]) => name === "or")?.[1] as string | undefined;
    return last ? all.slice(all.findIndex((r) => last.endsWith(`,id.gt.${r.id}`)) + 1) : all;
  };
  const proxy: Record<string, unknown> = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "then") {
          const data = rows().slice(0, mocks.maxRows);
          return (resolve: (v: unknown) => void) =>
            resolve({ data, error: null, count: rows().length });
        }
        return (...args: unknown[]) => {
          calls.push([prop, ...args]);
          return prop === "maybeSingle"
            ? Promise.resolve({ data: rows()[0] ?? null, error: null })
            : proxy;
        };
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: query,
    rpc: async (fn: string, args: unknown) => (
      mocks.queries.push({ table: `rpc:${fn}`, calls: [["rpc", args]] }),
      { data: people, error: null }
    ),
  }),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({ academy: ACADEMY, membership: { role: mocks.role } }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));

const { parseCashPeriod } = await import("@/lib/finance/cash");
const { getCash, getCashView, getRecordedLate } = await import("@/lib/data/cash");
const { paymentReceiptAction } = await import("@/features/finance/receipt");
const { POST } = await import("@/app/app/[academySlug]/finance/cash/download/route");

const row = (over: Row = {}): Row => ({
  id: PAYMENT,
  amount_cents: 18000,
  paid_on: "2026-12-22",
  method: "pix",
  recorded_by: STAFF,
  recorded_at: "2026-12-22T15:00:00+00:00",
  reversed_by: null,
  reversed_at: null,
  invoices: {
    student_id: "s1",
    competence: "2027-01-01",
    status: "paid",
    amount_cents: 18000,
    paid_cents: 18000,
    students: {
      full_name: "Ana Fictícia",
      registration_number: 7,
      birth_date: "1990-01-01",
      phone: "+5521988887777",
      contact_opt_out: false,
      student_guardians: [],
    },
  },
  ...over,
});
const day = { from: "2026-12-22", to: "2026-12-22" };
const people = [
  { user_id: STAFF, full_name: "Bete", role: "financial", removed: false, email: null },
  { user_id: TEACHER, full_name: "Paulo", role: "instructor", removed: true, email: null },
];

beforeEach(() => {
  mocks.role = "financial";
  mocks.queries.length = 0;
  mocks.maxRows = 1000;
  mocks.answers = { payments: [[row()], []] };
});

describe("getCash", () => {
  it("lê todas as páginas de mais de 1.000 pagamentos, sempre com a academia", async () => {
    const many = Array.from({ length: 2345 }, (_, i) =>
      row({ id: `p${i}`, amount_cents: 100 + i }),
    );
    mocks.answers.payments = [many, []];
    const cash = await getCash(ACADEMY.id, day, "America/Sao_Paulo");
    expect(new Set(cash.payments.map((p) => p.id)).size).toBe(2345);
    // 100 + 101 + … + 2444, a soma da progressão: 2345 × (100 + 2444) ÷ 2.
    expect(cash.payments.reduce((sum, p) => sum + p.amountCents, 0)).toBe(2982840);
    const reads = mocks.queries.filter((q) => q.table === "payments");
    // Três páginas dos do período e uma dos estornados de antes.
    expect(reads).toHaveLength(4);
    for (const { calls } of reads) expect(calls).toContainEqual(["eq", "academy_id", ACADEMY.id]);
    // Continua do último lido, e não por posição; o total só é contado na primeira.
    const [first, , , second] = reads;
    expect(second!.calls).toContainEqual(["or", "paid_on.gt.2026-12-22,id.gt.p1999"]);
    expect(second!.calls).toContainEqual(["gte", "paid_on", "2026-12-22"]);
    expect(first!.calls[0]![2]).toEqual({ count: "exact" });
    expect(second!.calls[0]![2]).toBeUndefined();
    for (const { calls } of reads) expect(calls.some(([name]) => name === "range")).toBe(false);
  });

  it("o servidor que devolve menos por vez não corta a soma", async () => {
    mocks.maxRows = 100;
    mocks.answers.payments = [Array.from({ length: 300 }, (_, i) => row({ id: `p${i}` })), []];
    expect((await getCash(ACADEMY.id, day, "America/Sao_Paulo")).payments).toHaveLength(300);
  });

  it("o dia do registro e o do estorno são os da academia, e não os de Londres", async () => {
    // 01h30 de 23/12 em UTC ainda é 22h30 de 22/12 em São Paulo.
    const instant = "2026-12-23T01:30:00+00:00";
    mocks.answers.payments = [
      [row({ recorded_at: instant, reversed_at: instant, reversed_by: "gone" })],
      [
        row({ id: "dentro", paid_on: "2026-12-20", reversed_at: instant, reversed_by: STAFF }),
        row({
          id: "fora",
          paid_on: "2026-12-20",
          reversed_at: "2026-12-23T03:30:00+00:00",
          reversed_by: STAFF,
        }),
      ],
    ];
    const cash = await getCash(ACADEMY.id, day, "America/Sao_Paulo");
    expect(cash.payments).toEqual([]);
    expect(cash.reversed).toMatchObject([
      {
        recordedOn: "2026-12-22",
        recordedByName: "Bete (financeiro)",
        reversal: { on: "2026-12-22" },
      },
    ]);
    expect(cash.reversed[0]!.reversal!.byName).toBeNull();
    expect(cash.reversedFromBefore.map((p) => p.id)).toEqual(["dentro"]);
  });
});

describe("getCashView: a tela", () => {
  it("soma o período inteiro lendo só o que conta, e traz as 200 linhas mais recentes", async () => {
    const at = (n: number) =>
      `2026-12-22T${String(10 + Math.floor(n / 600)).padStart(2, "0")}:00:00Z`;
    const many = Array.from({ length: 2345 }, (_, i) =>
      row({
        id: `p${i}`,
        amount_cents: 100 + i,
        method: i % 2 ? "cash" : "pix",
        // O professor só registrou os 100 primeiros, que ficam fora das linhas mostradas.
        recorded_by: i < 100 ? TEACHER : STAFF,
        recorded_at: at(i),
      }),
    );
    const gone = Array.from({ length: 201 }, (_, i) =>
      row({ id: `r${i}`, reversed_at: "2026-12-22T16:00:00Z", reversed_by: STAFF }),
    );
    mocks.answers.payments = [[...many, ...gone], []];
    const view = await getCashView(ACADEMY.id, day, "America/Sao_Paulo");
    // A mesma soma da planilha, sem os estornados. Pares: 100 + 102 + … + 2444, 1173 × 1272.
    expect(view.totals).toMatchObject({ cents: 2982840, count: 2345 });
    expect(view.totals.byMethod.find((m) => m.method === "pix")).toMatchObject({
      cents: 1492056,
      count: 1173,
    });
    // Por pessoa também é o período inteiro, e não as linhas mostradas: 100 + 101 + … + 199.
    expect(view.people.map((p) => [p.name, p.cents, p.count])).toEqual([
      ["Bete (financeiro)", 2982840 - 14950, 2245],
      ["Paulo (professor, saiu da equipe)", 14950, 100],
    ]);
    expect(view.payments.count).toBe(2345);
    expect(view.payments.shown).toHaveLength(200);
    expect(view.payments.shown[0]).toMatchObject({ id: "p1800", studentName: "Ana Fictícia" });
    expect(view.reversed.count).toBe(201);
    expect(view.reversed.shown).toHaveLength(200);
    const reads = mocks.queries.filter((q) => q.table === "payments");
    for (const { calls } of reads) {
      expect(calls).toContainEqual(["eq", "academy_id", ACADEMY.id]);
      // O nome do aluno só vem nas linhas mostradas.
      const byId = calls.some(([name]) => name === "in");
      expect(String(calls[0]![1]).includes("students")).toBe(byId);
    }
  });

  it("cabe inteiro: tudo na lista, e o período vazio não lê linha nenhuma", async () => {
    expect((await getCashView(ACADEMY.id, day, "America/Sao_Paulo")).payments).toMatchObject({
      count: 1,
      shown: [{ id: PAYMENT }],
    });
    mocks.queries.length = 0;
    mocks.answers.payments = [[], []];
    const empty = await getCashView(ACADEMY.id, day, "America/Sao_Paulo");
    expect(empty.totals).toMatchObject({ cents: 0, count: 0 });
    expect(mocks.queries.filter((q) => q.table === "payments")).toHaveLength(2);
  });
});

describe("getRecordedLate: registrados hoje com data de outro dia", () => {
  it("soma por dia, no fuso da academia, sem estornado nem outra academia", async () => {
    mocks.answers.payments = [
      [],
      [
        // 01h30 de 23/12 em UTC ainda é 22/12 em São Paulo; 02h de 22/12 em UTC ainda é 21/12.
        row({ id: "a", paid_on: "2026-12-21", recorded_at: "2026-12-23T01:30:00+00:00" }),
        row({ id: "b", paid_on: "2026-12-21", recorded_at: "2026-12-22T15:00:00+00:00" }),
        row({ id: "c", paid_on: "2026-12-10", recorded_at: "2026-12-22T15:00:00+00:00" }),
        row({ id: "ontem", paid_on: "2026-12-20", recorded_at: "2026-12-22T02:00:00+00:00" }),
        row({ id: "amanha", paid_on: "2026-12-20", recorded_at: "2026-12-23T03:30:00+00:00" }),
      ],
    ];
    expect(await getRecordedLate(ACADEMY.id, "2026-12-22", "America/Sao_Paulo")).toEqual([
      { day: "2026-12-21", cents: 36000 },
      { day: "2026-12-10", cents: 18000 },
    ]);
    const { calls } = mocks.queries[0]!;
    expect(calls).toContainEqual(["eq", "academy_id", ACADEMY.id]);
    expect(calls).toContainEqual(["is", "reversed_at", null]);
    expect(calls).toContainEqual(["lt", "paid_on", "2026-12-22"]);
  });
});

describe("recibo", () => {
  it("traz o texto e a conversa, só da academia do endereço", async () => {
    const state = await paymentReceiptAction("onda", PAYMENT);
    expect(state.data?.text).toContain("Aluno: Ana Fictícia\nMensalidade: janeiro de 2027");
    expect(state.data?.text).toContain("Recebido por: Bete");
    expect(state.data?.whatsapp).toMatchObject({ to: "Ana Fictícia" });
    const [read] = mocks.queries;
    expect(read!.calls).toContainEqual(["eq", "academy_id", ACADEMY.id]);
    expect(read!.calls).toContainEqual(["eq", "id", PAYMENT]);
  });

  it("estornado, de outra academia ou id torto: sem recibo", async () => {
    mocks.answers.payments = [[row({ reversed_at: "2026-12-22T16:00:00Z", reversed_by: STAFF })]];
    expect(await paymentReceiptAction("onda", PAYMENT)).toMatchObject({
      status: "error",
      message: "Este pagamento foi estornado e não tem recibo. Recarregue a página.",
    });
    mocks.answers.payments = [[]];
    const missing = await paymentReceiptAction("onda", PAYMENT);
    expect(missing).toEqual({ status: "error", message: "Registro não encontrado." });
    mocks.queries.length = 0;
    expect(await paymentReceiptAction("onda", "1 or 1=1")).toEqual(missing);
    expect(mocks.queries).toEqual([]);
  });

  it("o professor é recusado antes de qualquer leitura", async () => {
    mocks.role = "instructor";
    expect((await paymentReceiptAction("onda", PAYMENT)).message).toBe(
      "Você não tem permissão para esta ação.",
    );
    expect(mocks.queries).toEqual([]);
  });
});

describe("baixar em planilha", () => {
  const send = (
    fields: Record<string, string>,
    headers: Record<string, string> = { origin: "http://app.test" },
  ) =>
    POST(
      new (class extends Request {
        nextUrl = new URL("http://app.test/app/onda/finance/cash/download");
      })("http://app.test/app/onda/finance/cash/download", {
        method: "POST",
        headers: { host: "app.test", ...headers },
        body: new URLSearchParams(fields),
      }) as never,
      { params: Promise.resolve({ academySlug: "onda" }) },
    );

  it("entrega o arquivo do período, sem guardar", async () => {
    const response = await send(day);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="caixa-2026-12-22.csv"',
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain(
      '22/12/2026;Ana Fictícia;7;01/2027;Pix;"180,00"',
    );
  });

  it("recusa o professor e o pedido de outro site, sem ler nada", async () => {
    expect((await send(day, { origin: "http://outro.test" })).status).toBe(403);
    mocks.role = "instructor";
    expect((await send(day)).status).toBe(403);
    expect(mocks.queries).toEqual([]);
  });

  it("período que não vale volta para a tela, com as datas pedidas e o motivo certo", async () => {
    const back = async (from: string, to: string) => {
      const response = await send({ from, to });
      expect(response.status).toBe(303);
      const url = new URL(response.headers.get("Location")!);
      expect(`${url.origin}${url.pathname}`).toBe("http://app.test/app/onda/finance/cash");
      return parseCashPeriod(Object.fromEntries(url.searchParams), "2026-12-26");
    };
    expect(await back("2026-12-22", "2020-01-01")).toMatchObject({
      problem: "A primeira data tem de vir antes da segunda.",
      asked: { from: "2026-12-22", to: "2020-01-01" },
    });
    expect((await back("2020-01-01", "2026-12-22")).problem).toBe(
      "O período pode ter até 366 dias.",
    );
    // O que não é data não vai adiante, nem muda o endereço.
    expect(await back("1&period=week#", "2026-12-22")).toMatchObject({
      key: "custom",
      problem: "Escolha as duas datas.",
      asked: { from: "", to: "2026-12-22" },
    });
    expect(mocks.queries.filter((q) => q.table === "payments")).toEqual([]);
  });
});
