import { doc, props } from "./support/mini-dom";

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
  useRouter: () => ({ push() {} }),
}));
vi.mock("@/features/attendance/actions", () => ({ openSessionAction: reply }));
vi.mock("@/features/auth/actions", () => ({
  requestPasswordResetAction: reply,
  signInAction: reply,
}));
vi.mock("@/features/platform/actions", () => ({ createAcademyAction: reply }));
vi.mock("@/features/students/actions", () => ({
  removePhotoAction: reply,
  uploadPhotoAction: reply,
}));
vi.mock("@/lib/students/shrink-photo", () => ({
  shrinkPhoto: () => Promise.reject(new Error("imagem quebrada")),
}));

const { ContactForm } = await import("@/components/actions/alert-actions");
const { ResultForm } = await import("@/components/championships/result-form");
const { DaySlotOpenForm } = await import("@/components/classes/day-slot-open-form");
const { PlanForm } = await import("@/components/finance/plans/plan-form");
const { ConfirmTwice } = await import("@/components/leads/confirm-twice");
const { ForgotPasswordForm } =
  await import("../../src/app/(auth)/forgot-password/forgot-password-form");
const { LoginForm } = await import("../../src/app/(auth)/login/login-form");
const { ExtraSessionForm } =
  await import("../../src/app/app/[academySlug]/attendance/extra-session-form");
const { StudentPhotoForm } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/student-photo");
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
const click = (label: string) =>
  act(async () =>
    props(find((el) => el.localName === "button" && el.textContent === label)).onClick(),
  );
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
    const extra = () =>
      createElement(ExtraSessionForm, {
        slug: "academia-demo",
        classes: [{ id: "c1", name: "Adulto" }],
        defaultDate: "2027-02-15",
        bounds: { min: "2027-01-16", max: "2027-02-15" },
      });
    await mount(extra());
    await refuse({ message: "x", fieldErrors: { classId: ["Escolha a turma."] } });
    expect(doc.activeElement.name).toBe("classId");
    doc.activeElement = doc.body;
    await render(extra());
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
    function Own() {
      const [state, action] = useActionState<ActionState, FormData>(reply, initialActionState);
      const { message } = useFormError(state);
      return createElement(
        "form",
        { action },
        message,
        createElement("input", { name: "body", "aria-invalid": true }),
      );
    }
    await mount(createElement(Own));
    for (const from of [doc.body, field("body")]) {
      const spy = focus();
      await refuse({ message: REVIEW, fieldErrors: { body: ["Escreva."] } }, from);
      expect(spy).toHaveBeenCalledOnce();
      expect(doc.activeElement.textContent).toBe(REVIEW);
      spy.mockRestore();
    }
  });

  it("Abrir chamada, que foca a caixa em volta da mensagem", async () => {
    await mount(
      createElement(DaySlotOpenForm, {
        slug: "academia-demo",
        classId: "c1",
        scheduleId: "h1",
        sessionDate: "2026-12-24",
        context: "Treino livre",
      }),
    );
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
