import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GenerationPreview } from "@/lib/finance/domain";

// Revisão antes do piloto: o que a tela faz quando a resposta de um pagamento se perde, na ficha do
// aluno, na lista do Financeiro e na fatura da BeltFlow, e o passo "Gerar de novo". Os componentes são
// os reais; a Server Action é trocada por um servidor que guarda por id de envio, como a RPC, e que
// pode gravar e perder a resposta. Os textos e a regra da ação: finance-actions-scope.test.ts.

type Answer = { status: string; message?: string; data?: unknown; fieldErrors?: unknown };
const server = vi.hoisted(() => ({
  payments: [] as { request: string; amount: string }[],
  /** O que o servidor faz com cada envio, na ordem; vazio: grava e responde. */
  script: [] as ("lose" | "generic" | "field" | "mismatch" | "hang" | "hang-lose")[],
  release: null as null | (() => void),
  generated: [] as string[][],
  /** A geração é recusada porque a lista ou a conta mudou. */
  stale: false,
  /** Cancelar dá certo, e o aluno parou com plano aberto. */
  stopStudentId: "",
}));
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => nav,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
const pay = vi.hoisted(() => async (fd: FormData): Promise<Answer> => {
  const step = server.script.shift();
  if (step === "field")
    return { status: "error", message: "Revise.", fieldErrors: { amount: ["Valor inválido."] } };
  if (step === "mismatch")
    return { status: "error", message: "Outros dados.", data: { requestRefused: true } };
  const request = String(fd.get("requestId"));
  if (!server.payments.some((p) => p.request === request))
    server.payments.push({ request, amount: String(fd.get("amount")) });
  if (step === "lose") throw new TypeError("Failed to fetch");
  if (step === "generic") return { status: "error", message: "Não foi possível concluir." };
  if (step?.startsWith("hang")) await new Promise<void>((resolve) => (server.release = resolve));
  if (step === "hang-lose") throw new TypeError("Failed to fetch");
  return { status: "success", message: "Pagamento registrado.", data: { paymentId: "p" } };
});
/** Um envio do plano do aluno: a resposta se perde, na hora ou quando o teste soltar. */
const lost = vi.hoisted(() => async () => {
  if (server.script.shift() === "hang-lose")
    await new Promise<void>((resolve) => (server.release = resolve));
  throw new TypeError("Failed to fetch");
});
vi.mock("@/features/finance/actions", () => ({
  recordPaymentAction: (_slug: string, _id: string, _by: string, _prev: unknown, fd: FormData) =>
    pay(fd),
  reversePaymentAction: async () => ({ status: "error", message: "Já estornado." }),
  subscribeStudentAction: lost,
  endSubscriptionAction: lost,
  voidSubscriptionAction: lost,
  correctSubscriptionEndAction: lost,
  cancelInvoiceAction: async () => {
    if (server.script[0] === "hang-lose") return lost();
    if (server.stopStudentId)
      return {
        status: "success",
        message: "Mensalidade cancelada. As próximas ainda saem.",
        data: { stopStudentId: server.stopStudentId },
      };
    return { status: "error", message: "Já está paga." };
  },
  generateInvoicesAction: async (_slug: string, _by: string, _prev: unknown, fd: FormData) => {
    server.generated.push(fd.getAll("cancelledInvoice") as string[]);
    if (server.stale) return { status: "error", message: "A lista mudou." };
    return { status: "success", message: "1 mensalidade gerada." };
  },
}));
// A folha da plataforma usa o Radix, que precisa de um navegador: aqui, só abrir e fechar.
type SheetProps = { open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode };
vi.mock("@/components/ui/sheet", () => {
  const Pass = ({ children }: SheetProps) => children;
  return {
    Sheet: ({ open, onOpenChange, children }: SheetProps) =>
      createElement(
        "section",
        null,
        createElement("button", { onClick: () => onOpenChange?.(true) }, "abrir"),
        createElement("button", { onClick: () => onOpenChange?.(false) }, "fechar"),
        open ? children : null,
      ),
    SheetTrigger: () => null,
    SheetContent: Pass,
    SheetTitle: Pass,
    SheetDescription: Pass,
  };
});

const { RecordPayment, ReversePayment } =
  await import("@/components/finance/student/payment-controls");
const { InvoiceActions } = await import("@/components/finance/invoices/invoice-actions");
const { InvoiceRows } = await import("@/components/finance/invoices/invoice-rows");
const { GenerateInvoices } = await import("@/components/finance/invoices/generate-invoices");
const { BillingSheet } = await import("@/components/billing/billing-sheet");
const { CorrectLastDay } = await import("@/components/finance/student/correct-last-day");
const { SubscriptionControls } = await import("@/components/finance/student/subscription-controls");
const { VoidPastSubscription } = await import("@/components/finance/student/void-subscription");
const { PaymentForm } = await import("@/components/billing/sheet-forms");

type El = {
  localName: string;
  textContent: string;
  name: string;
  value: string;
  getAttribute: (name: string) => string | null;
  querySelector: (selector: string) => El | null;
};
let box: { all: () => El[] };
let root: Root;

async function mount(node: ReactNode) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await act(async () => root.render(node));
}
const button = (label: string) =>
  box.all().find((e) => e.localName === "button" && e.textContent.startsWith(label));
async function click(label: string) {
  const el = button(label);
  if (!el) throw new Error(`sem o botão ${label}`);
  // Como no navegador: o botão parado não responde.
  if (props(el).disabled) throw new Error(`o botão ${label} está parado`);
  await act(async () => void props(el).onClick({}));
}
const form = () => {
  const el = box.all().find((e) => e.localName === "form");
  if (!el) throw new Error("sem formulário");
  return el;
};
const requestId = () => form().querySelector('[name="requestId"]')?.value;
/** "Primeira mensalidade": este mês, mês que vem ou outra data. */
const pickMonth = (choice: "this" | "next" | "other") => {
  const radio = box
    .all()
    .find((e) => props(e)?.name === "firstMonth" && props(e).value === choice)!;
  return act(async () => props(radio).onChange());
};
const reads = (text: string) => box.all().some((e) => e.textContent.includes(text));
async function send(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  await act(async () => startTransition(() => props(form()).action(fd)));
}
const sendPayment = (amount: string) =>
  send({ requestId: requestId() ?? "", amount, paidOn: "2026-12-22", method: "pix" });

beforeEach(() => {
  server.payments = [];
  server.script = [];
  server.release = null;
  server.generated = [];
  server.stale = false;
  nav.refresh.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
});

const CASES = [
  {
    name: "ficha do aluno",
    node: () =>
      createElement(RecordPayment, {
        slug: "academia-demo",
        invoiceId: "i1",
        label: "dezembro de 2026",
        balanceCents: 10000,
        payable: true,
        today: "2026-12-22",
      }),
    open: "Registrar pagamento",
    close: "Voltar",
    // Só a folha da plataforma fecha com o envio no ar: na ficha e na lista, "Voltar" para.
    closesWhilePending: false,
  },
  {
    name: "lista do Financeiro",
    node: () =>
      createElement(InvoiceActions, {
        slug: "academia-demo",
        today: "2026-12-22",
        actions: { pay: true, cancel: true, cancelNeedsReversal: false },
        invoice: {
          id: "i1",
          studentName: "Ana Fictícia",
          studentArchived: true,
          monthLabel: "dezembro de 2026",
          amountCents: 10000,
          paidCents: 0,
          balanceCents: 10000,
        },
      }),
    open: "Registrar pagamento",
    close: "Voltar",
    closesWhilePending: false,
  },
  {
    name: "fatura da BeltFlow",
    node: () =>
      createElement(
        BillingSheet,
        // O TypeScript pede `children` nas props; quem vale é o terceiro argumento.
        { triggerLabel: "Registrar pagamento", title: "Registrar pagamento" } as Parameters<
          typeof BillingSheet
        >[0],
        createElement(PaymentForm, {
          action: (_prev, fd) => pay(fd) as never,
          idPrefix: "pay",
          balanceCents: 10000,
          today: "2026-12-22",
          periodLabel: "dezembro de 2026",
          academyName: "Academia Sintética",
        }),
      ),
    open: "abrir",
    close: "fechar",
    closesWhilePending: true,
  },
];

describe.each(CASES)("pagamento: $name", ({ node, open, close, closesWhilePending }) => {
  beforeEach(() => mount(node()));

  it.each(["lose", "generic"] as const)(
    "sem saber se gravou (%s): fechar e abrir mantém o id, e o reenvio não grava outro",
    async (step) => {
      server.script = [step];
      await click(open);
      const first = requestId();
      expect(first).toMatch(/^[0-9a-f-]{36}$/);
      await sendPayment("50,00");
      expect(nav.refresh).not.toHaveBeenCalled(); // com o formulário aberto, a tela não muda
      await click(close);
      expect(nav.refresh).toHaveBeenCalledOnce(); // fechou: mostra o saldo de verdade
      await click(open);
      expect(requestId()).toBe(first);
      await sendPayment("50,00");
      expect(server.payments).toHaveLength(1);
    },
  );

  it("um campo recusado depois da resposta perdida também não troca o id", async () => {
    server.script = ["lose", "field"];
    await click(open);
    const first = requestId();
    await sendPayment("50,00");
    await sendPayment("x");
    await click(close);
    await click(open);
    expect(requestId()).toBe(first);
  });

  it("id recusado: o formulário aberto continua com ele, e só abrir de novo traz outro", async () => {
    server.script = ["lose", "mismatch"];
    await click(open);
    const first = requestId();
    await sendPayment("50,00");
    await sendPayment("60,00");
    expect(reads("Outros dados.")).toBe(true);
    // Repetir o toque não pode gravar o segundo pagamento antes de a pessoa conferir.
    expect(requestId()).toBe(first);
    expect(nav.refresh).not.toHaveBeenCalled();
    await click(close);
    expect(nav.refresh).toHaveBeenCalledOnce();
    await click(open);
    expect(requestId()).not.toBe(first);
  });

  it("depois de registrar, o próximo pagamento é outro; fechar sem enviar não atualiza nada", async () => {
    await click(open);
    const first = requestId();
    await click(close);
    expect(nav.refresh).not.toHaveBeenCalled();
    await click(open);
    expect(requestId()).toBe(first);
    await sendPayment("50,00");
    await click(open);
    expect(requestId()).not.toBe(first);
    await sendPayment("50,00");
    expect(server.payments).toHaveLength(2);
  });

  it.runIf(closesWhilePending)("fechar e abrir com o envio no ar mantém o id", async () => {
    // Já houve um pagamento antes: a última resposta na tela é um sucesso, que não fala deste envio.
    await click(open);
    await sendPayment("20,00");
    server.script = ["hang"];
    await click(open);
    const second = requestId();
    await sendPayment("50,00");
    await click(close);
    await click(open);
    expect(requestId()).toBe(second);
    await act(async () => server.release?.());
    expect(server.payments).toHaveLength(2);
    // Ela continua aberta: o pagamento seguinte (a fatura ficou paga em parte) é outro.
    expect(requestId()).toMatch(/^[0-9a-f-]{36}$/);
    expect(requestId()).not.toBe(second);
    await sendPayment("30,00");
    expect(server.payments).toHaveLength(3);
  });

  it.runIf(closesWhilePending)(
    "fechar com o envio no ar e a resposta se perder: a tela se atualiza",
    async () => {
      server.script = ["hang-lose"];
      await click(open);
      await sendPayment("50,00");
      await click(close);
      expect(nav.refresh).not.toHaveBeenCalled();
      await act(async () => server.release?.());
      expect(server.payments).toHaveLength(1);
      expect(nav.refresh).toHaveBeenCalledOnce();
    },
  );
});

it.each(["Registrar pagamento", "Cancelar mensalidade"])(
  "na lista, %s: fechada pelo Esc repetido no meio do envio, a resposta que se perde atualiza a tela",
  async (open) => {
    server.script = ["hang-lose"];
    await mount(CASES[1]?.node());
    await click(open);
    await send({ requestId: requestId() ?? "", amount: "50,00", reason: "Trancou" });
    const dialog = box.all().find((e) => e.localName === "dialog" && e.textContent !== "");
    await act(async () => props(dialog).onClose());
    expect(nav.refresh).not.toHaveBeenCalled();
    await act(async () => server.release?.());
    expect(nav.refresh).toHaveBeenCalledOnce();
  },
);

it("estornar e cancelar com a tela velha: ao fechar, a tela se atualiza", async () => {
  await mount(
    createElement(ReversePayment, {
      slug: "academia-demo",
      paymentId: "p1",
      label: "R$ 50,00",
      reversed: false,
    }),
  );
  await click("Estornar");
  await send({ reason: "Lançado em duplicidade" });
  await click("Voltar");
  expect(nav.refresh).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
  await mount(CASES[1]?.node());
  await click("Cancelar mensalidade");
  expect(reads("é preciso desarquivar o aluno")).toBe(true);
  await send({ reason: "Trancou" });
  await click("Voltar");
  expect(nav.refresh).toHaveBeenCalledTimes(2);
});

it("cancelar a de quem parou oferece a ficha, também quando a linha sai da lista", async () => {
  server.stopStudentId = "a1";
  const list = (rows: { id: string; node: ReactNode }[]) =>
    createElement(InvoiceRows, { slug: "academia-demo", rows, empty: null });
  const offers = () =>
    box
      .all()
      .filter((e) => e.localName === "a" && e.textContent.startsWith("Parar as próximas"))
      .map((e) => props(e).href);
  const href = "/app/academia-demo/students/a1?parar=1#plano-atual";
  const id = "inv-1";
  const row = createElement(InvoiceActions, {
    slug: "academia-demo",
    today: "2026-12-22",
    actions: { pay: true, cancel: true, cancelNeedsReversal: false },
    invoice: {
      ...{ id, studentName: "Ana", studentArchived: false, monthLabel: "janeiro de 2027" },
      ...{ amountCents: 18000, paidCents: 0, balanceCents: 18000 },
    },
  });
  await mount(list([{ id, node: row }]));
  await click("Cancelar mensalidade");
  await send({ reason: "Trancou" });
  const dialog = box.all().find((e) => e.localName === "dialog");
  await act(async () => props(dialog).onClose?.());
  expect(offers()).toEqual([href]);
  await act(async () => root.render(list([])));
  expect(reads("As próximas ainda saem.")).toBe(true);
  expect(offers()).toEqual([href]);
  server.stopStudentId = "";
});

// "A receber", "Vence em breve" e "Vencidas": paga, a linha sumia sem uma palavra, e o foco ia para o começo da página.
it("paga, a linha que sai da lista deixa no lugar dela de quem e quanto, com o foco", async () => {
  const NAMES = ["Ana Fictícia", "Bia Fictícia", "Caio Fictício"];
  const rows = NAMES.map((studentName, n) => ({
    id: `inv-${n}`,
    node: createElement(
      "li",
      null,
      studentName,
      createElement(InvoiceActions, {
        slug: "academia-demo",
        today: "2026-12-22",
        actions: { pay: true, cancel: false, cancelNeedsReversal: false },
        invoice: {
          ...{ id: `inv-${n}`, studentName, studentArchived: false, monthLabel: "janeiro de 2027" },
          ...{ amountCents: 18000, paidCents: 0, balanceCents: 18000 },
        },
      }),
    ),
  }));
  const list = (left: typeof rows) =>
    createElement(InvoiceRows, { slug: "academia-demo", rows: left, empty: "Nada a receber." });
  const lines = () =>
    box
      .all()
      .filter((e) => e.localName === "li")
      .map((e) => e.textContent);
  const SAID = "Pagamento registrado. Bia Fictícia, janeiro de 2027: R$ 180,00.";
  await mount(list(rows));
  const second = box
    .all()
    .filter((e) => e.localName === "button" && e.textContent.startsWith("Registrar pagamento"))[1]!;
  await act(async () => void props(second).onClick({}));
  await sendPayment("180,00");
  // Ainda na lista, quem diz é a linha.
  expect(reads(SAID)).toBe(false);
  await act(async () => root.render(list([rows[0]!, rows[2]!])));
  expect(lines()[1]).toBe(SAID);
  expect(lines()).toHaveLength(3);
  expect(doc.activeElement.textContent).toBe(SAID);
  // A última da lista: a frase fica, em cima do aviso de vazia.
  await act(async () => root.render(list([])));
  expect(box.all()[0]!.textContent).toBe(SAID);
  expect(reads(SAID)).toBe(true);
});

const plan = (current: boolean) =>
  createElement(SubscriptionControls, {
    slug: "academia-demo",
    studentId: "a1",
    current: current
      ? {
          id: "l1",
          planName: "Adulto",
          startsOn: "2026-10-01",
          charges: true,
          discountKind: "none",
          discountValue: null,
          dueDay: null,
          billedCompetences: [],
          voidNotice: { effect: "Sai da conta.", next: "Ligue de novo." },
        }
      : null,
    lastEnded: null,
    redo: null,
    plans: [{ id: "p1", name: "Adulto", amountCents: 15000 }],
    today: "2026-12-22",
    defaultDueDay: 10,
    canSubscribe: true,
    plansHref: "/planos",
  });

// A tela diz "veja se já foi salvo", e a ficha continuava em "Sem plano" com o plano ligado no banco.
describe.each([
  ["Ligar a um plano", "Cancelar", plan(false)],
  ["Trocar de plano", "Cancelar", plan(true)],
  ["Encerrar plano", "Cancelar", plan(true)],
  ["Anular ligação", "Voltar", plan(true)],
  [
    "Anular ligação",
    "Voltar",
    createElement(VoidPastSubscription, {
      slug: "academia-demo",
      subscriptionId: "l0",
      label: "Adulto",
      notice: { effect: "Sai da conta.", next: "Ligue de novo." },
      billedCompetences: [],
      voided: false,
    }),
  ],
  [
    "Corrigir último dia",
    "Voltar",
    createElement(CorrectLastDay, {
      slug: "academia-demo",
      subscriptionId: "l0",
      label: "Adulto",
      endsOn: "2027-02-28",
      limits: { earliest: "2026-12-01", latest: "2027-02-27", billed: null },
    }),
  ],
])("%s, sem resposta do servidor", (open, close, node) => {
  beforeEach(() => mount(node));

  it("fechar atualiza a ficha, e fechar sem ter enviado não", async () => {
    await click(open);
    await click(close);
    expect(nav.refresh).not.toHaveBeenCalled();
    await click(open);
    await send({});
    expect(reads("Não recebemos a resposta do servidor.")).toBe(true);
    expect(nav.refresh).not.toHaveBeenCalled(); // com o formulário aberto, a tela não muda
    await click(close);
    expect(nav.refresh).toHaveBeenCalledOnce();
    // A recusa de antes já foi vista.
    await click(open);
    await click(close);
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it("e também a resposta que se perde com o formulário já fechado", async () => {
    server.script = ["hang-lose"];
    await click(open);
    await send({});
    // Hoje o botão para durante o envio: isto é a rede para o dia em que ele soltar antes.
    expect(props(button(close)).disabled).toBe(true);
    await act(async () => props(button(close)).onClick({}));
    expect(nav.refresh).not.toHaveBeenCalled();
    await act(async () => server.release?.());
    expect(nav.refresh).toHaveBeenCalledOnce();
  });
});

it("ligar a um plano: só a mensalidade gerada no próprio mês ganha 7 dias", async () => {
  await mount(plan(false));
  await click("Ligar a um plano");
  await pickMonth("other");
  expect(reads("Gerada naquele mesmo mês, com o vencimento já passado, ela vence em 7 dias.")).toBe(
    true,
  );
});

it("ligar a um plano: vem o mês que vem, e cada escolha diz quando é a primeira", async () => {
  await mount(plan(false));
  await click("Ligar a um plano");
  // Um campo só com a data, seja qual for a escolha: é ele que vai no envio.
  const starts = () => {
    const fields = box.all().filter((e) => props(e)?.name === "startsOn");
    expect(fields).toHaveLength(1);
    return props(fields[0]!).value;
  };
  expect(starts()).toBe("2027-01-01");
  expect(reads("Janeiro de 2027, vence em 10/01/2027.")).toBe(true);
  expect(reads("Dezembro de 2026, vence em 29/12/2026 se for gerada hoje.")).toBe(true);
  await pickMonth("this");
  expect(starts()).toBe("2026-12-22");
  await pickMonth("other");
  expect(starts()).toBe("2026-12-22");
  const date = box.all().find((e) => props(e)?.name === "startsOn")!;
  await act(async () => props(date).onChange({ target: { value: "2027-02-20" } }));
  expect(starts()).toBe("2027-02-20");
  expect(reads("Fevereiro de 2027, vence em 20/02/2027.")).toBe(true);
  await pickMonth("next");
  expect(starts()).toBe("2027-01-01");
});

describe("Gerar mensalidades", () => {
  const student = { id: "a1", name: "Ana Fictícia", status: "inactive" as const };
  const noPlan = { id: "a9", name: "Eva Fictícia", status: "active" as const };
  const trial = { id: "a8", name: "Gil Fictício", status: "experimental" as const, days: 14 };
  const element = (over: Partial<GenerationPreview>, past = false, withoutPlan = [noPlan]) =>
    createElement(GenerateInvoices, {
      slug: "academia-demo",
      month: "2026-12",
      monthLabel: "dezembro de 2026",
      past,
      withoutPlan,
      trial: [trial],
      canChangeStatus: true,
      preview: {
        toCreate: 0,
        students: [],
        totalCents: 0,
        dueDates: [],
        moved: 0,
        movedDueOn: "2026-12-29",
        left: [],
        onLeave: [],
        toCancel: [],
        cancelled: [],
        alreadyGenerated: 0,
        zeroAmount: 0,
        nextPlanMonth: null,
        ...over,
      },
    });
  const generate = (over: Partial<GenerationPreview>, past = false) => mount(element(over, past));
  const cancelled = {
    ...student,
    amountCents: 15000,
    dueOn: "2026-12-28",
    moved: false,
    invoiceIds: ["i1", "i2"],
  };
  const shownIds = () =>
    box
      .all()
      .filter((e) => e.name === "cancelledInvoice")
      .map((e) => e.value);
  /** Os links dos alunos, sem o de quem está sem plano (que fica em toda tela deste teste). */
  const links = () =>
    box
      .all()
      .filter((e) => e.localName === "a" && ![noPlan.name, trial.name].includes(e.textContent));
  const withoutPlanShown = () =>
    reads("Ativos sem plano (1)") &&
    reads(noPlan.name) &&
    reads("Experimentais sem plano (1)") &&
    reads(`${trial.name} entrou há 14 dias`);

  it("a confirmação do mês diz quantas e quanto; a de Gerar de novo soma as duas partes", async () => {
    await generate({ toCreate: 104, totalCents: 1560000, cancelled: [cancelled] });
    await click("Gerar mensalidades de");
    expect(
      reads(
        "Confirma a geração de 104 mensalidades de dezembro de 2026, no total de R$ 15.600,00?",
      ),
    ).toBe(true);
    await click("Voltar");
    await click("Gerar de novo para ele");
    expect(reads("Total: R$ 15.750,00 em 105 mensalidades.")).toBe(true);
    expect(reads("Confirma a geração")).toBe(false);
  });

  it("alguém gerou o mês em outra tela: a pergunta sai, em vez de confirmar zero", async () => {
    await generate({ toCreate: 2, totalCents: 30000 });
    await click("Gerar mensalidades de");
    expect(button("Confirmar geração")).toBeDefined();
    await act(async () => root.render(element({ alreadyGenerated: 2 })));
    expect(button("Confirmar geração")).toBeUndefined();
    expect(reads("Nada a gerar em dezembro de 2026 agora.")).toBe(true);
  });

  it("os ativos e os experimentais sem plano ficam na tela antes, na confirmação, no resultado e depois", async () => {
    await generate({ toCreate: 1, totalCents: 15000 });
    expect(withoutPlanShown()).toBe(true);
    await click("Gerar mensalidades de");
    expect(withoutPlanShown()).toBe(true);
    await send({ competence: "2026-12" });
    await act(async () => root.render(element({ alreadyGenerated: 1 })));
    expect(reads("1 mensalidade gerada.")).toBe(true);
    expect(withoutPlanShown()).toBe(true);
    // Ligado o plano, o nome sai.
    await act(async () => root.render(element({ alreadyGenerated: 1 }, false, [])));
    expect(reads("Ativos sem plano")).toBe(false);
  });

  it("quem ouve a tela: o botão que recebe o foco traz a pergunta, com quantas e quanto", async () => {
    await generate({ toCreate: 2, totalCents: 30000, cancelled: [cancelled] });
    const heard = () => {
      const id = button("Confirmar geração")!.getAttribute("aria-describedby");
      return box.all().find((e) => e.getAttribute("id") === id)?.textContent;
    };
    await click("Gerar mensalidades de");
    expect(heard()).toBe(
      "Confirma a geração de 2 mensalidades de dezembro de 2026, no total de R$ 300,00?",
    );
    await click("Voltar");
    await click("Gerar de novo para ele");
    expect(heard()).toMatch(
      /^Gerar de novo para o aluno.*Total: R\$ 450,00 em 3 mensalidades\. Vencimento: 28\/12\.$/,
    );
  });

  it("a confirmação leva a conta que a pessoa leu; recusada, a pergunta passa a valer para a nova", async () => {
    const shown = () => box.all().find((e) => e.name === "shownTotal")?.value;
    const dueDates = [{ dueOn: "2026-12-10", count: 1 }];
    await generate({ toCreate: 1, totalCents: 15000, dueDates, cancelled: [cancelled] });
    await click("Gerar de novo para ele");
    expect(shown()).toBe("2/30000 1/2026-12-10 1/2026-12-28");
    await click("Voltar");
    await click("Gerar mensalidades de");
    expect(shown()).toBe("1/15000 1/2026-12-10");
    server.stale = true;
    await send({ competence: "2026-12" });
    const now = { toCreate: 2, totalCents: 114000, dueDates: [{ dueOn: "2026-12-20", count: 2 }] };
    await act(async () => root.render(element(now)));
    expect(reads("A lista mudou.")).toBe(true);
    expect(reads("Confirma a geração de 2 mensalidades")).toBe(true);
    expect(shown()).toBe("2/114000 2/2026-12-20");
  });

  it("sem conseguir conferir antes, não há conta para comparar", async () => {
    await mount(
      createElement(GenerateInvoices, {
        slug: "academia-demo",
        month: "2026-12",
        monthLabel: "dezembro de 2026",
        past: false,
        withoutPlan: null,
        preview: null,
      }),
    );
    await click("Gerar mensalidades de");
    expect(button("Confirmar geração")).toBeDefined();
    expect(box.all().some((e) => e.name === "shownTotal")).toBe(false);
  });

  it("afastado entre os que tiveram a mensalidade cancelada: a lista diz que ele está afastado", async () => {
    const away = { ...cancelled, id: "a2", name: "João Fictício", status: "on_leave" as const };
    const active = { ...cancelled, id: "a3", name: "Lia Fictícia", status: "active" as const };
    await generate({ cancelled: [cancelled, away, active] });
    expect(
      reads("Ana Fictícia (aluno inativo), João Fictício (aluno afastado), Lia Fictícia."),
    ).toBe(true);
  });

  it("a geração de sempre não pede as canceladas; Gerar de novo pede, depois de confirmar", async () => {
    await generate({ toCreate: 2, cancelled: [cancelled] });
    expect(reads("1 aluno teve a mensalidade deste mês cancelada:")).toBe(true);
    expect(reads("Ana Fictícia (aluno inativo)")).toBe(true);
    expect(links().map((a) => a.getAttribute("href"))).toEqual([
      "/app/academia-demo/students/a1#mensalidades",
    ]);
    await click("Gerar mensalidades de");
    expect(shownIds()).toEqual([]);
    await click("Voltar");
    await click("Gerar de novo para ele");
    expect(server.generated).toEqual([]);
    expect(reads("Junto, saem 2 mensalidades que ainda faltam neste mês.")).toBe(true);
    expect(shownIds()).toEqual(["i1", "i2"]); // as canceladas dos nomes que estão na tela
  });

  it("lista que mudou: o aviso fica, e a confirmação passa a valer para os nomes novos", async () => {
    await generate({ cancelled: [cancelled] });
    await click("Gerar de novo para ele");
    server.stale = true;
    await send({ competence: "2026-12" });
    const bia = { ...cancelled, id: "a2", name: "Bia Fictícia", invoiceIds: ["i3"] };
    await act(async () => root.render(element({ cancelled: [cancelled, bia] })));
    expect(reads("A lista mudou.")).toBe(true);
    expect(reads("Gerar de novo para os 2 alunos")).toBe(true);
    expect(shownIds()).toEqual(["i1", "i2", "i3"]);
    // Ninguém mais com a mensalidade cancelada: a confirmação sai, e o aviso continua.
    await act(async () => root.render(element({ alreadyGenerated: 2 })));
    expect(reads("A lista mudou.")).toBe(true);
    expect(button("Confirmar geração")).toBeUndefined();
  });

  it("depois de gerar o mês, os nomes das canceladas continuam junto do botão", async () => {
    await generate({ toCreate: 2, cancelled: [cancelled] });
    await click("Gerar mensalidades de");
    await send({ competence: "2026-12" });
    await act(async () => root.render(element({ alreadyGenerated: 2, cancelled: [cancelled] })));
    expect(reads("1 mensalidade gerada.")).toBe(true);
    expect(button("Gerar de novo para ele")).toBeDefined();
    expect(reads("1 aluno teve a mensalidade deste mês cancelada: Ana Fictícia")).toBe(true);
  });

  it("quem o texto manda cancelar depois de gerar: o nome troca de grupo, e fica até alguém cancelar", async () => {
    const ahead = { ...student, endsOn: null, exit: "ahead" as const };
    await generate({ toCreate: 1, left: [ahead] }, true);
    expect(reads("cancele a mensalidade dele depois de gerar.")).toBe(true);
    await click("Gerar mensalidades de");
    await send({ competence: "2026-12" });
    const generated = { alreadyGenerated: 1, toCancel: [student] };
    await act(async () => root.render(element(generated, true)));
    // Na resposta e, depois, na forma curta de quem abre a tela.
    for (const answered of [true, false]) {
      expect(reads("1 mensalidade gerada.")).toBe(answered);
      expect(reads("serão cobrados")).toBe(false);
      expect(reads("Falta cancelar a mensalidade (1)")).toBe(true);
      expect(links().map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
        ["Ana Fictícia", "/app/academia-demo/students/a1#mensalidades"],
      ]);
      await act(async () => root.unmount());
      await generate(generated, true);
    }
    await act(async () => root.render(element({ alreadyGenerated: 1 }, true)));
    expect(reads("Falta cancelar")).toBe(false);
  });

  it("só canceladas: não diz que o aluno já tem a mensalidade, e oferece só gerar de novo", async () => {
    await generate({ cancelled: [cancelled] });
    expect(reads("Nada a gerar em dezembro de 2026 agora.")).toBe(true);
    expect(reads("já tem a mensalidade")).toBe(false);
    expect(button("Gerar mensalidades de")).toBeUndefined();
    expect(button("Gerar de novo para ele")).toBeDefined();
  });

  it("quem saiu é citado, com o link para a ficha", async () => {
    await generate({ toCreate: 1, left: [{ ...student, endsOn: null, exit: "end" }] });
    expect(reads("Inativos e cancelados que serão cobrados (1)")).toBe(true);
    expect(links().map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Ana Fictícia", "/app/academia-demo/students/a1#mensalidades"],
    ]);
  });

  it("mês que já passou: avisa que nascem vencidas, só quando há o que gerar", async () => {
    await generate({ toCreate: 1 }, true);
    expect(reads("Este mês já passou")).toBe(true);
    await act(async () => root.unmount());
    await generate({ alreadyGenerated: 3 }, true);
    expect(reads("Este mês já passou")).toBe(false);
    expect(button("Gerar")).toBeUndefined();
  });
});
