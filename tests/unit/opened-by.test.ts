import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// Cada um com a sua conta (Sprint 18a): o que grava em nome de alguém leva o id de quem abriu o app nesta aba. A
// recusa mora nas ações (finance-actions-scope, attendance-missed-rolls-action, finance-batch-payments): aqui, que os
// formulários de verdade mandam o id, e que a tela que se atualiza com a sessão de outra conta não o troca.

const sent = vi.hoisted(() => ({ by: {} as Record<string, unknown> }));
/** A ação falsa guarda o argumento de quem abriu, pela posição dele no bind. */
const keeps = vi.hoisted(() => (name: string, at: number) => async (...args: unknown[]) => {
  sent.by[name] = args[at];
  return { status: "error", message: "Recusado." } as never;
});

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push() {}, refresh() {} }),
}));
vi.mock("@/features/attendance/actions", () => ({
  openSessionAction: keeps("abrir", 1),
  skipMissedRollAction: keeps("não houve aula", 1),
}));
vi.mock("@/features/finance/actions", () => ({
  recordPaymentAction: keeps("pagamento", 2),
  reversePaymentAction: keeps("estorno", 2),
  cancelInvoiceAction: keeps("cancelamento", 2),
}));

const { OpenedByProvider } = await import("@/components/app/opened-by");
const { DaySlotOpenForm } = await import("@/components/classes/day-slot-open-form");
const { MissedRollActions } = await import("@/components/classes/missed-roll-actions");
const { InvoiceActions } = await import("@/components/finance/invoices/invoice-actions");
const { RecordPayment, ReversePayment } =
  await import("@/components/finance/student/payment-controls");
const { ExtraSessionForm } =
  await import("../../src/app/app/[academySlug]/attendance/extra-session-form");

type El = { localName: string; textContent: string; all: () => El[] };
let box: El;
let root: Root;

const render = (userId: string, form: ReactNode) =>
  act(async () =>
    root.render(
      createElement(OpenedByProvider, { userId } as Parameters<typeof OpenedByProvider>[0], form),
    ),
  );
async function mount(userId: string, form: ReactNode) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await render(userId, form);
}
const all = (tag: string) => box.all().filter((el) => el.localName === tag);
const click = (label: string) =>
  act(async () => props(all("button").find((el) => el.textContent.startsWith(label))!).onClick({}));
const send = () =>
  act(async () => startTransition(() => props(all("form")[0]!).action(new FormData())));

afterEach(async () => {
  await act(async () => root.unmount());
  sent.by = {};
});

const slot = { classId: "t1", scheduleId: "h1", sessionDate: "2026-12-23", context: "Treino" };
const payment = { slug: "a", invoiceId: "m1", label: "dezembro", balanceCents: 15000 };
const invoice = {
  ...{ id: "m1", studentName: "Theo", studentArchived: false, monthLabel: "dezembro" },
  ...{ amountCents: 15000, paidCents: 0, balanceCents: 15000 },
};
const extra = {
  ...{ slug: "a", classes: [{ id: "t1", name: "Infantil" }], defaultDate: "2026-12-23" },
  ...{ bounds: { min: "2026-11-23", max: "2026-12-23" }, dateHint: null },
};
const rowActions = { pay: true, cancel: true, cancelNeedsReversal: false };

const FORMS: { name: string; form: () => ReactNode; open?: string }[] = [
  { name: "abrir", form: () => createElement(DaySlotOpenForm, { slug: "a", ...slot }) },
  { name: "abrir", form: () => createElement(ExtraSessionForm, extra) },
  {
    name: "não houve aula",
    form: () => createElement(MissedRollActions, { slug: "a", rowId: "l1", ...slot }),
    open: "Não houve aula",
  },
  {
    name: "pagamento",
    form: () => createElement(RecordPayment, { ...payment, payable: true, today: "2026-12-23" }),
    open: "Registrar pagamento",
  },
  {
    name: "estorno",
    form: () =>
      createElement(ReversePayment, { slug: "a", paymentId: "p1", label: "x", reversed: false }),
    open: "Estornar",
  },
  ...[
    { name: "pagamento", open: "Registrar pagamento" },
    { name: "cancelamento", open: "Cancelar mensalidade" },
  ].map((sheet) => ({
    ...sheet,
    form: () =>
      createElement(InvoiceActions, {
        ...{ slug: "a", invoice, today: "2026-12-23" },
        actions: rowActions as Parameters<typeof InvoiceActions>[0]["actions"],
      }),
  })),
];

describe("o id de quem abriu o app nesta aba", () => {
  it.each(FORMS.map((f, i) => [`${f.name} (${i})`, f] as const))(
    "%s: vai o de quem abriu, também depois de a tela se atualizar com outra conta",
    async (_, { name, form, open }) => {
      await mount("ana", form());
      if (open) await click(open);
      await send();
      expect(sent.by).toEqual({ [name]: "ana" });
      // Beto entrou noutra aba, e a página se atualizou: o layout agora traz o id dele.
      await render("beto", form());
      sent.by = {};
      await send();
      expect(sent.by).toEqual({ [name]: "ana" });
    },
  );

  it("fora da academia não há id, e o servidor recusa", async () => {
    const el = doc.createElement("div");
    doc.body.appendChild(el);
    box = el;
    root = createRoot(el);
    await act(async () => root.render(createElement(DaySlotOpenForm, { slug: "a", ...slot })));
    await send();
    expect(sent.by).toEqual({ abrir: "" });
  });
});
