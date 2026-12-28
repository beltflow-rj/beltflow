import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OpenInvoice } from "@/lib/finance/receive";

// Sprint 19c: a tela "Receber" de verdade, com um servidor que guarda por número do envio, como record_payment, e que pode
// gravar e perder a resposta.

type Step = "day" | "blind" | "lose" | "removed" | "own" | "session" | "generic";
const server = vi.hoisted(() => ({
  found: [] as object[],
  searches: [] as string[],
  searchAnswer: null as object | null,
  payments: [] as Record<string, string>[],
  script: [] as string[],
  /** O que outras pessoas receberam do mesmo mês, em centavos. */
  others: 0,
}));

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ROUTER, unstable_rethrow: () => {} }));
const ROUTER = vi.hoisted(() => ({ refresh }));
vi.mock("@/components/forms/sign-in-again", () => ({ SignInAgain: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("@/features/finance/receipt", () => ({ paymentReceiptAction: async () => ({}) }));
vi.mock("@/features/finance/receive", () => ({
  findOpenInvoicesAction: async (_s: string, _id: string | null, _by: string, q: string) => {
    server.searches.push(q);
    return server.searchAnswer ?? { status: "success", data: { invoices: server.found } };
  },
  receivePaymentAction: async (_s: string, invoice: string, _by: string, fd: FormData) => {
    const step = server.script.shift() as Step | undefined;
    if (step === "removed")
      return { status: "error", message: "O dono tirou.", data: { removed: true } };
    if (step === "own")
      return { status: "error", message: "Não pode na sua.", data: { refused: true } };
    if (step === "day")
      return { status: "error", message: "O dia mudou.", data: { dayChanged: true } };
    if (step === "session")
      return { status: "error", message: "Outra conta.", code: "session_changed" };
    const sent: Record<string, string> = { invoice };
    fd.forEach((value, name) => (sent[name] = String(value)));
    if (!server.payments.some((p) => p.requestId === sent.requestId)) server.payments.push(sent);
    if (step === "lose") throw new TypeError("Failed to fetch");
    if (step === "generic") return { status: "error", message: "Não foi possível concluir." };
    const cents = (amount = "") => Number(amount.replace(/\D/g, ""));
    const paid = server.payments.reduce((sum, p) => sum + cents(p.amount), server.others);
    const balanceCents = step === "blind" ? null : 12000 - paid;
    return {
      status: "success",
      message: "Pagamento registrado.",
      data: { paymentId: "p1", balanceCents },
    };
  },
  myPaymentReceiptAction: async () => ({ status: "idle" }),
}));

const { ReceivePanel } = await import("@/components/finance/receive/receive-panel");

type El = { localName: string; textContent: string; type?: string; disabled?: boolean };
let box: { all: () => El[]; textContent: string };
let root: Root;

const invoice = (over: Partial<OpenInvoice> = {}): OpenInvoice => ({
  id: "i1",
  studentId: "s1",
  studentName: "Ana Souza",
  registrationNumber: 7,
  guardianName: "Carla Souza",
  competence: "2026-12-01",
  balanceCents: 12000,
  dueOn: "2026-12-10",
  partial: false,
  overdue: true,
  ...over,
});

const buttons = (label: string) =>
  box.all().filter((e) => e.localName === "button" && e.textContent.startsWith(label));
const button = (label: string) => buttons(label)[0];
const event = { preventDefault: () => {} };
/** O toque num botão: o de envio manda o formulário dele. */
async function press(label: string) {
  const el = button(label);
  if (!el) throw new Error(`sem o botão ${label}`);
  if (props(el).disabled) throw new Error(`o botão ${label} está parado`);
  if (props(el).type !== "submit") return act(async () => void props(el).onClick({}));
  let form = el as unknown as { localName: string; parentNode: never };
  while (form.localName !== "form") form = form.parentNode;
  await act(async () => void props(form).onSubmit(event));
}
const input = (name: string, value?: string) =>
  box
    .all()
    .find(
      (e) =>
        e.localName === "input" &&
        (props(e).name === name || props(e).id === name) &&
        (value === undefined || props(e).value === value),
    )!;
const type = (name: string, value: string) =>
  act(async () => void props(input(name)).onChange({ target: { value } }));
const choose = (name: string, value: string) =>
  act(async () => void props(input(name, value)).onChange());

const draw = (days: { today: string; yesterday: string }, studentId?: string) =>
  act(async () =>
    root.render(
      createElement(ReceivePanel, {
        slug: "onda",
        ...days,
        timezone: "America/Sao_Paulo",
        ...(studentId ? { studentId } : {}),
      }),
    ),
  );
async function mount(studentId?: string) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await draw({ today: "2026-12-26", yesterday: "2026-12-25" }, studentId);
}
/** Quem ouve a volta para a janela (o DOM em memória não tem eventos). */
const listeners = new Set<() => void>();
Object.assign(window, {
  addEventListener: (type: string, run: () => void) => type === "focus" && listeners.add(run),
  removeEventListener: (_type: string, run: () => void) => listeners.delete(run),
});
/** A pessoa volta para a tela. */
const comeBack = () => act(async () => listeners.forEach((run) => run()));
async function openForm() {
  await type("receive-search", "ana");
  await press("Buscar");
  await press("Receber");
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T23:50:00-03:00") });
  refresh.mockReset();
  server.found = [invoice()];
  server.searches = [];
  server.searchAnswer = null;
  server.payments = [];
  server.script = [];
  server.others = 0;
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(listeners.size).toBe(0);
  vi.useRealTimers();
});

describe("Receber", () => {
  beforeEach(() => mount());

  it("não busca a cada letra, e o resultado diz aluno, mês, quanto falta e vencimento", async () => {
    await type("receive-search", "ana");
    expect(server.searches).toEqual([]);
    await press("Buscar");
    expect(server.searches).toEqual(["ana"]);
    for (const said of ["Ana Souza", "Carla Souza", "Dezembro de 2026", "R$ 120,00", "10/12/2026"])
      expect(box.textContent).toContain(said);
  });

  it.each([
    [
      "100.5",
      "Escreva o valor só com números e vírgula nos centavos, com até 2 casas. Ex.: 180,50.",
    ],
    ["0", "Informe um valor maior que zero."],
    ["", "Informe um valor maior que zero."],
    ["1.005", "O valor passa do que falta pagar nesta mensalidade."],
  ])("o valor %s é recusado com a frase certa, e nada vai ao servidor", async (amount, why) => {
    await openForm();
    await choose("method", "pix");
    await type("amount", amount);
    await press("Registrar");
    expect(box.textContent).toContain(why);
    expect(server.payments).toEqual([]);
  });

  it("o valor já vem, a forma se escolhe, e a frase repete nome, mês e valor antes de gravar", async () => {
    await openForm();
    expect(props(input("amount")).value).toBe("120,00");
    await press("Registrar");
    expect(box.textContent).toContain("Escolha a forma de pagamento.");
    expect(server.payments).toEqual([]);
    await choose("method", "cash");
    expect(box.textContent).toContain(
      "Ana Souza, dezembro de 2026: R$ 120,00, Dinheiro, hoje, 26/12/2026.",
    );
    await press("Registrar R$ 120,00");
    expect(server.payments).toHaveLength(1);
    expect(box.textContent).toContain(
      "Pagamento registrado. Ana Souza, dezembro de 2026: R$ 120,00, Dinheiro, hoje",
    );
    expect(box.textContent).toContain("Paga");
    expect(button("Receber")).toBeUndefined();
    // A linha muda sem outra busca.
    expect(server.searches).toEqual(["ana"]);
    await press("Registrar outro");
    expect(box.textContent).not.toContain("Ana Souza");
    expect(props(input("receive-search")).value).toBe("");
  });

  it("uma parte: a linha fica com o que falta, e o próximo pagamento tem outro número", async () => {
    await openForm();
    await type("amount", "50,00");
    await choose("method", "pix");
    await choose("paidOn", "yesterday");
    expect(box.textContent).toContain("Vão faltar R$\u00a070,00 deste mês.");
    await press("Registrar R$ 50,00");
    expect(box.textContent).toContain("Ainda faltam R$\u00a070,00 deste mês.");
    await press("Receber");
    expect(props(input("amount")).value).toBe("70,00");
    await choose("method", "cash");
    await press("Registrar R$ 70,00");
    expect(server.payments.map((p) => [p.amount, p.paidOn, p.method])).toEqual([
      ["50,00", "2026-12-25", "pix"],
      ["70,00", "2026-12-26", "cash"],
    ]);
    expect(new Set(server.payments.map((p) => p.requestId)).size).toBe(2);
  });

  it("outra pessoa recebeu uma parte com a tela aberta: o que falta vem do banco", async () => {
    await openForm();
    server.others = 6000;
    await type("amount", "50,00");
    await choose("method", "cash");
    await press("Registrar R$ 50,00");
    expect(box.textContent).toContain("Ainda faltam R$\u00a010,00 deste mês.");
    await press("Receber");
    expect(props(input("amount")).value).toBe("10,00");
  });

  it("não deu para ler o que falta: diz que registrou, e não inventa um valor", async () => {
    server.script = ["blind"];
    await openForm();
    await type("amount", "50,00");
    await choose("method", "cash");
    await press("Registrar R$ 50,00");
    expect(box.textContent).toContain("Pagamento registrado.");
    expect(box.textContent).toContain("Não deu para ler quanto falta deste mês.");
    expect(box.textContent).not.toMatch(/R\$ (70|120),00/);
    expect(button("Receber")).toBeUndefined();
  });

  it("mais do que falta não sai da tela", async () => {
    await openForm();
    await type("amount", "120,01");
    await choose("method", "pix");
    await press("Registrar");
    expect(box.textContent).toContain("O valor passa do que falta pagar nesta mensalidade.");
    expect(server.payments).toEqual([]);
  });

  it("sem resposta: tudo para, e só o mesmo envio sai de novo, sem dobrar", async () => {
    server.script = ["lose", "session"];
    await openForm();
    await choose("method", "pix");
    await press("Registrar R$ 120,00");
    expect(box.textContent).toContain("Toque em Repetir o envio");
    const stopped = () => {
      expect(props(input("receive-search")).disabled).toBe(true);
      expect(props(button("Buscar")!).disabled).toBe(true);
      expect(button("Voltar")).toBeUndefined();
      expect(box.all().find((e) => e.localName === "fieldset" && props(e).disabled)).toBeTruthy();
    };
    stopped();
    // A recusa que não fala do envio de antes não solta a tela.
    await press("Repetir o envio");
    expect(box.textContent).toContain("Outra conta.");
    stopped();
    await press("Repetir o envio");
    expect(server.payments).toHaveLength(1);
    expect(box.textContent).toContain("Pagamento registrado.");
    expect(props(input("receive-search")).disabled).toBeFalsy();
  });

  it("falha que não diz se gravou: fechar e abrir mantém o número", async () => {
    server.script = ["generic"];
    await openForm();
    await choose("method", "pix");
    await press("Registrar R$ 120,00");
    await press("Voltar");
    await press("Receber");
    await choose("method", "pix");
    await press("Registrar R$ 120,00");
    expect(server.payments).toHaveLength(1);
  });

  it("a noite passou com a tela aberta: ao voltar, pede o dia ao servidor, uma vez", async () => {
    await openForm();
    await comeBack();
    expect(refresh).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-12-27T00:10:00-03:00"));
    await comeBack();
    await comeBack();
    expect(refresh).toHaveBeenCalledTimes(1);
    // O servidor respondeu: "Hoje" é o dia novo, e a tela avisa.
    await draw({ today: "2026-12-27", yesterday: "2026-12-26" });
    expect(box.textContent).toContain("O dia mudou com a tela aberta.");
    await choose("method", "cash");
    expect(box.textContent).toContain("Dinheiro, hoje, 27/12/2026.");
    await press("Registrar R$ 120,00");
    expect(server.payments).toMatchObject([{ paidOn: "2026-12-27", seenToday: "2026-12-27" }]);
    expect(server.payments[0]!.again).toBeUndefined();
  });

  it("o servidor diz que o dia mudou: a tela pede a página de novo, e o número do envio fica", async () => {
    server.script = ["day"];
    await openForm();
    await choose("method", "cash");
    await press("Registrar R$ 120,00");
    expect(box.textContent).toContain("O dia mudou.");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(server.payments).toEqual([]);
  });

  it("com um envio sem resposta, a página não muda embaixo dele, e ele sai de novo com a data de antes", async () => {
    server.script = ["lose"];
    await openForm();
    await choose("method", "cash");
    await press("Registrar R$ 120,00");
    vi.setSystemTime(new Date("2026-12-27T00:10:00-03:00"));
    await comeBack();
    expect(refresh).not.toHaveBeenCalled();
    server.payments = [];
    await press("Repetir o envio");
    expect(server.payments).toMatchObject([{ paidOn: "2026-12-26", again: "1" }]);
    // Respondido, a tela se atualiza.
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a própria mensalidade: a frase, e a tela continua", async () => {
    server.script = ["own"];
    await openForm();
    await choose("method", "pix");
    await press("Registrar R$ 120,00");
    expect(box.textContent).toContain("Não pode na sua.");
    await press("Voltar");
    expect(button("Receber")).toBeTruthy();
  });

  it("a marca desligada no meio: nenhum valor fica à vista, e há a volta ao início", async () => {
    server.script = ["removed"];
    await openForm();
    await choose("method", "pix");
    await press("Registrar R$ 120,00");
    expect(box.textContent).toContain("O dono tirou esta permissão.");
    expect(box.textContent).not.toMatch(/R\$|Ana/);
    const back = box.all().find((e) => e.localName === "a")!;
    expect(props(back).href).toBe("/app/onda");
  });

  it("desligada depois de um envio sem resposta: manda conferir com o dono", async () => {
    server.script = ["lose", "removed"];
    await openForm();
    await choose("method", "pix");
    await press("Registrar R$ 120,00");
    await press("Repetir o envio");
    expect(box.textContent).toContain("Não sabemos se o último pagamento entrou");
  });

  it("ninguém achado: não diz se o aluno existe", async () => {
    server.found = [];
    await type("receive-search", "zeca");
    await press("Buscar");
    expect(box.textContent).toContain("Nenhuma mensalidade em aberto para esse nome.");
  });
});

it("na ficha: nada vem antes de ele pedir, e a busca é pelo aluno", async () => {
  await mount("s1");
  expect(server.searches).toEqual([]);
  expect(box.textContent).not.toContain("R$");
  await press("Ver o que falta pagar");
  expect(box.textContent).toContain("R$ 120,00");
  expect(button("Receber")).toBeTruthy();
});
