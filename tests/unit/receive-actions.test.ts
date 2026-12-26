import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 19c: as ações do professor que registra pagamentos, com o Supabase simulado. Sem a marca, nada chega ao banco;
// com ela, só as funções do contrato (docs/sprints/sprint-19/CONTRACT_19C.md) e o cadastro que ele já abre.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Onda", slug: "onda" };
const INVOICE = "77777777-0000-4000-8000-000000000001";
const PAYMENT = "88888888-0000-4000-8000-000000000001";
const REQUEST = "99999999-0000-4000-8000-000000000001";
const TICKET = "66666666-0000-4000-8000-000000000001";
const STUDENT = "44444444-0000-4000-8000-000000000001";
const MEMBER = "55555555-0000-4000-8000-000000000001";
const REMOVED = "O dono tirou esta permissão. Você não registra mais pagamentos.";

const mocks = vi.hoisted(() => ({
  role: "instructor" as string,
  permissions: ["payments.record"] as string[],
  session: "prof",
  rpc: vi.fn(),
  tables: [] as string[],
  filters: [] as unknown[][],
  students: [] as object[],
  inScope: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ siteUrl: "http://localhost" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => ({ id: mocks.session }) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: mocks.permissions },
    user: { id: "prof", email: "p@beltflow.test", fullName: "Paulo Professor" },
  }),
}));
vi.mock("@/lib/data/graduation", () => ({ membershipInAcademy: async () => mocks.inScope }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    from: (table: string) => {
      mocks.tables.push(table);
      const query = {
        select: () => query,
        eq: (...args: unknown[]) => (mocks.filters.push(args), query),
        limit: async () => ({ data: mocks.students, error: null }),
      };
      return query;
    },
  }),
}));

const { findOpenInvoicesAction, myPaymentReceiptAction, receivePaymentAction } =
  await import("@/features/finance/receive");
const { setPaymentRecorderAction } = await import("@/features/team/actions");
const { todayIn, addDaysIso } = await import("@/lib/classes/domain");
const today = todayIn("America/Sao_Paulo");

const fields = (over: Record<string, string> = {}) => {
  const data = new FormData();
  const all = {
    ...{ requestId: REQUEST, amount: "70,50", paidOn: today, method: "cash" },
    ...{ seenToday: today, ...over },
  };
  for (const [k, v] of Object.entries(all)) data.set(k, v);
  return data;
};
const search = (q = "ana") => findOpenInvoicesAction("onda", null, "prof", q);
const receive = (over = {}) => receivePaymentAction("onda", INVOICE, "prof", fields(over));
const receipt = (studentId?: string) => myPaymentReceiptAction("onda", PAYMENT, studentId);
const fails = (message: string) => mocks.rpc.mockResolvedValue({ data: null, error: { message } });

beforeEach(() => {
  mocks.role = "instructor";
  mocks.permissions = ["payments.record"];
  mocks.session = "prof";
  mocks.tables = [];
  mocks.filters = [];
  mocks.students = [];
  mocks.inScope = true;
  mocks.rpc.mockReset();
  mocks.rpc.mockResolvedValue({ data: PAYMENT, error: null });
});

describe("quem não registra não chega ao banco", () => {
  it.each([
    ["professor sem a marca", "instructor", []],
    ["professor que só aprova graduações", "instructor", ["graduation.approve"]],
    ["administrador", "admin", []],
  ])("%s", async (_who, role, permissions) => {
    mocks.role = role;
    mocks.permissions = permissions;
    for (const state of [await search(), await receive()])
      expect(state).toEqual({ status: "error", message: REMOVED, data: { removed: true } });
    expect(await receipt()).toEqual({ status: "error", message: REMOVED });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.tables).toEqual([]);
  });

  it("a sessão agora é de outra conta: nem busca nem registra", async () => {
    mocks.session = "outra";
    for (const state of [await search(), await receive()])
      expect(state).toMatchObject({ status: "error", code: "session_changed" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("buscar", () => {
  it("a academia vem do servidor, e a resposta não traz nada além do contrato", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: TICKET, error: null }).mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT,
          student_name: "Ana Souza",
          registration_number: 7,
          guardian_name: null,
          invoice_id: INVOICE,
          competence: "2026-12-01",
          balance_cents: 7050,
          due_on: "2026-12-10",
          status: "partial",
          overdue: true,
        },
      ],
      error: null,
    });
    expect(await search("ana")).toEqual({
      status: "success",
      data: {
        invoices: [
          {
            id: INVOICE,
            studentId: STUDENT,
            studentName: "Ana Souza",
            registrationNumber: 7,
            guardianName: null,
            competence: "2026-12-01",
            balanceCents: 7050,
            dueOn: "2026-12-10",
            partial: true,
            overdue: true,
          },
        ],
      },
    });
    const query = { p_academy_id: ACADEMY.id, p_search: "ana" };
    expect(mocks.rpc.mock.calls).toEqual([
      ["start_invoice_search", query],
      ["find_open_invoices", { p_ticket: TICKET, ...query }],
    ]);
  });

  it("na ficha, pelo aluno", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: TICKET, error: null })
      .mockResolvedValueOnce({ data: [], error: null });
    await findOpenInvoicesAction("onda", STUDENT, "prof", "");
    const query = { p_academy_id: ACADEMY.id, p_student_id: STUDENT };
    expect(mocks.rpc.mock.calls).toEqual([
      ["start_invoice_search", query],
      ["find_open_invoices", { p_ticket: TICKET, ...query }],
    ]);
    await findOpenInvoicesAction("onda", "x", "prof", "");
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["invoice_search_broad", "Há mais de 10 alunos com esse nome. Escreva também o sobrenome."],
    ["invoice_search_short", "Escreva pelo menos 3 letras do nome, ou o número da matrícula."],
    [
      "rate_limited",
      "Você fez muitas buscas na última hora. Espere alguns minutos e tente de novo.",
    ],
  ])("%s", async (key, message) => {
    fails(key);
    expect(await search()).toEqual({ status: "error", message });
  });

  it("sem a senha da busca, a segunda chamada nem sai", async () => {
    fails("rate_limited");
    await search();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("a marca desligada no meio", async () => {
    fails("forbidden");
    expect(await search()).toMatchObject({ message: REMOVED, data: { removed: true } });
  });
});

describe("registrar", () => {
  it("em centavos, com o número do envio, e só por record_payment", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: PAYMENT, error: null })
      .mockResolvedValueOnce({ data: 1950, error: null });
    expect(await receive()).toMatchObject({
      status: "success",
      data: { paymentId: PAYMENT, balanceCents: 1950 },
    });
    expect(mocks.rpc.mock.calls).toEqual([
      [
        "record_payment",
        {
          p_request_id: REQUEST,
          p_invoice_id: INVOICE,
          p_amount_cents: 7050,
          p_paid_on: today,
          p_method: "cash",
          p_reference: null,
        },
      ],
      ["my_payment_balance", { p_payment_id: PAYMENT }],
    ]);
    expect(mocks.tables).toEqual([]);
  });

  it("gravou, e a leitura do que falta caiu: continua registrado", async () => {
    for (const fail of [
      () => mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "not_found" } }),
      () => mocks.rpc.mockRejectedValueOnce(new Error("caiu")),
    ]) {
      mocks.rpc.mockResolvedValueOnce({ data: PAYMENT, error: null });
      fail();
      expect(await receive()).toMatchObject({
        status: "success",
        data: { paymentId: PAYMENT, balanceCents: null },
      });
    }
  });

  it("sem o número do envio, com valor, forma ou data errados: nada vai ao banco", async () => {
    for (const over of [
      { requestId: "" },
      { amount: "" },
      { amount: "-5" },
      { method: "" },
      { paidOn: addDaysIso(today, 1) },
    ])
      expect(await receive(over), JSON.stringify(over)).toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("a tela ficou aberta de ontem: Hoje não grava com a data de ontem, e nada vai ao banco", async () => {
    const yesterday = addDaysIso(today, -1);
    const state = await receive({ seenToday: yesterday, paidOn: yesterday });
    expect(state).toMatchObject({
      status: "error",
      message: "O dia mudou com a tela aberta. Confira quando a pessoa pagou.",
    });
    // Não diz "recusado": um envio de antes, com o mesmo número, pode ter entrado.
    expect(state.data).toEqual({ dayChanged: true });
    expect(await receive({ seenToday: "" })).toMatchObject({ data: { dayChanged: true } });
    expect(mocks.rpc).not.toHaveBeenCalled();
    // O mesmo envio de novo, depois da meia-noite, vai com a data de antes: o banco devolve o que já entrou.
    await receive({ seenToday: yesterday, paidOn: yesterday, again: "1" });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "record_payment",
      expect.objectContaining({ p_paid_on: yesterday, p_request_id: REQUEST }),
    );
  });

  it("a recusa do banco sobre este envio diz que nada entrou", async () => {
    fails("payment_own_student");
    expect(await receive()).toMatchObject({
      message:
        "Você não pode dar baixa na sua mensalidade nem na do seu filho. Peça ao dono ou ao financeiro.",
      data: { refused: true },
    });
    fails("payment_date_window");
    expect(await receive()).toMatchObject({
      fieldErrors: { paidOn: [expect.stringContaining("hoje ou de ontem")] },
      data: { refused: true },
    });
  });

  it("a que não fala do envio não diz: suspensa, sem mensagem nossa", async () => {
    for (const key of ["academy_suspended", "connection reset"]) {
      fails(key);
      expect((await receive()).data, key).toBeUndefined();
    }
    fails("forbidden");
    expect(await receive()).toMatchObject({ data: { removed: true } });
  });
});

describe("recibo", () => {
  const ana = { full_name: "Ana Souza", birth_date: "1990-01-01", phone: "21999990000" };
  const student = { ...ana, contact_opt_out: false, student_guardians: [] };
  const answer = (academy_name = "Onda") =>
    mocks.rpc.mockResolvedValue({
      data: [
        {
          academy_name,
          student_name: "Ana Souza",
          competence: "2026-12-01",
          amount_cents: 7050,
          paid_on: today,
          method: "cash",
        },
      ],
      error: null,
    });

  it("sai da função dele, com o nome dele, e a conversa vem do cadastro", async () => {
    answer();
    mocks.students = [student];
    const { data } = await receipt(STUDENT);
    expect(data!.text).toContain("Valor pago: R$ 70,50");
    expect(data!.text).toContain("Recebido por: Paulo Professor");
    expect(data!.whatsapp).toMatchObject({ href: expect.stringContaining("wa.me/5521999990000") });
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["my_payment_receipt"]);
    expect(mocks.tables).toEqual(["students"]);
    expect(mocks.filters).toEqual([
      ["academy_id", ACADEMY.id],
      ["full_name", "Ana Souza"],
      ["id", STUDENT],
    ]);
  });

  it("dois alunos com o mesmo nome: copia, mas não escolhe a conversa", async () => {
    answer();
    mocks.students = [student, { ...student, phone: "21988880000" }];
    const { data } = await receipt();
    expect(data!.whatsapp).toEqual({
      blocked: "Há mais de um aluno com este nome. Copie o recibo e envie na conversa certa.",
    });
  });

  it("de outra academia em que ele também recebe, estornado, e o que não é dele", async () => {
    answer("Outra");
    expect(await receipt()).toMatchObject({ message: "Registro não encontrado." });
    fails("payment_reversed");
    expect((await receipt()).message).toContain("foi estornado e não tem recibo");
    fails("not_found");
    expect(await receipt()).toMatchObject({ message: "Registro não encontrado." });
    expect(mocks.tables).toEqual([]);
  });
});

describe("ligar e desligar a marca", () => {
  const set = (allowed: boolean, id = MEMBER) =>
    setPaymentRecorderAction("onda", id, allowed, { status: "idle" });

  it("só o dono", async () => {
    for (const role of ["admin", "financial", "instructor"]) {
      mocks.role = role;
      expect(await set(true), role).toMatchObject({ status: "error" });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.role = "owner";
    expect(await set(true)).toMatchObject({ status: "success" });
    expect(mocks.rpc).toHaveBeenLastCalledWith("set_payment_recorder", {
      p_membership_id: MEMBER,
      p_allowed: true,
    });
    expect((await set(false)).message).toBe("Este professor não registra mais pagamentos.");
  });

  it("vínculo de outra academia, ou que não é id, não chega ao banco", async () => {
    mocks.role = "owner";
    expect(await set(true, "x")).toMatchObject({ message: "Registro não encontrado." });
    mocks.inScope = false;
    expect(await set(true)).toMatchObject({ message: "Registro não encontrado." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

it("nada do que o professor usa lê as tabelas do dinheiro", () => {
  for (const file of [
    "src/features/finance/receive.ts",
    "src/lib/data/receive.ts",
    "src/app/app/[academySlug]/receive/page.tsx",
    "src/app/app/[academySlug]/receive/received/page.tsx",
  ]) {
    const code = readFileSync(file, "utf8");
    expect(code, file).not.toContain("@/lib/data/finance");
    expect(code, file).not.toMatch(
      /from\("(payments|invoices|membership_plans|student_subscriptions)"\)/,
    );
  }
});
