import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BatchPayment, BatchResult, PendingInvoice } from "@/lib/finance/batch-payments";
import type { ActionState } from "@/lib/forms";

// Sprint 17b — a tela "Registrar vários pagamentos" com o servidor trocado por respostas do teste: as marcas, a
// folha final, o número do envio e o que cada resposta faz com a lista. A regra da ação está em
// finance-batch-payments.test.ts; no navegador, tests/e2e/batch-payments.spec.ts.

const drawn = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/finance/batch-payments", async (original) => {
  const real = await original<typeof import("@/lib/finance/batch-payments")>();
  // Cada linha escreve os responsáveis uma vez: aqui se conta quem foi redesenhada.
  return {
    ...real,
    guardiansText: (names: readonly string[]) => {
      drawn.push(names.join());
      return real.guardiansText(names);
    },
  };
});
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...link }: { href: string; children: ReactNode }) =>
    createElement("a", link, children),
}));

const { BatchPayments } = await import("@/components/finance/payments/batch-payments");
const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");

type El = {
  localName: string;
  textContent: string;
  type: string;
  disabled?: boolean;
  open: boolean;
  getAttribute: (name: string) => string | null;
};
let box: { all: () => El[] };
let root: Root;
const sent: BatchPayment[] = [];
let answer: (batch: BatchPayment) => Promise<ActionState<BatchResult>>;

const invoice = (n: number, over: Partial<PendingInvoice> = {}): PendingInvoice => ({
  id: `i${n}`,
  studentId: `s${n}`,
  studentName: `Aluno ${n}`,
  registrationNumber: 100 + n,
  guardians: [`Mãe ${n}`],
  competence: "2027-03-01",
  dueOn: "2027-03-10",
  balanceCents: 15000,
  ...over,
});
const list = (n: number) => Array.from({ length: n }, (_, i) => invoice(i + 1));
const element = (invoices: PendingInvoice[], kind: "suspended" | null = null) =>
  createElement(
    AcademyReadOnlyProvider,
    { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
    createElement(BatchPayments, {
      slug: "academia-a",
      invoices,
      today: "2027-03-15",
      record: (batch) => (sent.push(batch), answer(batch)),
    }),
  );
async function mount(invoices: PendingInvoice[], kind: "suspended" | null = null) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await act(async () => root.render(element(invoices, kind)));
}
const reads = (text: string) => box.all().some((e) => e.textContent.includes(text));
const inputs = (type: string) =>
  box.all().filter((e) => e.localName === "input" && props(e).type === type);
const boxes = () => inputs("checkbox");
const markedBoxes = () => boxes().filter((e) => props(e).checked).length;
const change = (el: El, target: object) => act(async () => void props(el).onChange({ target }));
/** Marca ou desmarca pela posição na tela. */
const mark = (at: number, checked = true) => change(boxes()[at]!, { checked });
const setDate = (value: string) => change(inputs("date")[0]!, { value });
const search = (value: string) => change(inputs("search")[0]!, { value });
const button = (label: string) =>
  box.all().find((e) => e.localName === "button" && e.textContent.startsWith(label));
const click = (label: string) => act(async () => void props(button(label)!).onClick({}));
const sheet = () => box.all().find((e) => e.localName === "dialog")!;
const ready = () => act(async () => void (await vi.advanceTimersByTimeAsync(600)));
const submit = () =>
  act(async () => {
    const form = box.all().find((e) => e.localName === "form")!;
    props(form).onSubmit({ preventDefault() {} });
  });
const recordAll = async (batch: BatchPayment): Promise<ActionState<BatchResult>> => ({
  status: "success",
  data: { recorded: batch.items, left: [] },
});

/** Onde cada caixa começa na tela: o mini-dom não desenha. */
const top = { section: 0, bar: 1 };
const scrolled: string[] = [];
Object.assign(HTMLElement.prototype, {
  getBoundingClientRect(this: HTMLElement) {
    return { top: this.localName === "section" ? top.section : top.bar };
  },
  scrollIntoView(this: HTMLElement) {
    scrolled.push(this.localName);
  },
});

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(top, { section: 0, bar: 1 });
  scrolled.length = 0;
  sent.length = 0;
  drawn.length = 0;
  answer = recordAll;
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

describe("marcar", () => {
  it("marcar uma, numa lista de 200, redesenha só ela", async () => {
    await mount(list(200));
    expect(drawn).toHaveLength(200);
    drawn.length = 0;
    await mark(7);
    expect(drawn).toEqual(["Mãe 8"]);
    expect(reads("1 marcada")).toBe(true);
  });

  it("a busca não desmarca ninguém, e diz quantas escondeu", async () => {
    await mount(list(3));
    await mark(0);
    await mark(1);
    await search("aluno 2");
    expect(boxes()).toHaveLength(1);
    expect(reads("2 marcadas, 1 fora da busca")).toBe(true);
    expect(reads("R$ 300,00")).toBe(true);
    await search("ninguém");
    expect(reads("2 marcadas, 2 fora da busca")).toBe(true);
    await search("");
    expect(markedBoxes()).toBe(2);
  });

  it("buscar com a lista rolada leva ao começo dela; com ela no começo, nada se mexe", async () => {
    await mount(list(3));
    await search("aluno 2");
    expect(scrolled).toEqual([]);
    Object.assign(top, { section: -900, bar: 64 });
    await mark(0);
    expect(scrolled).toEqual([]);
    await search("aluno");
    expect(scrolled).toEqual(["section"]);
    await search("");
    expect(scrolled).toEqual(["section", "section"]);
  });

  it("em cinquenta, as outras param, e desmarcar uma solta", async () => {
    await mount(list(52));
    for (let i = 0; i < 50; i += 1) await mark(i);
    expect(reads("50 marcadas, o máximo por vez. Registre estas e continue.")).toBe(true);
    const stopped = () => boxes().filter((e) => props(e).disabled).length;
    expect(stopped()).toBe(2);
    await mark(0, false);
    expect(stopped()).toBe(0);
    expect(reads("o máximo por vez")).toBe(false);
  });
});

describe("Conferir", () => {
  it("sem a data ou sem ninguém marcado, a folha não abre", async () => {
    await mount(list(2));
    await click("Conferir");
    expect(reads("Escolha a data do pagamento.")).toBe(true);
    expect(reads("Marque pelo menos uma mensalidade.")).toBe(true);
    await setDate("2027-03-16");
    await mark(0);
    await click("Conferir");
    expect(reads("A data do pagamento não pode estar no futuro.")).toBe(true);
    expect(sheet().open).toBe(false);
  });

  it("a folha cita também quem a busca escondeu, e o botão só liga depois de 0,6 segundo", async () => {
    await mount(list(3));
    await setDate("2027-03-10");
    for (const at of [0, 1, 2]) await mark(at);
    await search("aluno 2");
    await click("Conferir");
    expect(sheet().open).toBe(true);
    expect(sheet().textContent).toContain(
      "Registrar 3 pagamentos por Pix, recebidos na quarta-feira, 10/03/2027, no total de R$ 450,00?",
    );
    for (const n of [1, 2, 3])
      expect(sheet().textContent).toContain(`Aluno ${n}, março de 2027, R$ 150,00`);
    expect(props(button("Registrar 3")!).disabled).toBe(true);
    await act(async () => void (await vi.advanceTimersByTimeAsync(599)));
    await submit();
    expect(sent).toEqual([]);
    await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
    expect(props(button("Registrar 3")!).disabled).toBe(false);
    await submit();
    expect(sent[0]).toMatchObject({
      ...{ paidOn: "2027-03-10", method: "pix" },
      items: [1, 2, 3].map((n) => ({ invoiceId: `i${n}`, amountCents: 15000 })),
    });
  });
});

const WAITING =
  "Não recebemos a resposta do servidor. Até ele responder, as marcas, a data e a forma ficam paradas. Toque em Conferir e repita o mesmo envio: o que já entrou não entra em dobro.";

/** Marca as `n` primeiras, confere e envia. */
async function sendFirst(n: number) {
  await setDate("2027-03-10");
  for (let i = 0; i < n; i += 1) await mark(i);
  await click("Conferir");
  await ready();
  await submit();
}

describe("o foco, quando a folha fecha", () => {
  const active = () => (doc.activeElement as El).textContent;
  const close = async (from: () => unknown) => {
    await mount(list(2));
    await setDate("2027-03-10");
    await mark(0);
    await click("Conferir");
    await act(async () => {
      doc.activeElement = from();
      props(sheet()).onClose({});
    });
  };

  // No Safari, o botão tocado não recebe o foco: ao fechar, ele está no <body>, na folha ou num botão dela.
  it.each<[string, () => unknown]>([
    ["perdido", () => doc.body],
    ["na folha", sheet],
    ["num botão da folha", () => button("Voltar")],
  ])("%s, volta ao Conferir", async (_, from) => {
    await close(from);
    expect(active()).toBe("Conferir");
  });

  it("em outro campo, fica nele", async () => {
    await close(() => inputs("search")[0]);
    expect(doc.activeElement).toBe(inputs("search")[0]);
  });
});

describe("a resposta", () => {
  it("as registradas saem da lista e das marcas; quem ficou de fora tem o motivo e a ficha", async () => {
    answer = async (batch) => ({
      status: "success",
      data: {
        recorded: batch.items.slice(0, 2),
        left: [
          { invoiceId: "i3", reason: "paid" },
          { invoiceId: "i4", reason: "no_time" },
          { invoiceId: "i5", reason: "changed", balanceCents: 5000 },
        ],
      },
    });
    await mount(list(6));
    await sendFirst(5);
    expect(sheet().open).toBe(false);
    expect(reads("2 pagamentos registrados, no total de R$ 300,00.")).toBe(true);
    expect(reads("Ficaram de fora (3):")).toBe(true);
    expect(reads("Aluno 3 (abre em outra aba), março de 2027: já estava paga")).toBe(true);
    expect(
      reads("Aluno 5 (abre em outra aba), março de 2027: o que falta mudou para R$ 50,00"),
    ).toBe(true);
    const link = box.all().find((e) => e.getAttribute("href")?.includes("/students/s3"))!;
    expect(link.getAttribute("target")).toBe("_blank");
    expect(boxes()).toHaveLength(4);
    // Só a que nem saiu continua marcada.
    expect(markedBoxes()).toBe(1);
    expect(reads("1 marcada")).toBe(true);
    // O servidor disse o que houve com cada uma: o próximo envio tem outro número.
    answer = recordAll;
    await click("Conferir");
    await ready();
    await submit();
    expect(sent[1]!.items).toEqual([{ invoiceId: "i4", amountCents: 15000 }]);
    expect(sent[1]!.requestId).not.toBe(sent[0]!.requestId);
  });

  it("sem resposta: a folha fica, com a frase; tentar de novo, também fechando, usa o mesmo número", async () => {
    answer = async () => {
      throw new TypeError("Failed to fetch");
    };
    await mount(list(3));
    await sendFirst(3);
    const lost =
      "Não recebemos a resposta do servidor. Toque de novo em Registrar 3 pagamentos: o que já entrou não entra em dobro.";
    expect(sheet().open).toBe(true);
    expect(sheet().textContent).toContain(lost);
    await click("Voltar");
    expect(sheet().open).toBe(false);
    expect(reads(WAITING)).toBe(true);
    expect(reads("Toque de novo em Registrar")).toBe(false);
    expect(markedBoxes()).toBe(3);
    answer = recordAll;
    await click("Conferir");
    await ready();
    await submit();
    expect(sent[1]).toEqual(sent[0]);
    expect(reads("3 pagamentos registrados, no total de R$ 450,00.")).toBe(true);
    expect(reads("Nenhuma mensalidade a receber.")).toBe(true);
  });

  it("sem resposta: tudo para até o servidor dizer o que houve, também depois de uma recusa geral", async () => {
    const stopped = () =>
      box.all().filter((e) => e.localName === "fieldset" && props(e).disabled).length;
    answer = async () => {
      throw new TypeError("Failed to fetch");
    };
    await mount(list(3));
    await sendFirst(2);
    await click("Voltar");
    // A data e a forma, e as marcas. A busca continua.
    expect(stopped()).toBe(2);
    await search("aluno 3");
    expect(boxes()).toHaveLength(1);
    expect(reads("2 marcadas, 2 fora da busca")).toBe(true);
    // A tela se atualizou, e a que entrou já não vem na lista: o envio é o mesmo.
    await act(async () => root.render(element(list(3).slice(1))));
    answer = async () => ({ status: "error", message: "Sua sessão terminou." });
    await click("Conferir");
    expect(sheet().textContent).toContain("Registrar 2 pagamentos por Pix");
    await ready();
    await submit();
    expect(sent[1]).toEqual(sent[0]);
    expect(reads("Sua sessão terminou.")).toBe(true);
    expect(stopped()).toBe(2);
    expect(reads("Envio sem resposta: toque em Conferir para repetir o mesmo.")).toBe(true);
    answer = recordAll;
    await click("Conferir");
    await ready();
    await submit();
    expect(sent[2]).toEqual(sent[0]);
    expect(reads("2 pagamentos registrados, no total de R$ 300,00.")).toBe(true);
    expect(stopped()).toBe(0);
    expect(reads("Envio sem resposta")).toBe(false);
  });

  it("uma recusa sem envio perdido não para nada", async () => {
    answer = async () => ({ status: "error", message: "Sua sessão terminou." });
    await mount(list(2));
    await sendFirst(1);
    expect(reads("Envio sem resposta")).toBe(false);
    await mark(0, false);
    expect(markedBoxes()).toBe(0);
  });

  it("em dúvida e fora da lista nova: continua nela e marcada, até o próximo envio", async () => {
    answer = async (batch) => ({
      status: "error",
      data: {
        recorded: [],
        left: [{ invoiceId: batch.items[0]!.invoiceId, reason: "unconfirmed" }],
      },
    });
    await mount(list(3));
    await sendFirst(1);
    await act(async () => root.render(element(list(3).slice(1))));
    expect(boxes()).toHaveLength(3);
    expect(markedBoxes()).toBe(1);
    answer = recordAll;
    await click("Conferir");
    await ready();
    await submit();
    expect(sent[1]).toEqual(sent[0]);
    expect(boxes()).toHaveLength(2);
  });

  it("alguma sem confirmação: ela continua marcada, com o mesmo número", async () => {
    answer = async (batch) => ({
      status: "error",
      data: {
        recorded: [batch.items[0]!],
        left: [{ invoiceId: "i2", reason: "unconfirmed" }],
      },
    });
    await mount(list(3));
    await sendFirst(2);
    expect(
      reads("Aluno 2 (abre em outra aba), março de 2027: não deu para confirmar: continua marcada"),
    ).toBe(true);
    expect(markedBoxes()).toBe(1);
    answer = recordAll;
    await click("Conferir");
    await ready();
    await submit();
    expect(sent[1]!.requestId).toBe(sent[0]!.requestId);
    expect(sent[1]!.items).toEqual([{ invoiceId: "i2", amountCents: 15000 }]);
  });

  it("recusa geral: a frase uma vez só, sem lista, com as marcas de quem não entrou", async () => {
    answer = async (batch) => ({
      status: "error",
      message: "A academia está suspensa.",
      data: { recorded: [batch.items[0]!], left: [] },
    });
    await mount(list(4));
    await sendFirst(3);
    expect(sheet().open).toBe(false);
    expect(reads("A academia está suspensa.")).toBe(true);
    expect(reads("1 pagamento registrado, de R$ 150,00.")).toBe(true);
    expect(reads("Ficaram de fora")).toBe(false);
    expect(boxes()).toHaveLength(3);
    expect(markedBoxes()).toBe(2);
  });

  it("a lista nova do servidor vale: a que voltou a ficar em aberto aparece de novo", async () => {
    await mount(list(3));
    await sendFirst(1);
    expect(boxes()).toHaveLength(2);
    await act(async () => root.render(element(list(3))));
    expect(boxes()).toHaveLength(3);
  });
});

it("academia suspensa: a lista, sem caixinha nem botão, e o aviso", async () => {
  await mount(list(2), "suspended");
  expect(reads("Aluno 2")).toBe(true);
  expect(reads("Academia suspensa: nada pode ser salvo.")).toBe(true);
  expect(boxes()).toEqual([]);
  expect(inputs("date")).toEqual([]);
  expect(button("Conferir")).toBeUndefined();
  expect(inputs("search")).toHaveLength(1);
});

it("sem nada a receber", async () => {
  await mount([]);
  expect(reads("Nenhuma mensalidade a receber.")).toBe(true);
  expect(button("Conferir")).toBeUndefined();
});
