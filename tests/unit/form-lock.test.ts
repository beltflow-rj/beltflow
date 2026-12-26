import { doc, props } from "./support/mini-dom";

import { readFileSync } from "node:fs";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { planValues } from "@/features/billing/schemas";
import type { ActionState } from "@/lib/forms";

// Os campos param enquanto o envio está no ar (FormFields). Com sinal fraco, quem corrigia 150 para 100 via o 150
// voltar com a recusa, sem aviso, e o segundo toque registrava 150; nos números de antes, 81 virava 815. "Voltar" e
// "Cancelar" param junto: o plano encerrado por engano parecia desfeito. Os formulários são os reais; só a Server
// Action é trocada, por uma que espera. No navegador: tests/e2e/phone-feedback.spec.ts.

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
  correctSubscriptionEndAction: waits,
  generateInvoicesAction: waits,
  recordPaymentAction: waits,
  reversePaymentAction: waits,
  subscribeStudentAction: waits,
  endSubscriptionAction: waits,
  voidSubscriptionAction: waits,
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/features/attendance/actions", () => ({
  openSessionAction: waits,
  skipMissedRollAction: waits,
}));
vi.mock("@/features/certificates/actions", () => ({
  issueCertificateAction: waits,
  issueCertificatesForDateAction: waits,
  revokeCertificateAction: waits,
}));
vi.mock("@/features/graduation/actions", () => ({
  setGraduationApproverAction: waits,
  voidGraduationAction: waits,
}));
vi.mock("@/features/students/actions", () => ({ addNoteAction: waits }));
vi.mock("@/features/team/actions", () => ({
  changeMemberRoleAction: waits,
  inviteMemberAction: waits,
  removeMemberAction: waits,
  revokeInvitationAction: waits,
}));
// As duas peças do Radix precisam de um navegador: aqui, a folha só abre e fecha, e o papel é um <select> comum.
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
vi.mock("@/components/ui/select", () => {
  type Select = { name: string; defaultValue?: string; children: ReactNode };
  return {
    Select: ({ name, defaultValue, children }: Select) =>
      createElement("select", { name, defaultValue }, children),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: Select) => children,
    SelectItem: (all: object) => createElement("option", all),
  };
});

const { ContactForm: AlertContactForm } = await import("@/components/actions/alert-actions");
const { ArchiveChampionshipControl } = await import("@/components/championships/archive-control");
const { MissedRollActions } = await import("@/components/classes/missed-roll-actions");
const { QuickContactForm } = await import("@/components/leads/contact-form");
const { LostForm } = await import("@/components/leads/stage-forms");
const { BillingFeedbackProvider, BillingSheet } =
  await import("@/components/billing/billing-sheet");
const { BillingSettingsForm } = await import("@/components/billing/billing-settings-form");
const {
  ChangePlanForm,
  DiscountForm,
  ExtendTrialForm,
  GenerateInvoicesForm,
  PaymentForm,
  PlanForm,
  TermsForm,
} = await import("@/components/billing/sheet-forms");
const { IssueCertificate } = await import("@/components/certificates/issue-certificate");
const { IssueCertificatesForDate } = await import("@/components/certificates/issue-for-date");
const { RevokeCertificate } = await import("@/components/certificates/revoke-certificate");
const { GenerateInvoices } = await import("@/components/finance/invoices/generate-invoices");
const { InvoiceActions } = await import("@/components/finance/invoices/invoice-actions");
const { DueDayForm } = await import("@/components/finance/plans/due-day-form");
const { PlanForm: MembershipPlanForm } = await import("@/components/finance/plans/plan-form");
const { CorrectLastDay } = await import("@/components/finance/student/correct-last-day");
const { RecordPayment, ReversePayment } =
  await import("@/components/finance/student/payment-controls");
const { SubscriptionControls } = await import("@/components/finance/student/subscription-controls");
const { VoidPastSubscription } = await import("@/components/finance/student/void-subscription");
const { BaselineEditor } = await import("@/components/results/baseline-form");
const { SettingsForm } = await import("../../src/app/app/[academySlug]/settings/settings-form");
const { NoteForm } = await import("../../src/app/app/[academySlug]/students/[studentId]/note-form");
const { VoidGraduation } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/void-graduation");
const { ApproverSwitch } = await import("../../src/app/app/[academySlug]/team/approver-switch");
const { InviteForm } = await import("../../src/app/app/[academySlug]/team/team-forms");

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
/** Como no navegador: o botão parado não responde. */
const click = (label: string) =>
  act(async () => {
    if (props(button(label)).disabled) throw new Error(`"${label}" está parado`);
    props(button(label)).onClick();
  });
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

const subscription = (current: boolean) =>
  createElement(SubscriptionControls, {
    slug: "academia-demo",
    studentId: "s1",
    current: current
      ? {
          id: "l1",
          planName: "Mensal",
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
    plans: [{ id: "p1", name: "Mensal", amountCents: 15000 }],
    today: "2026-12-25",
    defaultDueDay: 10,
    canSubscribe: true,
    plansHref: "/planos",
  });

/** Um formulário da plataforma, na folha dele. A confirmação aparece no topo da página. */
const inSheet = (form: ReactNode) =>
  createElement(
    BillingFeedbackProvider,
    null as never,
    // O TypeScript pede `children` nas props; quem vale é o terceiro argumento.
    createElement(
      BillingSheet,
      { triggerLabel: "x", title: "x" } as Parameters<typeof BillingSheet>[0],
      form,
    ),
  );
const discount = (cents: number | null = null) =>
  inSheet(
    createElement(DiscountForm, {
      action: waits,
      discount: { percent: null, cents, until: cents === null ? null : "2027-03-01" },
    }),
  );
const bill = (balanceCents = 7990) =>
  inSheet(
    createElement(PaymentForm, {
      action: waits,
      idPrefix: "pay",
      balanceCents,
      today: "2026-12-25",
      periodLabel: "dezembro de 2026",
      academyName: "Academia Sintética",
    }),
  );

const FORMS: {
  name: string;
  node: () => ReactNode;
  opens?: string;
  sent: Record<string, string>;
}[] = [
  {
    name: "encerrar plano",
    node: () => subscription(true),
    opens: "Encerrar plano",
    sent: { endsOn: "2027-01-31" },
  },
  {
    name: "anular a ligação de agora",
    node: () => subscription(true),
    opens: "Anular ligação",
    sent: { reason: "Ligado no aluno errado" },
  },
  {
    name: "anular a ligação de um plano anterior",
    node: () =>
      createElement(VoidPastSubscription, {
        slug: "academia-demo",
        subscriptionId: "l0",
        label: "Mensal",
        notice: { effect: "Sai da conta.", next: "Ligue de novo." },
        billedCompetences: [],
        voided: false,
      }),
    opens: "Anular ligação",
    sent: { reason: "Ligado no aluno errado" },
  },
  {
    name: "corrigir último dia",
    node: () =>
      createElement(CorrectLastDay, {
        slug: "academia-demo",
        subscriptionId: "l0",
        label: "Mensal",
        endsOn: "2027-02-28",
        limits: { earliest: "2026-12-01", latest: "2027-02-27", billed: null },
      }),
    opens: "Corrigir último dia",
    sent: { endsOn: "2027-01-24" },
  },
  {
    name: "vencimento padrão",
    node: () => createElement(DueDayForm, { action: waits, defaultDueDay: 10 }),
    sent: { defaultDueDay: "5" },
  },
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
    node: discount,
    opens: "abrir",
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
      inSheet(
        createElement(PlanForm, {
          action: waits,
          idPrefix: "start",
          name: "Start",
          priceCents: 7990,
          studentLimit: 50,
          features: [],
        }),
      ),
    opens: "abrir",
    sent: { name: "Start", price: "89,90", studentLimit: "60" },
  },
  {
    name: "vencimento e carência",
    node: () =>
      inSheet(
        createElement(TermsForm, {
          action: waits,
          dueDay: 5,
          graceDays: 5,
          notes: "Combinado",
          outlook: [],
        }),
      ),
    opens: "abrir",
    sent: { dueDay: "12", graceDays: "3", notes: "Novo combinado" },
  },
  {
    name: "estender teste",
    node: () =>
      inSheet(
        createElement(ExtendTrialForm, {
          action: waits,
          trialEndsOn: "2026-12-30",
          partialInvoice: false,
        }),
      ),
    opens: "abrir",
    sent: { days: "30", reason: "Pediu mais tempo" },
  },
  {
    name: "mudar plano",
    node: () =>
      inSheet(
        createElement(ChangePlanForm, {
          action: waits,
          plans: [
            { id: "p1", label: "Start" },
            { id: "p2", label: "Pro" },
            { id: "p3", label: "Elite" },
          ],
          currentPlanId: "p1",
        }),
      ),
    opens: "abrir",
    sent: { planId: "p3", reason: "Pediu mais alunos" },
  },
  {
    name: "configurações da cobrança",
    node: () =>
      createElement(BillingSettingsForm, {
        action: waits,
        defaults: {
          paymentInstructions: "",
          supportContact: "",
          defaultTrialDays: 14,
          defaultGraceDays: 5,
        },
      }),
    sent: {
      paymentInstructions: "Pix fictício",
      supportContact: "suporte@beltflow.test",
      defaultTrialDays: "30",
      defaultGraceDays: "7",
    },
  },
  {
    name: "números de antes",
    node: () =>
      createElement(BaselineEditor, { save: waits, clear: waits, initial: {}, saved: false }),
    sent: { activeStudents: "81", period: "dezembro de 2026" },
  },
  {
    name: "observação do aluno",
    node: () => createElement(NoteForm, { slug: "academia-demo", studentId: "s1" }),
    sent: { body: "Treina de tarde" },
  },
  {
    name: "configurações da academia",
    node: () =>
      createElement(SettingsForm, {
        action: waits,
        defaults: {
          name: "Academia Um",
          timezone: "America/Sao_Paulo",
          phone: "",
          city: "",
          state: "",
        },
      }),
    sent: {
      name: "Academia Dois",
      timezone: "America/Manaus",
      phone: "(21) 99999-0000",
      city: "Niterói",
      state: "RJ",
    },
  },
  {
    name: "anular graduação",
    node: () =>
      createElement(VoidGraduation, {
        slug: "academia-demo",
        studentId: "s1",
        graduationId: "g1",
        label: "faixa azul",
      }),
    opens: "Anular graduação",
    sent: { reason: "Lançada no aluno errado" },
  },
  {
    name: "cancelar certificado",
    node: () =>
      createElement(RevokeCertificate, {
        slug: "academia-demo",
        certificateId: "c1",
        label: "nº 2026-0001",
        revoked: false,
      }),
    opens: "Cancelar certificado",
    sent: { reason: "Nome errado" },
  },
  {
    name: "convite da equipe",
    node: () =>
      createElement(InviteForm, { slug: "academia-demo", roles: ["admin", "instructor"] }),
    sent: { email: "professora@beltflow.test", role: "admin" },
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
    // Fechar não desfaz o que já saiu. O botão de envio para pelo próprio <form>.
    const aside = () =>
      open()
        .all()
        .filter((el) => el.localName === "button" && props(el).type === "button");
    expect(aside().filter((el) => !props(el).disabled)).toEqual([]);
    await answer({ status: "error", message: "Não foi possível salvar.", values: sent });
    expect(aside().filter((el) => props(el).disabled)).toEqual([]);
    expect(typed().filter(stopped)).toEqual([]);
    for (const [name, value] of Object.entries(sent)) {
      const el = field(name);
      expect(el.localName === "select" ? props(el).defaultValue : el.defaultValue, name).toBe(
        value,
      );
    }
  });
});

// Sem campo para parar, ou fora do dinheiro: fechar o passo também não desfaz o que já saiu.
it.each([
  [
    "Gerar mensalidades de dezembro de 2026",
    "Voltar",
    () =>
      createElement(GenerateInvoices, {
        slug: "academia-demo",
        month: "2026-12",
        monthLabel: "dezembro de 2026",
        preview: null,
        withoutPlan: [],
        past: false,
      }),
  ],
  [
    "Anular graduação",
    "Cancelar",
    () =>
      createElement(VoidGraduation, {
        slug: "academia-demo",
        studentId: "s1",
        graduationId: "g1",
        label: "faixa azul",
      }),
  ],
  [
    "Emitir certificado",
    "Voltar",
    () =>
      createElement(IssueCertificate, {
        slug: "academia-demo",
        graduationId: "g1",
        issuable: true,
        label: "Ana, faixa azul",
      }),
  ],
  [
    "Emitir todos desta data",
    "Voltar",
    () =>
      createElement(IssueCertificatesForDate, {
        slug: "academia-demo",
        date: "2026-12-20",
        dateLabel: "20/12/2026",
        pendingCount: 2,
      }),
  ],
  [
    "Cancelar certificado",
    "Voltar",
    () =>
      createElement(RevokeCertificate, {
        slug: "academia-demo",
        certificateId: "c1",
        label: "nº 2026-0001",
        revoked: false,
      }),
  ],
  [
    "Aprova graduações: desligado",
    "Cancelar",
    () =>
      createElement(ApproverSwitch, {
        slug: "academia-demo",
        membershipId: "m1",
        memberName: "Rita (fictícia)",
        approves: false,
      }),
  ],
])("%s: com o envio no ar, %s para", async (opens, closes, node) => {
  await mount(node());
  await click(opens);
  expect(props(button(closes)).disabled).toBe(false);
  await send(all("form")[0]!, {});
  expect(props(button(closes)).disabled).toBe(true);
});

// A folha da lista fica travada, mas o navegador a fecha com o Esc repetido.
it("na lista, fechado pelo Esc e aberto de novo no meio do envio: continua parado, e mostra o que está no ar", async () => {
  const opens = "Registrar pagamento: Ana Fictícia, dezembro de 2026";
  const sent = { amount: "40,00", paidOn: "2026-12-24", method: "pix", reference: "" };
  await mount(invoice());
  await click(opens);
  await send(all("form")[0]!, sent);
  await act(async () => props(all("dialog")[0]!).onClose());
  expect(all("form")).toEqual([]);
  await click(opens);
  // O valor sugerido (R$ 150,00) ao lado de "Registrando…" diria que é ele que está sendo registrado.
  expect(field("amount").value).toBe("40,00");
  expect(stopped(field("amount"))).toBe(true);
  expect(props(button("Registrando…")).disabled).toBe(true);
  await answer({ status: "error", message: "Não deu.", values: sent });
  expect(field("amount").value).toBe("40,00");
  expect(stopped(field("amount"))).toBe(false);
  expect(button("Registrando…")).toBeUndefined();
});

// O plano e o desconto moram em estado: o que volta é o enviado, e o "valor previsto" acompanha.
it("ligar a um plano com desconto em reais: para no envio, e a recusa traz o que foi enviado", async () => {
  await mount(subscription(false));
  const sent = {
    planId: "p1",
    startsOn: "2026-12-25",
    discountKind: "fixed",
    discountAmount: "30,00",
    dueDay: "",
    notes: "",
  };
  // O de "Primeira mensalidade" vem dentro do que trava, e para com ele.
  const stops = () =>
    all("fieldset")
      .filter((group) => !group.textContent.startsWith("Primeira mensalidade"))
      .map((group) => group.hasAttribute("disabled"));
  await click("Ligar a um plano");
  expect(stops()).toEqual([false]);
  await send(all("form")[0]!, sent);
  expect(stops()).toEqual([true]);
  expect(props(button("Salvando…")).disabled).toBe(true);
  expect(props(button("Cancelar")).disabled).toBe(true);
  await answer({ status: "error", message: "Não deu.", values: sent });
  expect(stops()).toEqual([false]);
  expect(field("discountAmount").value).toBe("30,00");
  expect(box.textContent).toContain("R$ 120,00");
  expect(props(button("Cancelar")).disabled).toBe(false);
});

// A folha da plataforma fecha com o envio no ar, e o formulário desmonta: quem guarda o envio é ela. Aberta de novo, ela
// dizia "Sem desconto", com os campos livres, e a resposta a fechava com a pessoa digitando.
describe("a folha da plataforma, fechada e aberta de novo no meio do envio", () => {
  const sent = {
    discountKind: "fixed",
    discountValue: "20,00",
    discountUntil: "2027-03-01",
    reason: "Combinado",
  };
  const typed = () => Object.fromEntries(Object.keys(sent).map((name) => [name, value(name)]));
  /** O que o campo mostra ao nascer (aqui, o <select> e o <textarea> só guardam o padrão). */
  const value = (name: string) => {
    const el = field(name);
    return el.localName === "select" ? props(el).defaultValue : el.defaultValue;
  };
  const inside = () => all("form")[0]!.textContent;
  const feedback = () => all("div").find((el) => el.hasAttribute("data-billing-feedback"));
  const reopen = async () => {
    await click("fechar");
    expect(all("form")).toEqual([]);
    await click("abrir");
  };

  it("mostra o que está no ar, com tudo parado, e a recusa aparece nela", async () => {
    await mount(discount());
    await click("abrir");
    await send(all("form")[0]!, sent);
    await reopen();
    expect(typed()).toEqual(sent);
    expect(Object.keys(sent).filter((name) => !stopped(field(name)))).toEqual([]);
    expect(props(button("Salvando…")).disabled).toBe(true);
    await answer({ status: "error", message: "Não deu.", values: sent });
    expect(inside()).toContain("Não deu.");
    expect(typed()).toEqual(sent);
    expect(stopped(field("discountValue"))).toBe(false);
    // Fechada e aberta sem envio nenhum no ar, ela começa do que a página diz.
    await reopen();
    expect(inside()).not.toContain("Não deu.");
    expect(value("discountValue")).toBe("");
  });

  it("deu certo: ela não se fecha, confirma ali e recomeça com o que ficou salvo", async () => {
    await mount(discount());
    await click("abrir");
    await send(all("form")[0]!, sent);
    await reopen();
    // A página se atualiza junto com a resposta.
    await act(async () => {
      server.answer({ status: "success", message: "Desconto salvo." });
      root.render(discount(2000));
    });
    expect(inside()).toContain("Desconto salvo.");
    expect(feedback()?.textContent).toContain("Desconto salvo.");
    expect(typed()).toEqual({ ...sent, reason: "" });
    expect(stopped(field("discountValue"))).toBe(false);
    // O envio seguinte é desta abertura: aí a resposta a fecha.
    await send(all("form")[0]!, { ...sent, discountValue: "30,00" });
    await answer({ status: "success", message: "Desconto salvo." });
    expect(all("form")).toEqual([]);
  });

  it("deu certo: o que o formulário guardou ao abrir também recomeça, e dá para estender outra vez", async () => {
    const trial = (trialEndsOn: string) =>
      inSheet(
        createElement(ExtendTrialForm, { action: waits, trialEndsOn, partialInvoice: false }),
      );
    await mount(trial("2026-12-30"));
    await click("abrir");
    await send(all("form")[0]!, { days: "7", reason: "Pediu mais tempo" });
    await reopen();
    await act(async () => {
      server.answer({ status: "success", message: "Teste estendido." });
      root.render(trial("2027-01-06"));
    });
    // A ação recusa quando o fim que vai com o envio já não é o de agora.
    expect(field("trialEndsOn").value).toBe("2027-01-06");
  });

  it("no passo de confirmação, a pergunta continua, com o que foi confirmado e o Voltar parado", async () => {
    const payment = { amount: "30,00", paidOn: "2026-12-24", method: "cash", reference: "Recibo" };
    await mount(bill());
    await click("abrir");
    await send(all("form")[0]!, payment);
    for (const time of ["antes", "depois"]) {
      const step = all("div").find((el) => el.hasAttribute("data-confirm-step"))!;
      expect(step.textContent, time).toContain("Registrar R$ 30,00 pago em 24/12/2026");
      expect(step.textContent, time).toContain("Referência: Recibo");
      expect(props(button("Voltar")).disabled, time).toBe(true);
      expect(props(button("Registrando…")).disabled, time).toBe(true);
      if (time === "antes") await reopen();
    }
    await answer({ status: "error", message: "Não deu.", values: payment });
    expect(button("Voltar")).toBeUndefined();
    expect(value("amount")).toBe("30,00");
  });

  it("Gerar faturas: volta ao mês, parado, e a resposta aparece ali", async () => {
    const period = "2027-01-01";
    const rows = [
      { academyId: "a1", slug: "a", name: "A", amountCents: 7990, dueOn: "2027-01-05" },
    ];
    const node = inSheet(
      createElement(GenerateInvoicesForm, {
        previewAction: async () =>
          ({ status: "success", message: "1 fatura a gerar.", data: { period, rows } }) as never,
        action: waits,
        defaultMonth: "2026-12",
        maxMonth: "2027-01",
      }),
    );
    await mount(node);
    await click("abrir");
    await send(all("form")[0]!, { period: "2027-01" });
    expect(button("Gerar 1 fatura")).toBeDefined();
    await send(all("form")[0]!, { period: "2027-01" });
    expect(props(button("Voltar")).disabled).toBe(true);
    await reopen();
    expect(value("period")).toBe("2027-01");
    expect(stopped(field("period"))).toBe(true);
    expect(props(button("Gerando…")).disabled).toBe(true);
    await answer({ status: "success", message: "1 fatura de janeiro de 2027 gerada: A." });
    expect(inside()).toContain("1 fatura de janeiro de 2027 gerada: A.");
    expect(stopped(field("period"))).toBe(false);
  });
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

// Fechar no meio do envio parecia desfazer o que já tinha saído (Sprint 18a). Estes não sabem do envio pelo estado, e
// sim pelo <form> em volta: CancelButton.
describe("Ações, Campeonatos, Interessados e Não houve aula: o Cancelar para com o envio no ar", () => {
  it.each([
    [
      "Registrar contato, em Ações",
      "Cancelar",
      () =>
        createElement(AlertContactForm, {
          ...{ who: "Ana", action: waits, withNote: false, onCancel: () => {} },
        }),
      null,
    ],
    [
      "Arquivar evento",
      "Cancelar",
      () =>
        createElement(ArchiveChampionshipControl, {
          ...{ action: waits, doneHref: "/eventos", eventName: "Copa" },
        }),
      "Arquivar evento",
    ],
    [
      "Registrar contato, em Interessados",
      "Cancelar",
      () => createElement(QuickContactForm, { action: waits, who: "Bia" }),
      "Registrar contato com Bia",
    ],
    [
      "Marcar como perdido",
      "Cancelar",
      () => createElement(LostForm, { action: waits }),
      "Marcar como perdido",
    ],
    [
      "Não houve aula",
      "Voltar",
      () =>
        createElement(MissedRollActions, {
          ...{ slug: "a", rowId: "l1", classId: "t1", scheduleId: "h1" },
          ...{ sessionDate: "2026-12-23", context: "Treino" },
        }),
      "Não houve aula: Treino",
    ],
  ] as const)("%s: %s", async (_, closes, node, opens) => {
    await mount(node());
    if (opens) await click(opens);
    expect(props(button(closes)).disabled).toBeFalsy();
    status.pending = true;
    await render(node());
    expect(props(button(closes)).disabled).toBe(true);
    status.pending = false;
    await render(node());
    expect(props(button(closes)).disabled).toBeFalsy();
  });

  it("em Ações, os quatro que fecham são da mesma peça", () => {
    const source = readFileSync("src/components/actions/alert-actions.tsx", "utf8");
    expect(source.match(/<CancelButton/g)).toHaveLength(4);
  });
});

it("plano da plataforma recusado: a caixa do suporte volta como foi enviada, e não como estava", async () => {
  for (const wanted of [true, false]) {
    await mount(
      inSheet(
        createElement(PlanForm, {
          ...{
            action: waits,
            idPrefix: "start",
            name: "Start",
            priceCents: 7990,
            studentLimit: 50,
          },
          features: wanted ? [] : ["priority_support"],
        }),
      ),
    );
    await click("abrir");
    const box = () => all("input").find((el) => el.type === "checkbox")!;
    expect(props(box()).defaultChecked).toBe(!wanted);
    const data = new FormData();
    for (const [name, value] of Object.entries({ name: "Start", price: "x", studentLimit: "60" }))
      data.set(name, value);
    data.append("features", "students");
    if (wanted) data.append("features", "priority_support");
    await act(async () => startTransition(() => props(all("form")[0]!).action(data)));
    expect(props(box()).defaultChecked, "no ar").toBe(wanted);
    // A recusa do servidor traz os valores pela mesma função.
    await answer({ status: "error", message: "Valor inválido.", values: planValues(data) });
    expect(props(box()).defaultChecked, "recusado").toBe(wanted);
    await act(async () => root.unmount());
  }
  await mount(null);
});
