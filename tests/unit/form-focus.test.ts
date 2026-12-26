import { doc, props } from "./support/mini-dom";

import { readdirSync, readFileSync } from "node:fs";
import { act, createElement, type ReactNode, startTransition, useActionState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FormMessage, useFormError } from "@/components/forms/form-parts";
import { type ActionState, initialActionState } from "@/lib/forms";

// Envio recusado: o foco vai para o primeiro campo com erro ou, sem campo, para a mensagem. O botão para
// durante o envio (e o formulário pode remontar), e o foco caía no <body>, no começo da página. Os
// formulários são os reais; só as Server Actions são trocadas. No navegador: tests/e2e/finance.spec.ts e
// foundation.spec.ts.

const server = vi.hoisted(() => ({ answer: {} as object }));
const reply = vi.hoisted(() => async () => ({ ...server.answer }) as never);

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push() {}, refresh() {} }),
}));
vi.mock("@/features/attendance/actions", () => ({
  openSessionAction: reply,
  setSessionInstructorAction: reply,
}));
vi.mock("@/features/certificates/actions", () => ({ revokeCertificateAction: reply }));
vi.mock("@/features/classes/actions", () => ({
  setClassArchivedAction: reply,
  unenrollStudentAction: reply,
}));
vi.mock("@/features/auth/actions", () => ({
  requestPasswordResetAction: reply,
  signInAction: reply,
}));
vi.mock("@/features/finance/actions", () => ({
  correctSubscriptionEndAction: reply,
  endSubscriptionAction: reply,
  generateInvoicesAction: reply,
  recordPaymentAction: reply,
  reversePaymentAction: reply,
  subscribeStudentAction: reply,
  voidSubscriptionAction: reply,
}));
vi.mock("@/features/graduation/actions", () => ({ voidGraduationAction: reply }));
vi.mock("@/features/platform/actions", () => ({ createAcademyAction: reply }));
vi.mock("@/features/students/actions", () => ({
  removePhotoAction: reply,
  setArchivedAction: reply,
  updateGuardianLinkAction: reply,
  uploadPhotoAction: reply,
}));
vi.mock("@/lib/students/shrink-photo", () => ({
  shrinkPhoto: () => Promise.reject(new Error("imagem quebrada")),
}));
// A folha da plataforma usa o Radix, que precisa de um navegador: aqui, só o que ela pede ao abrir e ao sair da tela.
type SheetParts = {
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: { preventDefault: () => void }) => void;
};
const sheet = vi.hoisted(() => ({}) as SheetParts);
vi.mock("@/components/ui/sheet", () => {
  const Pass = ({ children, ...all }: { children: ReactNode } & Partial<SheetParts>) => {
    if (all.onOpenChange) sheet.onOpenChange = all.onOpenChange;
    if (all.onCloseAutoFocus) sheet.onCloseAutoFocus = all.onCloseAutoFocus;
    return children;
  };
  return {
    Sheet: Pass,
    SheetTrigger: () => null,
    SheetContent: Pass,
    SheetTitle: Pass,
    SheetDescription: Pass,
  };
});

const { ContactForm } = await import("@/components/actions/alert-actions");
const { RowResults, useReportRow } = await import("@/components/app/row-results");
const { BillingFeedbackProvider, BillingSheet, useSheet } =
  await import("@/components/billing/billing-sheet");
const { RevokeCertificate } = await import("@/components/certificates/revoke-certificate");
const { ResultForm } = await import("@/components/championships/result-form");
const { ClassArchiveControl } = await import("@/components/classes/class-archive-control");
const { ClassForm } = await import("@/components/classes/class-form");
const { DaySlotOpenForm } = await import("@/components/classes/day-slot-open-form");
const { EnrollList } = await import("@/components/classes/enroll-list");
const { RollInstructorForm } = await import("@/components/classes/roll-instructor-form");
const { GenerateInvoices } = await import("@/components/finance/invoices/generate-invoices");
const { PlanForm } = await import("@/components/finance/plans/plan-form");
const { CorrectLastDay } = await import("@/components/finance/student/correct-last-day");
const { RecordPayment, ReversePayment } =
  await import("@/components/finance/student/payment-controls");
const { SubscriptionControls } = await import("@/components/finance/student/subscription-controls");
const { VoidPastSubscription } = await import("@/components/finance/student/void-subscription");
const { ConfirmTwice } = await import("@/components/leads/confirm-twice");
const { BaselineEditor } = await import("@/components/results/baseline-form");
const { LeadForm } = await import("@/components/site/lead-form");
const { ForgotPasswordForm } =
  await import("../../src/app/(auth)/forgot-password/forgot-password-form");
const { LoginForm } = await import("../../src/app/(auth)/login/login-form");
const { ExtraSessionForm } =
  await import("../../src/app/app/[academySlug]/attendance/extra-session-form");
const { ExportDownload } =
  await import("../../src/app/app/[academySlug]/settings/export/export-download");
const { ArchiveControl } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/archive-control");
const { RelationshipStep } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/relationship-step");
const { StudentPhotoForm } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/student-photo");
const { VoidGraduation } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/void-graduation");
const { CreateAcademyForm } = await import("../../src/app/platform/create-academy-form");

type El = {
  localName: string;
  name: string;
  value: string;
  textContent: string;
  files: unknown[];
  focus: () => void;
  getAttribute: (name: string) => string | null;
};
let box: { all: () => El[] };
let root: Root;

const render = (node: ReactNode) => act(async () => root.render(node));
async function mount(node: ReactNode) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await render(node);
}
const find = (match: (el: El) => boolean) => {
  const el = box.all().find(match);
  if (!el) throw new Error("elemento fora da tela");
  return el;
};
const field = (name: string) => find((el) => el.name === name);
const form = () => props(find((el) => el.localName === "form"));
const button = (label: string) =>
  find((el) => el.localName === "button" && el.textContent === label);
const click = (label: string) => act(async () => props(button(label)).onClick());
/** Envia e recebe a recusa. `from`: quem está com o foco quando ela chega; ninguém, se foi pelo botão. */
async function refuse(answer: object, from: El = doc.body) {
  server.answer = { status: "error", ...answer };
  doc.activeElement = from;
  await act(async () => startTransition(() => form().action(new FormData())));
}

const REVIEW = "Revise os campos destacados.";
const FAILED = { message: "Não foi possível salvar." };
const plan = () =>
  createElement(PlanForm, {
    mode: "create",
    action: reply,
    defaults: { name: "", amount: "", description: "" },
    listHref: "/planos",
  });

const photo = () =>
  createElement(StudentPhotoForm, {
    slug: "academia-demo",
    studentId: "s1",
    hasPhoto: false,
    uploadBlocked: null,
    maxBytes: 1000,
    accept: "image/png",
  });

const openRoll = () =>
  createElement(DaySlotOpenForm, {
    slug: "academia-demo",
    classId: "c1",
    scheduleId: "h1",
    sessionDate: "2026-12-24",
    context: "Treino livre",
  });

const extraSession = () =>
  createElement(ExtraSessionForm, {
    slug: "academia-demo",
    classes: [{ id: "c1", name: "Adulto" }],
    defaultDate: "2027-02-15",
    bounds: { min: "2027-01-16", max: "2027-02-15" },
    dateHint: "Hoje ou até 30 dias atrás.",
  });

const roster = (names: string[]) =>
  createElement(EnrollList, {
    slug: "academia-demo",
    classId: "c1",
    enrollments: names.map((fullName) => ({
      studentId: fullName,
      fullName,
      registrationNumber: 1,
      age: 20,
      studentStatus: "active" as const,
      archived: false,
      startsOn: "2026-10-01",
      outOfAgeRange: false,
      rollMark: null,
    })),
    canRemove: true,
    ageWarning: null,
  });
const newClass = () =>
  createElement(ClassForm, {
    mode: "create",
    action: reply,
    defaults: {
      name: "Adulto",
      audience: "all",
      minAge: "",
      maxAge: "",
      defaultInstructorId: "",
      capacity: "",
      schedules: [],
    },
    instructors: [],
    instructorsHref: "/instructors",
    cancelHref: "/classes",
  });
const baseline = (saved: boolean) =>
  createElement(BaselineEditor, { save: reply, clear: reply, initial: {}, saved });
const payment = () =>
  createElement(RecordPayment, {
    slug: "academia-demo",
    invoiceId: "i1",
    label: "dezembro de 2026",
    balanceCents: 15000,
    payable: true,
    today: "2026-12-25",
  });
const subscription = (current = false) =>
  createElement(SubscriptionControls, {
    slug: "academia-demo",
    studentId: "s1",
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
    today: "2026-12-25",
    defaultDueDay: 10,
    canSubscribe: true,
    plansHref: "/planos",
  });
const reversal = () =>
  createElement(ReversePayment, {
    slug: "academia-demo",
    paymentId: "p1",
    label: "R$ 90,00 em 05/12/2026",
    reversed: false,
  });
const pastSubscription = () =>
  createElement(VoidPastSubscription, {
    slug: "academia-demo",
    subscriptionId: "l0",
    label: "Adulto",
    notice: { effect: "Sai da conta.", next: "Ligue de novo." },
    billedCompetences: [],
    voided: false,
  });
const lastDay = () =>
  createElement(CorrectLastDay, {
    slug: "academia-demo",
    subscriptionId: "l0",
    label: "Adulto",
    endsOn: "2027-02-28",
    limits: { earliest: "2026-12-01", latest: "2027-02-27", billed: null },
  });
const invoices = () =>
  createElement(GenerateInvoices, {
    slug: "academia-demo",
    month: "2026-12",
    monthLabel: "dezembro de 2026",
    preview: null,
    withoutPlan: [],
    past: false,
  });
const certificate = () =>
  createElement(RevokeCertificate, {
    slug: "academia-demo",
    certificateId: "c1",
    label: "nº 2026-0001",
    revoked: false,
  });
const graduation = () =>
  createElement(VoidGraduation, {
    slug: "academia-demo",
    studentId: "s1",
    graduationId: "g1",
    label: "faixa azul",
  });
const rollInstructor = () =>
  createElement(RollInstructorForm, {
    slug: "academia-demo",
    sessionId: "s1",
    instructor: null,
    options: [{ id: "p1", fullName: "Rita (fictícia)" }],
    canChange: true,
  });
const relationship = () =>
  createElement(RelationshipStep, {
    slug: "academia-demo",
    studentId: "s1",
    guardian: {
      id: "g1",
      fullName: "Marta (fictícia)",
      relationship: "mother",
      isLegal: true,
    } as Parameters<typeof RelationshipStep>[0]["guardian"],
    keepLegal: false,
  });

/** Um passo que abre e fecha, com o erro dele e um campo: `toField` leva o foco para o campo. */
function Step({ toField = false }: { toField?: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(reply, initialActionState);
  const { message } = useFormError(state, () => (toField ? (field("body") as never) : null));
  return createElement(
    "form",
    { action },
    message,
    createElement("input", { name: "body", "aria-invalid": true }),
  );
}

/** A lista em que a resposta de uma linha aparece fora dela, quando ela sai (RowResults). */
function Row() {
  const report = useReportRow();
  const [, action] = useActionState<ActionState, FormData>(async () => {
    const next = await reply();
    report("a", next);
    return next;
  }, initialActionState);
  return createElement("form", { action });
}
const list = (present: string[]) =>
  createElement(
    RowResults,
    // O TypeScript pede `children` nas props; quem vale é o terceiro argumento.
    { present } as unknown as Parameters<typeof RowResults>[0],
    present.map((id) => createElement(Row, { key: id })),
  );

beforeEach(() => {
  doc.activeElement = doc.body;
  doc.emit("submit");
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
});

describe("o foco que se perdeu no envio", () => {
  it("vai para o primeiro campo com erro ou, sem campo, para a mensagem", async () => {
    await mount(plan());
    expect(doc.activeElement).toBe(doc.body);
    await refuse({
      message: REVIEW,
      fieldErrors: { amount: ["Informe o valor."], name: ["Informe o nome."] },
    });
    expect(doc.activeElement.name).toBe("name");
    await refuse({ message: REVIEW, fieldErrors: { amount: ["Informe o valor."] } });
    expect(doc.activeElement.name).toBe("amount");
    // A segunda recusa igual também tira o foco do botão.
    for (const attempt of [1, 2]) {
      await refuse(FAILED);
      expect(doc.activeElement.getAttribute("role"), `envio ${attempt}`).toBe("alert");
      expect(doc.activeElement.textContent).toBe(FAILED.message);
    }
  });

  it("também no formulário que remonta a cada erro", async () => {
    await mount(
      createElement(ResultForm, {
        action: reply,
        idPrefix: "r1",
        placement: null,
        notes: null,
        athleteName: "Ana Fictícia",
      }),
    );
    await refuse({ message: REVIEW, fieldErrors: { placement: ["Escolha o resultado."] } });
    expect(doc.activeElement.name).toBe("placement");
    expect(doc.activeElement.isConnected).toBe(true);
  });

  // O foco num campo certo encobria a mensagem de quem ouve a tela: a leitura do campo vinha por cima.
  it.each([
    ["Estornar", "reason", () => reversal()],
    ["Encerrar plano", "endsOn", () => subscription(true)],
    ["Anular ligação", "reason", () => subscription(true)],
    ["Anular ligação", "reason", () => pastSubscription()],
    ["Corrigir último dia", "endsOn", () => lastDay()],
    ["Cancelar certificado", "reason", () => certificate()],
    ["Anular graduação", "reason", () => graduation()],
  ])("%s: o campo só o recebe quando tem erro", async (opens, name, node) => {
    await mount(node());
    await click(opens);
    await refuse({ message: REVIEW, fieldErrors: { [name]: ["Confira."] } });
    expect(doc.activeElement.name).toBe(name);
    await refuse(FAILED);
    expect(doc.activeElement.textContent).toBe(FAILED.message);
  });

  it("dentro de uma folha, onde o Radix segura o foco na caixa dela", async () => {
    await mount(createElement("div", { role: "dialog", tabIndex: -1 }, plan()));
    const sheet = find((el) => el.getAttribute("role") === "dialog");
    await refuse({ message: REVIEW, fieldErrors: { amount: ["Informe o valor."] } }, sheet);
    expect(doc.activeElement.name).toBe("amount");
  });

  it("no grupo de opções, vai para a primeira", async () => {
    await mount(createElement(ContactForm, { who: "Ana", action: reply, withNote: true }));
    await refuse({ message: REVIEW, fieldErrors: { outcome: ["Escolha o resultado."] } });
    expect(doc.activeElement === field("outcome")).toBe(true);
  });

  it("com a mensagem fora do formulário, e com o erro só no campo", async () => {
    await mount(createElement(CreateAcademyForm));
    await refuse({ message: REVIEW, fieldErrors: { ownerEmail: ["E-mail inválido."] } });
    expect(doc.activeElement.name).toBe("ownerEmail");
    await act(async () => root.unmount());

    await mount(createElement(ForgotPasswordForm, { next: "/app" }));
    await refuse({ fieldErrors: { email: ["E-mail inválido."] } });
    expect(doc.activeElement.name).toBe("email");
  });

  it("foto que não abre: o botão para enquanto ela é preparada, e o foco volta ao campo", async () => {
    await mount(photo());
    field("photo").files = [{}];
    await act(async () => form().onSubmit({ preventDefault() {} }));
    expect(doc.activeElement.name).toBe("photo");
  });

  it("sem foto escolhida, do botão para o campo", async () => {
    await mount(createElement("div", null, photo(), createElement("input", { name: "note" })));
    field("photo").files = [];
    field("note").focus();
    await act(async () => form().onSubmit({ preventDefault() {} }));
    expect(doc.activeElement.name).toBe("photo");
  });

  it("na folha nativa, quem só tocou num campo parado também recebe a resposta", async () => {
    await mount(createElement("dialog", null, payment()));
    await click("Registrar pagamento");
    doc.emit("submit");
    // O toque num campo parado leva o foco para o <dialog>, nos dois navegadores.
    const box = find((el) => el.localName === "dialog");
    box.focus();
    doc.emit("focusin");
    await refuse(FAILED, box);
    expect(doc.activeElement.textContent).toBe(FAILED.message);
  });

  it("quando o formulário remonta com a pessoa digitando, vai para a mensagem, e não para um campo", async () => {
    await mount(createElement(CreateAcademyForm));
    doc.emit("submit");
    field("ownerEmail").focus();
    doc.emit("input");
    await refuse({ message: REVIEW, fieldErrors: { name: ["Informe o nome."] } });
    expect(doc.activeElement.textContent).toBe(REVIEW);
  });
});

describe("o foco que não se perdeu", () => {
  it("quem enviou com Enter sai do campo só para o primeiro com erro", async () => {
    await mount(plan());
    await refuse({ message: REVIEW, fieldErrors: { name: ["Informe o nome."] } }, field("amount"));
    expect(doc.activeElement.name).toBe("name");
    await refuse(FAILED, field("amount"));
    expect(doc.activeElement.name).toBe("amount");
  });

  it("quem já digita em outro campo do mesmo formulário: o resto do texto não cai no campo com erro", async () => {
    const refusal = () => ({ message: REVIEW, fieldErrors: { name: ["Informe o nome."] } });
    await mount(plan());
    for (const sign of ["focusin", "input"]) {
      doc.emit("submit");
      field("description").focus();
      doc.emit(sign);
      await refuse(refusal(), field("description"));
      expect(doc.activeElement.name, sign).toBe("description");
    }
    // O envio seguinte começa de novo.
    doc.emit("submit");
    await refuse(refusal(), field("description"));
    expect(doc.activeElement.name).toBe("name");
  });

  it("a foto que não abre não interrompe quem já escreve em outro campo", async () => {
    await mount(createElement("div", null, photo(), createElement("input", { name: "note" })));
    field("photo").files = [{}];
    field("note").focus();
    await act(async () => form().onSubmit({ preventDefault() {} }));
    expect(find((el) => el.getAttribute("role") === "alert").textContent).not.toBe("");
    expect(doc.activeElement.name).toBe("note");
  });

  it("o aviso com que o login abre não é resposta a envio nenhum", async () => {
    await mount(createElement(LoginForm, { next: "/app", initialError: "Entre de novo." }));
    expect(find((el) => el.getAttribute("role") === "alert").textContent).toBe("Entre de novo.");
    expect(doc.activeElement).toBe(doc.body);
    await refuse(FAILED);
    expect(doc.activeElement.textContent).toBe(FAILED.message);
  });

  it("a tela que se atualiza sozinha não volta à recusa antiga da aula extra", async () => {
    await mount(extraSession());
    await refuse({ message: "x", fieldErrors: { classId: ["Escolha a turma."] } });
    expect(doc.activeElement.name).toBe("classId");
    doc.activeElement = doc.body;
    await render(extraSession());
    expect(doc.activeElement).toBe(doc.body);
  });

  it("quem já está em outro lugar da tela não é interrompido", async () => {
    await mount(createElement("div", null, plan(), createElement("input", { name: "search" })));
    await refuse({ message: REVIEW, fieldErrors: { name: ["Informe o nome."] } }, field("search"));
    expect(doc.activeElement.name).toBe("search");
    await refuse(FAILED, field("search"));
    expect(doc.activeElement.name).toBe("search");
  });

  it("o estado montado a cada desenho não tira ninguém do campo a cada letra", async () => {
    const typed = (text: string) =>
      createElement(
        "form",
        null,
        createElement(FormMessage, { state: { status: "error", message: REVIEW } }),
        createElement("input", { name: "first", "aria-invalid": true }),
        createElement("input", { name: "second", value: text, readOnly: true }),
      );
    await mount(typed(""));
    field("second").focus();
    for (const text of ["A", "An", "Ana"]) await render(typed(text));
    expect(doc.activeElement.name).toBe("second");
  });
});

describe("quem leva o foco por conta própria: uma vez só, e para onde sempre levou", () => {
  const focus = () => vi.spyOn(Object.getPrototypeOf(doc.body), "focus");

  it("useFormError, com o foco perdido ou num campo", async () => {
    await mount(createElement(Step));
    for (const from of [doc.body, field("body")]) {
      const spy = focus();
      await refuse({ message: REVIEW, fieldErrors: { body: ["Escreva."] } }, from);
      expect(spy).toHaveBeenCalledOnce();
      expect(doc.activeElement.textContent).toBe(REVIEW);
      spy.mockRestore();
    }
  });

  it("Abrir chamada, que foca a caixa em volta da mensagem", async () => {
    await mount(openRoll());
    const spy = focus();
    await refuse(FAILED);
    expect(spy).toHaveBeenCalledOnce();
    expect(doc.activeElement.textContent).toBe(FAILED.message);
  });

  it("Cancelar num passo recusado: volta ao botão, sem passar pela recusa antiga", async () => {
    await mount(
      createElement(
        ConfirmTwice,
        // O TypeScript pede `children` nas props; quem vale é o terceiro argumento.
        {
          action: reply,
          description: "Sai agora.",
          confirmLabel: "Excluir de vez",
          pendingLabel: "Excluindo…",
        } as unknown as Parameters<typeof ConfirmTwice>[0],
        "Excluir",
      ),
    );
    await click("Excluir");
    await refuse(FAILED);
    doc.activeElement = doc.body; // O "Cancelar" some com o formulário.
    const spy = focus();
    await click("Cancelar");
    expect(spy).toHaveBeenCalledOnce();
    expect(doc.activeElement.textContent).toBe("Excluir");
  });
});

// Com sinal fraco, a resposta de uma aula chegava com a pessoa já escrevendo o motivo de outra e levava o foco: o resto
// do texto se perdia ou caía na aula errada, e era isso que ia para o banco. No navegador: tests/e2e/missed-rolls.spec.ts.
describe("a resposta de uma linha chega com a pessoa em outra", () => {
  const other = () => createElement("input", { name: "other" });
  const NO_ROW = "Registrado: não houve aula.";
  /** Cada peça que leva o foco para a resposta: a tela, a resposta, a tela depois dela e quem recebe o foco. */
  const PIECES: {
    name: string;
    before: () => ReactNode;
    /** O botão que abre o formulário dela. */
    opens?: string;
    answer: { status?: "success"; message: string; fieldErrors?: Record<string, string[]> };
    after: (() => ReactNode) | null;
    target: (() => El) | null;
  }[] = [
    {
      name: "a recusa de um passo, no campo",
      before: () => createElement(Step, { toField: true }),
      answer: { message: REVIEW, fieldErrors: { body: ["Escreva."] } },
      after: null,
      target: () => field("body"),
    },
    {
      name: "a recusa de um passo, na mensagem",
      before: () => createElement(Step),
      answer: FAILED,
      after: null,
      target: null,
    },
    { name: "Abrir chamada", before: openRoll, answer: FAILED, after: null, target: null },
    {
      name: "Aula extra",
      before: extraSession,
      answer: { message: "x", fieldErrors: { classId: ["Escolha a turma."] } },
      after: null,
      target: () => field("classId"),
    },
    {
      name: "turma com nome repetido",
      before: newClass,
      answer: { message: REVIEW, fieldErrors: { name: ["Já existe uma turma com esse nome."] } },
      after: null,
      target: () => field("name"),
    },
    {
      name: "números de antes salvos, que só aparecem com a tela atualizada",
      before: () => baseline(false),
      answer: { status: "success", message: "Números de antes salvos." },
      after: () => baseline(true),
      target: null,
    },
    {
      name: "a linha que saiu da lista",
      before: () => list(["a"]),
      answer: { status: "success", message: NO_ROW },
      after: () => list([]),
      target: null,
    },
    {
      name: "removido da turma",
      before: () => roster(["Ana", "Bia"]),
      opens: "Remover da turma",
      answer: { status: "success", message: "Aluno removido da turma." },
      after: () => roster(["Bia"]),
      target: null,
    },
    {
      name: "pagamento registrado",
      before: payment,
      opens: "Registrar pagamento",
      answer: { status: "success", message: "Pagamento de R$ 150,00 registrado." },
      after: null,
      target: null,
    },
    {
      name: "aluno ligado a um plano",
      before: () => subscription(),
      opens: "Ligar a um plano",
      answer: { status: "success", message: "Aluno ligado ao plano." },
      after: null,
      target: null,
    },
    {
      name: "mensalidades geradas",
      before: invoices,
      opens: "Gerar mensalidades de dezembro de 2026",
      answer: { status: "success", message: "2 mensalidades geradas." },
      after: null,
      target: null,
    },
    {
      name: "certificado cancelado",
      before: certificate,
      opens: "Cancelar certificado",
      answer: { status: "success", message: "Certificado cancelado." },
      after: null,
      target: null,
    },
    {
      name: "professor da aula trocado",
      before: rollInstructor,
      opens: "Trocar professor",
      answer: { status: "success", message: "Professor da aula atualizado." },
      after: null,
      target: () => button("Trocar professor"),
    },
    {
      name: "parentesco mudado",
      before: relationship,
      opens: "Mudar parentesco",
      answer: { status: "success", message: "Parentesco atualizado." },
      after: null,
      target: () => button("Mudar parentesco"),
    },
    {
      name: "aluno arquivado: nasce o Desarquivar",
      before: () => createElement(ArchiveControl, { slug: "a", studentId: "s1", archived: false }),
      opens: "Arquivar aluno",
      answer: { status: "success", message: "Aluno arquivado." },
      after: () => createElement(ArchiveControl, { slug: "a", studentId: "s1", archived: true }),
      target: () => button("Desarquivar aluno"),
    },
    {
      name: "turma desarquivada: nasce o Arquivar",
      before: () =>
        createElement(ClassArchiveControl, { slug: "a", classId: "c1", archived: true }),
      answer: { status: "success", message: "Turma desarquivada." },
      after: () =>
        createElement(ClassArchiveControl, { slug: "a", classId: "c1", archived: false }),
      target: () => button("Arquivar turma"),
    },
    {
      name: "contato registrado: nasce o Fechar",
      before: () =>
        createElement(ContactForm, {
          who: "Ana",
          action: reply,
          withNote: false,
          onCancel: () => {},
        }),
      answer: { status: "success", message: "Contato registrado." },
      after: null,
      target: () => button("Fechar"),
    },
  ];
  const screen = (part: ReactNode) => createElement("div", null, part, other());
  type Piece = (typeof PIECES)[number];
  const start = async ({ before, opens }: Piece) => {
    await render(screen(before()));
    if (opens) await click(opens);
  };
  /** A resposta chega com o foco em `from`. */
  const arrive = async ({ answer, after }: Piece, from: El) => {
    await refuse(answer, from);
    if (after) await render(screen(after()));
  };
  const expectOnReply = ({ answer, target }: Piece) => {
    if (target) expect(doc.activeElement).toBe(target());
    else expect(doc.activeElement.textContent).toBe(answer.message);
  };

  it.each(PIECES)("$name: quem trocou de campo ou digitou fica onde está", async (piece) => {
    for (const sign of ["focusin", "input"]) {
      await mount(null);
      await start(piece);
      doc.emit("submit");
      field("other").focus();
      doc.emit(sign);
      await arrive(piece, field("other"));
      expect(doc.activeElement.name, sign).toBe("other");
      if (sign === "focusin") await act(async () => root.unmount());
    }
  });

  it.each(PIECES)("$name: com o foco perdido, a resposta o recebe", async (piece) => {
    await mount(null);
    await start(piece);
    await arrive(piece, doc.body);
    expectOnReply(piece);
  });

  it.each(PIECES)(
    "$name: a pessoa se mexeu e o foco se perdeu, vai para a mensagem, e nunca para um campo",
    async (piece) => {
      await mount(null);
      await start(piece);
      field("other").focus();
      doc.emit("focusin");
      // O campo em que ela estava saiu da tela.
      await arrive(piece, doc.body);
      expect(doc.activeElement).not.toBe(doc.body);
      expect(doc.activeElement.name).toBeFalsy();
      expect(doc.activeElement.textContent).not.toBe("");
    },
  );

  it.each([
    ["quem já escreve em outro ponto fica nele", true, "other", 0],
    ["quem se mexeu e perdeu o foco vai até ela", true, null, 1],
    ["quem enviou e ainda espera vai até ela", false, "body", 1],
  ] as const)("a rolagem da recusa: %s", async (_, moved, from, times) => {
    const scroll = vi.spyOn(Object.getPrototypeOf(doc.body), "scrollIntoView");
    await mount(screen(createElement(Step)));
    doc.emit("submit");
    if (moved) {
      field("other").focus();
      doc.emit("input");
    }
    await refuse(
      { message: REVIEW, fieldErrors: { body: ["Escreva."] } },
      from ? field(from) : doc.body,
    );
    expect(scroll).toHaveBeenCalledTimes(times);
  });

  it("o foco que a própria tela levou não conta como a pessoa ter se mexido: a resposta seguinte também o recebe", async () => {
    vi.spyOn(Object.getPrototypeOf(doc.body), "focus").mockImplementation(function (this: unknown) {
      doc.activeElement = this;
      doc.emit("focusin");
    });
    await mount(createElement("div", null, list(["a"]), createElement(Step)));
    const [first, second] = box.all().filter((el) => el.localName === "form") as [El, El];
    server.answer = { status: "success", message: NO_ROW };
    await act(async () => startTransition(() => props(first).action(new FormData())));
    await render(createElement("div", null, list([]), createElement(Step)));
    expect(doc.activeElement.textContent).toBe(NO_ROW);
    server.answer = { status: "error", ...FAILED };
    await act(async () => startTransition(() => props(second).action(new FormData())));
    expect(doc.activeElement.textContent).toBe(FAILED.message);
  });
});

// Logo depois do setState, a mensagem nem sempre está na tela: no Safari, "Arquivo baixado" chegou a sair sem o foco 4
// vezes em 5. Aqui o requestAnimationFrame roda na hora, antes de o React desenhar: quem depende dele não a acha.
describe("a resposta que não vem de uma ação de formulário: o foco sai de um efeito, com a mensagem já na tela", () => {
  const submit = () =>
    act(async () => form().onSubmit({ preventDefault() {}, currentTarget: null }));
  const alertText = () => find((el) => el.getAttribute("role") === "alert").textContent;
  afterEach(() => vi.unstubAllGlobals());

  it("Baixar os dados: a cada recusa, e nunca o aviso com que a página abre", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    Object.assign(window, { location: new URL("https://localhost/exportar") });
    await mount(
      createElement(ExportDownload, {
        action: "/exportar",
        last: { kind: "none" },
        initialError: "Só o dono da academia pode exportar os dados.",
      }),
    );
    expect(alertText()).toContain("Só o dono");
    expect(doc.activeElement).toBe(doc.body);
    for (const attempt of [1, 2]) {
      doc.activeElement = doc.body;
      await submit();
      expect(doc.activeElement.getAttribute("role"), `envio ${attempt}`).toBe("alert");
      expect(doc.activeElement.textContent).toContain("Não foi possível falar com o servidor.");
    }
  });

  it("o pedido de aula no site: a cada recusa, e quem já escreve fica onde está", async () => {
    const filled = {
      full_name: "Pessoa Fictícia",
      phone: "20999990000",
      for_minor: "self",
      participant_age: "30",
      consent: "on",
    };
    vi.stubGlobal(
      "FormData",
      class extends FormData {
        constructor() {
          super();
          for (const [name, value] of Object.entries(filled)) this.set(name, value);
        }
      },
    );
    vi.stubGlobal("fetch", async () => Response.json({ ok: false, error: "limite" }));
    await mount(
      createElement(LeadForm, {
        slug: "academia-demo",
        classOptions: [],
        startedAt: 1,
        startedSig: "x",
        initialError: "falha",
      }),
    );
    expect(doc.activeElement).toBe(doc.body);
    for (const attempt of [1, 2]) {
      doc.activeElement = doc.body;
      await submit();
      expect(doc.activeElement.getAttribute("role"), `envio ${attempt}`).toBe("alert");
      expect(doc.activeElement.textContent).toContain("Muitas tentativas agora.");
    }
    doc.emit("submit");
    field("message").focus();
    doc.emit("input");
    await submit();
    expect(doc.activeElement.name).toBe("message");
  });

  it("a folha da plataforma: fechada pela resposta, o foco fica na confirmação; à mão, volta ao botão", async () => {
    const answer = { status: "success" as const, message: "1 fatura gerada." };
    let arrive = () => {};
    const Inside = () => {
      const { send } = useSheet();
      const run = () => new Promise<typeof answer>((done) => (arrive = () => done(answer)));
      const sending = { run, values: {}, successMessage: "" };
      return createElement(
        "button",
        { onClick: () => startTransition(() => send(sending)) },
        "enviar",
      );
    };
    const billing = createElement(
      BillingSheet,
      // O TypeScript pede `children` nas props; quem vale é o terceiro argumento.
      { triggerLabel: "Gerar fatura", title: "Gerar fatura" } as Parameters<typeof BillingSheet>[0],
      createElement(Inside),
    );
    await mount(createElement(BillingFeedbackProvider, null as never, billing));
    const change = (open: boolean) => act(async () => sheet.onOpenChange(open));
    /** A folha acabou de sair da tela, com o foco que estava nela. Diz se ele volta para o botão que a abriu. */
    const backToTrigger = async () => {
      const preventDefault = vi.fn();
      doc.activeElement = doc.body;
      await act(async () => sheet.onCloseAutoFocus({ preventDefault }));
      return preventDefault.mock.calls.length === 0;
    };
    await change(true);
    await click("enviar");
    await act(async () => arrive());
    expect(doc.activeElement.textContent).toBe(answer.message);
    expect(await backToTrigger()).toBe(false);
    expect(doc.activeElement.textContent).toBe(answer.message);
    // A confirmação de antes continua no topo.
    await change(true);
    await change(false);
    expect(await backToTrigger()).toBe(true);

    // Aberta de novo no meio do envio, a resposta não a fecha. A página nova pode levá-la (a fatura foi paga): aí o foco
    // também é da confirmação.
    for (const byHand of [false, true]) {
      await change(true);
      await click("enviar");
      await change(false);
      await change(true);
      await act(async () => arrive());
      if (byHand) await change(false);
      expect(await backToTrigger()).toBe(byHand);
    }
  });
});

// Quem leva o foco pergunta antes (focusReply). A lista é do que responde ao toque da própria pessoa.
it("nenhuma tela leva o foco com a resposta sem perguntar", () => {
  const DIRECT = [
    /\bautoFocus(?:=|$)/gm,
    /use(?:Layout)?Effect\(\(\) => \{(?:(?!\n {2}\}).)*(?:\.focus|\bsetFocus)\(/gs,
    /requestAnimationFrame\(\(\) => \w+\.current\?\.focus\(/g,
    // Pergunta, mas cedo demais: a mensagem pode ainda não estar na tela.
    /requestAnimationFrame\([^;]*focusReply\(/g,
  ];
  const found: Record<string, number> = {};
  for (const name of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!name.endsWith(".tsx")) continue;
    const code = readFileSync(`src/${name}`, "utf8")
      .replaceAll("\r\n", "\n")
      .replace(/\/\*.*?\*\/|\/\/ .*?$/gms, "");
    const times = DIRECT.reduce((sum, pattern) => sum + [...code.matchAll(pattern)].length, 0);
    if (times > 0) found[name.replaceAll("\\", "/")] = times;
  }
  expect(found).toEqual({
    // Só quando o foco já se perdeu.
    "app/app/[academySlug]/students/[studentId]/student-photo.tsx": 1,
    "components/classes/roll-call.tsx": 1,
    // O mesmo, ou ainda no cartão que a pessoa tocou, que só tem botões.
    "components/portal-access/portal-people.tsx": 2,
    // Abriu o formulário ou a folha.
    "components/actions/alert-actions.tsx": 1,
    "components/finance/invoices/finance-sheet.tsx": 1,
    // Tocou em "Trocar aluno" ou escolheu um.
    "components/students/photo-batch.tsx": 3,
  });
});

// Encerrar ou anular um plano ficou sem resposta, a pessoa fechou o formulário, e a página nova diz que tinha dado
// certo: o botão que recebeu o foco sai com o plano, e o foco caía no começo da página (Sprint 18a).
describe("o plano que tinha sido encerrado ou anulado", () => {
  const title = () => createElement("h3", { id: "plano-atual", tabIndex: -1 }, "Plano atual");
  const page = (piece: ReactNode) =>
    createElement("div", null, title(), piece, createElement("input", { name: "search" }));
  const past = (voided: boolean) =>
    createElement(VoidPastSubscription, {
      ...{ slug: "academia-demo", subscriptionId: "l0", label: "Adulto" },
      ...{ notice: { effect: "Sai da conta.", next: "Ligue de novo." }, billedCompetences: [] },
      voided,
    });
  /** O navegador tira o foco do que saiu da tela; o mini-dom, não. */
  const leaves = async (after: ReactNode) => {
    const focused = doc.activeElement;
    // O efeito do React roda com o botão já fora: aqui, o foco sai antes de ele rodar.
    doc.activeElement = doc.body;
    await render(after);
    return focused;
  };

  it.each([
    ["Encerrar plano", () => subscription(true), () => subscription()],
    ["Anular ligação", () => subscription(true), () => subscription()],
    ["Anular ligação", () => past(false), () => past(true)],
  ] as const)("%s: o foco vai para Plano atual", async (opens, before, after) => {
    await mount(page(before()));
    await click(opens);
    await refuse({ message: "Não recebemos a resposta.", unanswered: true });
    await click(opens === "Encerrar plano" ? "Cancelar" : "Voltar");
    expect((await leaves(page(after()))).textContent).toBe(opens);
    expect(doc.activeElement.textContent).toBe("Plano atual");
  });

  it("quem já foi para outro lugar fica nele, e a ficha que abre sem plano não leva o foco", async () => {
    await mount(page(subscription()));
    expect(doc.activeElement).toBe(doc.body);
    await render(page(subscription(true)));
    await click("Encerrar plano");
    await refuse({ message: "Não recebemos a resposta.", unanswered: true });
    await click("Cancelar");
    field("search").focus();
    await render(page(subscription()));
    expect(doc.activeElement.name).toBe("search");
  });

  it("fechado sem envio nenhum, o plano que outra pessoa encerrou não leva o foco", async () => {
    await mount(page(subscription(true)));
    await click("Encerrar plano");
    await click("Cancelar");
    await leaves(page(subscription()));
    expect(doc.activeElement).toBe(doc.body);
  });
});
