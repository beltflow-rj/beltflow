import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionState } from "@/lib/forms";

// Os campos param enquanto o envio está no ar (FormFields). Com sinal fraco, quem corrigia 150 para 100 via o 150
// voltar com a recusa, sem aviso, e o segundo toque registrava 150; nos números de antes, 81 virava 815. Os formulários
// são os reais; só a Server Action é trocada, por uma que espera. No navegador: tests/e2e/phone-feedback.spec.ts.

const server = vi.hoisted(() => ({ answer: (_: object) => {} }));
const waits = vi.hoisted(
  () => () => new Promise<never>((resolve) => (server.answer = resolve as never)),
);
const status = vi.hoisted(() => ({ pending: false }));

vi.mock("react-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-dom")>()),
  // O teste chama a ação sem passar pelo <form>, e o React não o marca como em envio.
  useFormStatus: () => status,
}));
vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push() {}, refresh() {} }),
}));
vi.mock("@/features/finance/actions", () => ({
  cancelInvoiceAction: waits,
  recordPaymentAction: waits,
  reversePaymentAction: waits,
  subscribeStudentAction: waits,
  endSubscriptionAction: waits,
  voidSubscriptionAction: waits,
}));

const { DiscountForm, PaymentForm, PlanForm } = await import("@/components/billing/sheet-forms");
const { InvoiceActions } = await import("@/components/finance/invoices/invoice-actions");
const { PlanForm: MembershipPlanForm } = await import("@/components/finance/plans/plan-form");
const { RecordPayment, ReversePayment } =
  await import("@/components/finance/student/payment-controls");
const { SubscriptionControls } = await import("@/components/finance/student/subscription-controls");
const { BaselineEditor } = await import("@/components/results/baseline-form");

type El = {
  localName: string;
  name: string;
  type: string;
  textContent: string;
  value: string;
  defaultValue: string;
  contains: (el: El) => boolean;
  hasAttribute: (name: string) => boolean;
  all: () => El[];
};
let box: El;
let root: Root;
const all = (tag: string) => box.all().filter((el) => el.localName === tag);
const button = (label: string) => all("button").find((el) => el.textContent === label)!;
const click = (label: string) => act(async () => props(button(label)).onClick());
const field = (name: string) => box.all().find((el) => el.name === name)!;
const render = (node: ReactNode) => act(async () => root.render(node));
async function mount(node: ReactNode) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await render(node);
}
/** O campo está parado: o navegador para tudo o que mora num <fieldset disabled>. */
const stopped = (el: El) =>
  all("fieldset").some((group) => group.hasAttribute("disabled") && group.contains(el));
async function send(form: El, fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  await act(async () => startTransition(() => props(form).action(data)));
}
const answer = (state: ActionState) => act(async () => server.answer(state));

const invoice = () =>
  createElement(InvoiceActions, {
    slug: "academia-demo",
    today: "2026-12-25",
    actions: { pay: true, cancel: true, cancelNeedsReversal: false },
    invoice: {
      id: "i1",
      studentName: "Ana Fictícia",
      studentArchived: false,
      monthLabel: "dezembro de 2026",
      amountCents: 15000,
      paidCents: 0,
      balanceCents: 15000,
    },
  });
const payment = () =>
  createElement(RecordPayment, {
    slug: "academia-demo",
    invoiceId: "i1",
    label: "dezembro de 2026",
    balanceCents: 15000,
    payable: true,
    today: "2026-12-25",
  });

const reversal = () =>
  createElement(ReversePayment, {
    slug: "academia-demo",
    paymentId: "p1",
    label: "R$ 90,00 em 05/12/2026",
    reversed: false,
  });

const FORMS: {
  name: string;
  node: () => ReactNode;
  opens?: string;
  sent: Record<string, string>;
}[] = [
  {
    name: "pagamento na ficha do aluno",
    node: payment,
    opens: "Registrar pagamento",
    sent: { amount: "120,00", paidOn: "2026-12-24", method: "cash", reference: "Recibo 1" },
  },
  {
    name: "estorno",
    node: reversal,
    opens: "Estornar",
    sent: { reason: "Lançado em dobro" },
  },
  {
    name: "pagamento na lista do Financeiro",
    node: invoice,
    opens: "Registrar pagamento: Ana Fictícia, dezembro de 2026",
    sent: { amount: "120,00", paidOn: "2026-12-24", method: "cash", reference: "Recibo 1" },
  },
  {
    name: "cancelar mensalidade",
    node: invoice,
    opens: "Cancelar mensalidade: Ana Fictícia, dezembro de 2026",
    sent: { reason: "Cobrança errada" },
  },
  {
    name: "plano da academia",
    node: () =>
      createElement(MembershipPlanForm, {
        mode: "create",
        action: waits,
        defaults: { name: "", amount: "", description: "" },
        listHref: "/planos",
      }),
    sent: { name: "Mensal", amount: "150,00", description: "Três treinos" },
  },
  {
    name: "desconto da assinatura",
    node: () =>
      createElement(DiscountForm, {
        action: waits,
        discount: { percent: null, cents: null, until: null },
      }),
    sent: {
      discountKind: "fixed",
      discountValue: "20,00",
      discountUntil: "2027-03-01",
      reason: "Combinado",
    },
  },
  {
    name: "plano da plataforma",
    node: () =>
      createElement(PlanForm, {
        action: waits,
        idPrefix: "start",
        name: "Start",
        priceCents: 7990,
        studentLimit: 50,
        features: [],
      }),
    sent: { name: "Start", price: "89,90", studentLimit: "60" },
  },
  {
    name: "números de antes",
    node: () =>
      createElement(BaselineEditor, { save: waits, clear: waits, initial: {}, saved: false }),
    sent: { activeStudents: "81", period: "dezembro de 2026" },
  },
];

beforeEach(() => {
  status.pending = false;
});
afterEach(async () => {
  // O React junta as ações no ar: uma que ficasse sem resposta seguraria as dos testes seguintes.
  await answer({ status: "idle" });
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe.each(FORMS)("$name", ({ node, opens, sent }) => {
  beforeEach(async () => {
    await mount(node());
    if (opens) await click(opens);
  });
  const open = () => all("form")[0]!;
  /** Os campos em que a pessoa escreve ou escolhe. */
  const typed = () =>
    open()
      .all()
      .filter((el) => /^(input|select|textarea)$/.test(el.localName) && el.type !== "hidden");

  it("os campos param com o envio no ar, e voltam com a recusa e o que foi enviado", async () => {
    expect(typed().length).toBeGreaterThan(0);
    expect(typed().filter(stopped)).toEqual([]);
    await send(open(), sent);
    expect(typed().filter((el) => !stopped(el))).toEqual([]);
    await answer({ status: "error", message: "Não foi possível salvar.", values: sent });
    expect(typed().filter(stopped)).toEqual([]);
    for (const [name, value] of Object.entries(sent)) {
      const el = field(name);
      expect(el.localName === "select" ? props(el).defaultValue : el.defaultValue, name).toBe(
        value,
      );
    }
  });
});

// Na ficha, "Voltar" fecha com o envio no ar. A folha da lista fica travada, mas o navegador a fecha com o Esc repetido.
it.each([
  ["na ficha", payment, "Registrar pagamento", "Registrando…"],
  ["na lista", invoice, "Registrar pagamento: Ana Fictícia, dezembro de 2026", "Registrando…"],
  ["no estorno", reversal, "Estornar", "Estornando…"],
])(
  "fechado e aberto de novo no meio do envio, %s: continua parado, e mostra o que está no ar",
  async (_, node, opens, sending) => {
    const sent = { amount: "40,00", reason: "Lançado em dobro" };
    // Aqui, o <textarea> só guarda o texto como valor padrão.
    const shown = () => field("amount")?.value ?? field("reason").defaultValue;
    const expected = node === reversal ? sent.reason : sent.amount;
    await mount(node());
    await click(opens);
    await send(all("form")[0]!, sent);
    await click("Voltar");
    await click(opens);
    // O valor sugerido (R$ 150,00) ao lado de "Registrando…" diria que é ele que está sendo registrado.
    expect(shown()).toBe(expected);
    expect(all("fieldset")[0]!.hasAttribute("disabled")).toBe(true);
    expect(props(button(sending)).disabled).toBe(true);
    await answer({ status: "error", message: "Não deu.", values: sent });
    expect(shown()).toBe(expected);
    expect(all("fieldset")[0]!.hasAttribute("disabled")).toBe(false);
    expect(button(sending)).toBeUndefined();
  },
);

// O plano e o desconto moram em estado: o que volta é o enviado, e o "valor previsto" acompanha.
it("ligar a um plano com desconto em reais: para no envio, também reaberto no meio dele, e a recusa traz o que foi enviado", async () => {
  await mount(
    createElement(SubscriptionControls, {
      slug: "academia-demo",
      studentId: "s1",
      current: null,
      lastEnded: null,
      plans: [{ id: "p1", name: "Mensal", amountCents: 15000 }],
      today: "2026-12-25",
      defaultDueDay: 10,
      canSubscribe: true,
      plansHref: "/planos",
    }),
  );
  const sent = {
    planId: "p1",
    startsOn: "2026-12-25",
    discountKind: "fixed",
    discountAmount: "30,00",
    dueDay: "",
    notes: "",
  };
  const stops = () => all("fieldset").map((group) => group.hasAttribute("disabled"));
  await click("Ligar a um plano");
  expect(stops()).toEqual([false]);
  await send(all("form")[0]!, sent);
  expect(stops()).toEqual([true]);
  await click("Cancelar");
  await click("Ligar a um plano");
  expect(stops()).toEqual([true]);
  expect(field("discountAmount").value).toBe("30,00");
  expect(box.textContent).toContain("R$ 120,00");
  expect(props(button("Salvando…")).disabled).toBe(true);
  await answer({ status: "error", message: "Não deu.", values: sent });
  expect(stops()).toEqual([false]);
  expect(field("discountAmount").value).toBe("30,00");
});

it("a fatura da BeltFlow: com o envio no ar, Voltar não traz os campos de volta", async () => {
  const values = { amount: "30,00", paidOn: "2026-12-25", method: "pix", reference: "" };
  vi.stubGlobal(
    "FormData",
    class extends FormData {
      constructor() {
        super();
        for (const [name, value] of Object.entries(values)) this.set(name, value);
      }
    },
  );
  const bill = () =>
    createElement(PaymentForm, {
      action: waits,
      idPrefix: "pay",
      balanceCents: 7990,
      today: "2026-12-25",
      periodLabel: "dezembro de 2026",
      academyName: "Academia Sintética",
    });
  await mount(bill());
  await click("Revisar pagamento");
  expect(props(button("Voltar")).disabled).toBeFalsy();
  status.pending = true;
  await render(createElement("div", null, bill()));
  await click("Revisar pagamento");
  expect(props(button("Voltar")).disabled).toBe(true);
});

it("números de antes: com Apagar no ar, a folha inteira para, e não só os campos", async () => {
  await mount(
    createElement(BaselineEditor, {
      save: waits,
      clear: waits,
      initial: { activeStudents: "81" },
      saved: true,
    }),
  );
  await click("Apagar números de antes");
  await send(all("form")[1]!, {});
  expect(stopped(field("activeStudents"))).toBe(true);
  // Com os campos parados, um "Salvar" sairia vazio.
  expect(props(button("Salvar números")).disabled).toBe(true);
  await answer({ status: "error", message: "Não deu." });
  expect(stopped(field("activeStudents"))).toBe(false);
  expect(props(button("Salvar números")).disabled).toBeFalsy();
});
