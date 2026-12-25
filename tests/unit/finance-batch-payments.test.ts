import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BatchPayment } from "@/lib/finance/batch-payments";

// Sprint 17b — vários pagamentos de uma vez: a Server Action e a leitura das mensalidades do envio são as reais
// (src/features/finance/batch-payments.ts e src/lib/data/finance.ts). O banco é de mentira, com a regra de
// record_payment (20270101000700): o número do envio vale por mensalidade, e o que não cabe é recusado. No banco de
// verdade: tests/e2e/batch-payments.spec.ts.

type Payment = {
  request_id: string;
  amount_cents: number;
  paid_on: string;
  method: string;
  reversed_at: string | null;
  id?: string;
};
type Invoice = {
  id: string;
  academy_id: string;
  status: "open" | "partial" | "paid" | "cancelled";
  amount_cents: number;
  paid_cents: number;
  payments: Payment[];
  student_id: string;
};
type RpcArgs = {
  p_request_id: string;
  p_invoice_id: string;
  p_amount_cents: number;
  p_paid_on: string;
  p_method: string;
};
type RpcAnswer = { data: string | null; error: { message: string; code?: string } | null };

const mocks = vi.hoisted(() => ({
  user: { id: "u" } as { id: string } | null,
  role: "owner" as string,
  /** As academias da conta: vazia, a sessão é de quem não tem vínculo aqui. */
  slugs: ["academia-a"],
  bank: new Map<string, unknown>(),
  /** O que acontece no lugar da gravação, por mensalidade. */
  instead: new Map<string, (args: unknown) => Promise<unknown>>(),
  sent: [] as unknown[],
  running: 0,
  peak: 0,
  reads: 0,
  failRead: false,
  revalidated: [] as string[],
}));
const bank = mocks.bank as Map<string, Invoice>;
const instead = mocks.instead as Map<string, (args: RpcArgs) => Promise<RpcAnswer>>;
const sent = mocks.sent as RpcArgs[];

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => void mocks.revalidated.push(path),
}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("@/lib/data/academies", () => ({
  getMyAcademies: async () =>
    mocks.slugs.map((slug) => ({
      ...{ id: slug.replace("academia", "academy"), slug, name: slug, role: mocks.role },
    })),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));

const fail = (message: string, code?: string): RpcAnswer => ({
  data: null,
  error: { message, code },
});
function recordPayment(args: RpcArgs): RpcAnswer {
  const invoice = bank.get(args.p_invoice_id);
  if (!invoice) return fail("not_found");
  const before = invoice.payments.find((p) => p.request_id === args.p_request_id);
  if (before) {
    const same =
      !before.reversed_at &&
      before.amount_cents === args.p_amount_cents &&
      before.paid_on === args.p_paid_on &&
      before.method === args.p_method;
    return same ? { data: "p", error: null } : fail("payment_request_mismatch");
  }
  if (invoice.status === "cancelled") return fail("invoice_cancelled");
  if (invoice.status === "paid") return fail("invoice_paid");
  if (args.p_amount_cents > invoice.amount_cents - invoice.paid_cents)
    return fail("payment_exceeds_balance");
  invoice.payments.push({
    request_id: args.p_request_id,
    amount_cents: args.p_amount_cents,
    paid_on: args.p_paid_on,
    method: args.p_method,
    reversed_at: null,
  });
  invoice.paid_cents += args.p_amount_cents;
  invoice.status = invoice.paid_cents === invoice.amount_cents ? "paid" : "partial";
  return { data: "p", error: null };
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const eq: Record<string, unknown> = {};
      let ids: string[] = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => ((eq[column] = value), query),
        in: (_: string, values: string[]) => ((ids = values), query),
        ...{ is: () => query, order: () => query, range: () => query },
        gte: (column: string, value: unknown) => ((eq[column] = value), query),
        lte: (column: string, value: unknown) => (expect(value).toBe(eq[column]), query),
        then: (done: (value: unknown) => void) => {
          mocks.reads += 1;
          if (mocks.failRead) return done({ data: null, error: { message: "tempo esgotado" } });
          if (table === "payments") {
            const data = [...bank.values()]
              .filter((i) => i.academy_id === eq.academy_id)
              .flatMap((i) => i.payments.map((p) => ({ ...p, invoices: i })))
              .filter((p) => p.paid_on === eq.paid_on && !p.reversed_at);
            return done({ data, error: null, count: data.length });
          }
          const data = [...bank.values()]
            .filter((i) => i.academy_id === eq.academy_id && ids.includes(i.id))
            .map((i) => ({
              ...i,
              payments: i.payments.filter((p) => p.request_id === eq["payments.request_id"]),
            }));
          done({ data, error: null });
        },
      };
      return query;
    },
    rpc: async (name: string, args: RpcArgs) => {
      expect(name).toBe("record_payment");
      sent.push(args);
      mocks.running += 1;
      mocks.peak = Math.max(mocks.peak, mocks.running);
      await Promise.resolve();
      try {
        const other = instead.get(args.p_invoice_id);
        return other ? await other(args) : recordPayment(args);
      } finally {
        mocks.running -= 1;
      }
    },
  }),
}));

const { recordPaymentBatchAction, resumePaymentBatchAction } =
  await import("@/features/finance/batch-payments");

const id = (n: number) => `77777777-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REQUEST = "99999999-0000-4000-8000-000000000001";
const OTHER_REQUEST = "99999999-0000-4000-8000-000000000002";
const FORBIDDEN = "Você não tem permissão para esta ação.";
const SUSPENDED =
  "A academia está suspensa: dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow.";
const SESSION =
  "Sua sessão terminou. Entre de novo em outra aba e volte aqui: as marcações continuam nesta tela.";

function add(n: number, over: Partial<Invoice> = {}) {
  const invoice: Invoice = {
    id: id(n),
    academy_id: "academy-a",
    student_id: `s${n}`,
    status: "open",
    amount_cents: 15000,
    paid_cents: 0,
    payments: [],
    ...over,
  };
  bank.set(invoice.id, invoice);
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const send = (numbers: number[], over: Partial<BatchPayment> = {}) =>
  recordPaymentBatchAction("academia-a", "u", {
    paidOn: "2027-03-10",
    method: "pix",
    requestId: REQUEST,
    items: numbers.map((n) => ({ invoiceId: id(n), amountCents: 15000 })),
    shown: [],
    ...over,
  });
const paymentsIn = () => [...bank.values()].flatMap((i) => i.payments).length;
const ok = (n: number) => ({ invoiceId: id(n), amountCents: 15000 });
const left = (n: number, reason: string, balanceCents?: number) => ({
  ...{ invoiceId: id(n), reason, balanceCents },
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-03-11T15:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  bank.clear();
  instead.clear();
  sent.length = 0;
  mocks.revalidated.length = 0;
  Object.assign(mocks, { user: { id: "u" }, role: "owner", peak: 0, reads: 0, failRead: false });
  mocks.slugs = ["academia-a"];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("nada é gravado", () => {
  it.each(["admin", "instructor"])("%s não registra", async (role) => {
    add(1);
    mocks.role = role;
    expect(await send([1])).toEqual({ status: "error", message: FORBIDDEN });
    expect(mocks.reads).toBe(0);
    expect(sent).toEqual([]);
  });

  it("uma mensalidade de outra academia no meio, ou que não existe: nenhuma entra", async () => {
    add(1);
    add(2, { academy_id: "academy-b" });
    add(3);
    for (const numbers of [
      [1, 2, 3],
      [1, 9, 3],
    ])
      expect(await send(numbers)).toEqual({
        status: "error",
        message: "Registro não encontrado.",
      });
    expect(sent).toEqual([]);
    expect(mocks.revalidated).toEqual([]);
  });

  it("51, repetida e nenhuma", async () => {
    range(51).forEach((n) => add(n));
    expect(await send(range(51))).toEqual({
      status: "error",
      message: "São até 50 pagamentos por vez. Nada foi registrado.",
    });
    expect(await send([1, 2, 1])).toMatchObject({
      message: expect.stringContaining("mais de uma"),
    });
    // A mesma, com as letras do id trocadas.
    const invoiceId = "aaaaaaaa-0000-4000-8000-00000000000a";
    const items = [invoiceId, invoiceId.toUpperCase()].map((i) => ({
      ...{ invoiceId: i, amountCents: 15000 },
    }));
    expect(await send([], { items })).toMatchObject({
      message: expect.stringContaining("mais de uma"),
    });
    expect(await send([])).toEqual({
      status: "error",
      message: "Marque pelo menos uma mensalidade.",
    });
    expect(mocks.reads).toBe(0);
    expect(sent).toEqual([]);
  });

  it("sem a data, com data que não existe ou de amanhã, no dia da academia", async () => {
    add(1);
    for (const paidOn of ["", "2027-02-30"])
      expect(await send([1], { paidOn })).toMatchObject({
        fieldErrors: { paidOn: ["Escolha a data do pagamento."] },
      });
    // 12/03 às 02:00 em UTC ainda é dia 11 em São Paulo.
    vi.setSystemTime(new Date("2027-03-12T02:00:00Z"));
    expect(await send([1], { paidOn: "2027-03-12" })).toMatchObject({
      fieldErrors: { paidOn: ["A data do pagamento não pode estar no futuro."] },
    });
    expect(sent).toEqual([]);
    expect((await send([1], { paidOn: "2027-03-11" })).status).toBe("success");
  });

  it.each<[string, Partial<Record<keyof BatchPayment, unknown>>]>([
    ["forma", { method: "boleto" }],
    ["número do envio", { requestId: "1 or 1=1" }],
    ["id da mensalidade", { items: [{ invoiceId: "x", amountCents: 15000 }] }],
    ["valor", { items: [{ invoiceId: id(1), amountCents: 0.5 }] }],
    ["valor negativo", { items: [{ invoiceId: id(1), amountCents: -100 }] }],
    ["tudo", { items: null }],
  ])("pedido montado à mão: %s", async (_, over) => {
    add(1);
    expect((await send([1], over as Partial<BatchPayment>)).status).toBe("error");
    expect(mocks.reads).toBe(0);
    expect(sent).toEqual([]);
  });

  it("sem sessão, a resposta é uma frase, e não o login", async () => {
    add(1);
    mocks.user = null;
    expect(await send([1])).toEqual({ status: "error", message: SESSION });
    expect(sent).toEqual([]);
  });

  it("a sessão de outra conta, da mesma academia ou não: nada entra em nome dela", async () => {
    add(1);
    mocks.user = { id: "outra" };
    const refused = {
      status: "error",
      message:
        "Outra conta entrou neste aparelho, e os pagamentos não foram registrados. Toque em Entrar de novo para voltar à sua conta.",
      code: "session_changed",
    };
    expect(await send([1])).toEqual(refused);
    mocks.slugs = ["academia-b"];
    expect(await send([1])).toEqual(refused);
    expect(mocks.reads).toBe(0);
    expect(sent).toEqual([]);
  });

  it("a sessão de uma conta de outra academia: a mesma frase, exista esta ou não", async () => {
    add(1);
    mocks.slugs = ["academia-b"];
    const refused = { status: "error", message: SESSION };
    expect(await send([1])).toEqual(refused);
    const batch = { paidOn: "2027-03-10", method: "pix", requestId: REQUEST } as const;
    expect(
      await recordPaymentBatchAction("nao-existe", "u", { ...batch, items: [], shown: [] }),
    ).toEqual(refused);
    expect(mocks.reads).toBe(0);
    expect(sent).toEqual([]);
  });

  it("a leitura falhou: a mensagem genérica, sem gravar", async () => {
    add(1);
    mocks.failRead = true;
    expect(await send([1])).toEqual({
      status: "error",
      message: "Não foi possível concluir a ação. Tente de novo.",
    });
    expect(sent).toEqual([]);
  });
});

describe("a gravação", () => {
  it("na ordem da lista, cinco de cada vez, com as leituras de uma vez só, e um pagamento em cada", async () => {
    range(12).forEach((n) => add(n));
    const answer = await send(range(12));
    expect(answer).toEqual({ status: "success", data: { recorded: range(12).map(ok), left: [] } });
    expect(sent.map((s) => s.p_invoice_id)).toEqual(range(12).map(id));
    expect(sent[0]).toEqual({
      p_request_id: REQUEST,
      p_invoice_id: id(1),
      p_amount_cents: 15000,
      p_paid_on: "2027-03-10",
      p_method: "pix",
      p_reference: null,
    });
    expect(mocks.peak).toBe(5);
    // As mensalidades, e os pagamentos do dia.
    expect(mocks.reads).toBe(2);
    expect(paymentsIn()).toBe(12);
    expect(mocks.revalidated).toEqual(
      expect.arrayContaining([
        "/app/academia-a/finance",
        "/app/academia-a/finance/payments",
        "/app/[academySlug]/students/[studentId]",
      ]),
    );
  });

  it("paga, parcial e cancelada entre a tela e o envio ficam de fora, e as outras entram", async () => {
    add(1);
    add(2, { status: "paid", paid_cents: 15000 });
    add(3, { status: "partial", paid_cents: 10000 });
    add(4, { status: "cancelled" });
    add(5);
    // O estorno de um pagamento fez faltar mais do que a tela mostrou.
    add(6, { amount_cents: 20000 });
    expect(await send(range(6))).toEqual({
      status: "success",
      data: {
        recorded: [ok(1), ok(5)],
        left: [
          left(2, "paid"),
          left(3, "changed", 5000),
          left(4, "cancelled"),
          left(6, "changed", 20000),
        ],
      },
    });
    expect(sent.map((s) => s.p_invoice_id)).toEqual([id(1), id(5)]);
  });

  it("a que mudou depois da marca fica de fora, também quando o valor volta a bater; a que já entrou, não", async () => {
    add(1);
    add(2);
    await send([2]);
    const items = [1, 2].map((n) => ({ invoiceId: id(n), amountCents: 15000, stale: true }));
    expect(await send([], { items })).toEqual({
      status: "success",
      data: { recorded: [ok(2)], left: [left(1, "changed", 15000)] },
    });
    expect(paymentsIn()).toBe(1);
  });

  it("uma das cinco falha: as outras quatro e as seguintes entram, cada uma com o motivo dela", async () => {
    range(8).forEach((n) => add(n));
    // Entre a leitura e a gravação, outra pessoa registrou metade, ou tudo.
    instead.set(id(2), async (args) => {
      Object.assign(bank.get(id(2))!, { status: "partial", paid_cents: 10000 });
      return recordPayment(args);
    });
    instead.set(id(3), async () => {
      Object.assign(bank.get(id(3))!, { status: "paid", paid_cents: 15000 });
      return fail("payment_exceeds_balance");
    });
    instead.set(id(4), async () => fail("invalid_payment_date"));
    instead.set(id(5), async () => fail("invoice_paid"));
    instead.set(id(6), async () => fail("invoice_cancelled"));
    expect(await send(range(8))).toEqual({
      status: "success",
      data: {
        recorded: [ok(1), ok(7), ok(8)],
        left: [
          left(2, "changed", 5000),
          left(3, "paid"),
          left(4, "date"),
          left(5, "paid"),
          left(6, "cancelled"),
        ],
      },
    });
  });

  it("sem resposta clara do banco: a que entrou volta registrada, e só a outra fica em dúvida", async () => {
    range(3).forEach((n) => add(n));
    instead.set(id(1), async () => fail("TypeError: fetch failed"));
    // Gravou, e a resposta se perdeu.
    instead.set(id(2), async (args) => {
      recordPayment(args);
      throw new TypeError("fetch failed");
    });
    const answer = await send(range(3));
    expect(answer).toEqual({
      status: "error",
      data: {
        recorded: [ok(2), ok(3)],
        left: [left(1, "unconfirmed")],
      },
    });
    expect(mocks.reads).toBe(3);
    instead.clear();
    // O número do envio continua valendo.
    expect(await send([1, 2])).toEqual({
      status: "success",
      data: { recorded: [ok(1), ok(2)], left: [] },
    });
    expect(paymentsIn()).toBe(3);
  });

  it("todas as respostas se perderam depois de gravar: nenhuma fica em dúvida", async () => {
    range(2).forEach((n) => add(n));
    for (const n of [1, 2])
      instead.set(id(n), async (args) => {
        recordPayment(args);
        throw new TypeError("fetch failed");
      });
    expect(await send([1, 2])).toEqual({
      status: "success",
      data: { recorded: [ok(1), ok(2)], left: [] },
    });
  });

  it("em dúvida, e a releitura também falhou: a dúvida continua", async () => {
    add(1);
    instead.set(id(1), async (args) => {
      recordPayment(args);
      mocks.failRead = true;
      throw new TypeError("fetch failed");
    });
    expect(await send([1])).toEqual({
      status: "error",
      data: { recorded: [], left: [left(1, "unconfirmed")] },
    });
  });

  it("em dúvida, e outra pessoa pagou nesse meio tempo: diz que já estava paga", async () => {
    add(1);
    instead.set(id(1), async () => {
      Object.assign(bank.get(id(1))!, { status: "paid", paid_cents: 15000 });
      throw new TypeError("fetch failed");
    });
    expect((await send([1])).data).toEqual({ recorded: [], left: [left(1, "paid")] });
  });
});

describe("o aluno já tem um pagamento deste dia", () => {
  const PIX = "88888888-0000-4000-8000-00000000000a";
  const paid = (over: Partial<Payment> = {}): Payment => ({
    ...{ id: PIX, request_id: OTHER_REQUEST, amount_cents: 18000, paid_on: "2027-03-10" },
    ...{ method: "pix", reversed_at: null, ...over },
  });
  /** A 1 é o mês pago; a 2, o mês seguinte do mesmo aluno; a 3, de outro. */
  function twoMonths(payment: Payment) {
    add(1, { status: "paid", paid_cents: 15000, payments: [payment] });
    add(2, { student_id: "s1" });
    add(3);
  }
  const seen = { id: PIX, paidOn: "2027-03-10", amountCents: 18000, method: "pix" };

  it("que a tela não mostrou: ela fica de fora, com o motivo; à vista, entra", async () => {
    twoMonths(paid());
    expect(await send([2, 3])).toEqual({
      status: "success",
      data: { recorded: [ok(3)], left: [{ ...left(2, "same_day"), payments: [seen] }] },
    });
    expect((await send([2], { shown: [PIX.toUpperCase()] })).data?.recorded).toEqual([ok(2)]);
  });

  it("estornado, de outro dia ou de outra academia não conta", async () => {
    for (const payment of [
      paid({ reversed_at: "2027-03-10T15:00:00Z" }),
      paid({ paid_on: "2027-03-09" }),
    ]) {
      twoMonths(payment);
      expect((await send([2])).data?.recorded).toEqual([ok(2)]);
    }
    twoMonths(paid());
    bank.get(id(1))!.academy_id = "academy-b";
    expect((await send([2])).data?.recorded).toEqual([ok(2)]);
  });

  it("os dois meses no mesmo envio entram, também quando a resposta do primeiro se perdeu", async () => {
    add(1);
    add(2, { student_id: "s1" });
    await send([1]);
    expect((await send([1, 2])).data).toEqual({ recorded: [ok(1), ok(2)], left: [] });
  });
});

describe("o envio que a aba guardou", () => {
  const resume = (items: { invoiceId: string; version: string }[], slug = "academia-a") =>
    resumePaymentBatchAction(slug, { requestId: REQUEST, items });

  it.each(["admin", "instructor"])("%s não lê", async (role) => {
    mocks.role = role;
    expect(await resume([{ invoiceId: id(1), version: "v" }])).toEqual({
      ...{ status: "error", message: FORBIDDEN },
    });
    expect(mocks.reads).toBe(0);
  });

  it("sem sessão, em academia de outra conta ou montado à mão: nada é lido", async () => {
    expect((await resume([{ invoiceId: "x", version: "v" }])).status).toBe("error");
    expect((await resume([])).status).toBe("error");
    expect((await resume([{ invoiceId: id(1), version: "v" }], "outra")).message).toBe(SESSION);
    mocks.user = null;
    expect((await resume([{ invoiceId: id(1), version: "v" }])).message).toBe(SESSION);
    expect(mocks.reads).toBe(0);
  });
});

describe("o mesmo envio duas vezes", () => {
  it("um pagamento só em cada, e a segunda resposta é igual à primeira", async () => {
    range(7).forEach((n) => add(n));
    const first = await send(range(7));
    expect(await send(range(7))).toEqual(first);
    expect(paymentsIn()).toBe(7);
    expect(sent).toHaveLength(7);
  });

  it("os dois ao mesmo tempo: um pagamento só em cada", async () => {
    range(7).forEach((n) => add(n));
    const [a, b] = await Promise.all([send(range(7)), send(range(7))]);
    expect(a).toEqual(b);
    expect(paymentsIn()).toBe(7);
  });

  it("com outra data, outra forma ou depois do estorno, manda conferir na ficha", async () => {
    range(4).forEach((n) => add(n));
    await send([1, 2, 3]);
    bank.get(id(3))!.payments[0]!.reversed_at = "2027-03-11T14:00:00Z";
    Object.assign(bank.get(id(3))!, { status: "open", paid_cents: 0 });
    expect((await send([3])).data).toEqual({ recorded: [], left: [left(3, "mismatch")] });
    expect((await send([1, 4], { paidOn: "2027-03-09" })).data).toEqual({
      recorded: [ok(4)],
      left: [left(1, "mismatch")],
    });
    expect((await send([2], { method: "cash" })).data?.left).toEqual([left(2, "mismatch")]);
    // Com outro número, a que já entrou está paga.
    expect((await send([1], { requestId: OTHER_REQUEST })).data?.left).toEqual([left(1, "paid")]);
    expect(paymentsIn()).toBe(4);
  });
});

describe("o corte dos 8 segundos", () => {
  const slow = (ms: number) => async (args: RpcArgs) => {
    await vi.advanceTimersByTimeAsync(ms);
    return recordPayment(args);
  };

  it("nenhum grupo novo sai: o que já saiu termina, e o resto continua marcado", async () => {
    range(12).forEach((n) => add(n));
    instead.set(id(5), slow(4000));
    instead.set(id(10), slow(4001));
    expect(await send(range(12))).toEqual({
      status: "success",
      data: {
        recorded: range(10).map(ok),
        left: [left(11, "no_time"), left(12, "no_time")],
      },
    });
    expect(sent).toHaveLength(10);
  });

  it("no limite, o grupo seguinte ainda sai", async () => {
    range(6).forEach((n) => add(n));
    instead.set(id(5), slow(8000));
    expect((await send(range(6))).data?.recorded).toHaveLength(6);
  });
});

describe("recusa geral", () => {
  it.each([
    ["academia suspensa", fail("academy_suspended"), SUSPENDED],
    ["papel mudado", fail("forbidden"), FORBIDDEN],
    ["sessão vencida, dita pela função", fail("not_authenticated"), SESSION],
    ["sessão vencida, dita pela API", fail("JWT expired", "PGRST303"), SESSION],
  ])(
    "%s no meio: para ali, uma frase só, com o que já tinha entrado",
    async (_, error, message) => {
      range(15).forEach((n) => add(n));
      for (const n of range(15).slice(6)) instead.set(id(n), async () => error);
      expect(await send(range(15))).toEqual({
        status: "error",
        message,
        data: { recorded: range(6).map(ok), left: [] },
      });
      // O terceiro grupo nem sai.
      expect(sent).toHaveLength(10);
      // A tela fica como está, com as marcas.
      expect(mocks.revalidated).toEqual([]);
    },
  );

  it("suspensa no mesmo grupo de uma resposta perdida: a que entrou aparece", async () => {
    range(2).forEach((n) => add(n));
    instead.set(id(1), async (args) => {
      recordPayment(args);
      throw new TypeError("fetch failed");
    });
    instead.set(id(2), async () => fail("academy_suspended"));
    expect(await send([1, 2])).toMatchObject({
      message: SUSPENDED,
      data: { recorded: [ok(1)], left: [] },
    });
  });

  it("suspensa depois de uma resposta perdida: o que já entrou volta como registrado", async () => {
    range(2).forEach((n) => add(n));
    await send([1]);
    instead.set(id(2), async () => fail("academy_suspended"));
    expect(await send([1, 2])).toEqual({
      status: "error",
      message: SUSPENDED,
      data: { recorded: [ok(1)], left: [] },
    });
  });
});
