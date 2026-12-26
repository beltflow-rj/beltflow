import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  BatchPayment,
  BatchResult,
  DayPayment,
  LostBatch,
  PendingInvoice,
} from "@/lib/finance/batch-payments";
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
const { OpenedByProvider } = await import("@/components/app/opened-by");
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
const lookedUp: LostBatch[] = [];
let lookUp: (lost: LostBatch) => Promise<ActionState<PendingInvoice[]>>;

/** O sessionStorage da aba: recarregar a página é montar de novo com o mesmo. */
const saved = new Map<string, string>();
Object.assign(window, {
  sessionStorage: {
    get length() {
      return saved.size;
    },
    key: (i: number) => [...saved.keys()][i] ?? null,
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  },
});
/** Quem abriu a aba, e a academia da página. */
const OWNER = { userId: "conta-1", academyId: "academia-1" };

const invoice = (n: number, over: Partial<PendingInvoice> = {}): PendingInvoice => ({
  id: `i${n}`,
  studentId: `s${n}`,
  studentName: `Aluno ${n}`,
  registrationNumber: 100 + n,
  guardians: [`Mãe ${n}`],
  competence: "2027-03-01",
  dueOn: "2027-03-10",
  balanceCents: 15000,
  homonym: false,
  version: "v1",
  payments: [],
  ...over,
});
const list = (n: number) => Array.from({ length: n }, (_, i) => invoice(i + 1));
const element = (invoices: PendingInvoice[], kind: "suspended" | null = null, owner = OWNER) =>
  createElement(
    AcademyReadOnlyProvider,
    { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
    createElement(
      OpenedByProvider,
      { userId: owner.userId } as Parameters<typeof OpenedByProvider>[0],
      createElement(BatchPayments, {
        slug: "academia-a",
        academyId: owner.academyId,
        invoices,
        today: "2027-03-15",
        record: (_, batch) => (sent.push(batch), answer(batch)),
        lookUp: (lost) => (lookedUp.push(lost), lookUp(lost)),
      }),
    ),
  );
async function mount(invoices: PendingInvoice[], kind: "suspended" | null = null, owner = OWNER) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await act(async () => root.render(element(invoices, kind, owner)));
}
/** Sai da tela e volta, com a lista que o banco tem agora. */
async function reload(invoices: PendingInvoice[], owner = OWNER) {
  await act(async () => root.unmount());
  await mount(invoices, null, owner);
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
/** Quantas rolagens o navegador desfaz (o Safari, com a de antes ainda terminando). */
let undone = 0;
Object.assign(HTMLElement.prototype, {
  getBoundingClientRect(this: HTMLElement) {
    return { top: this.localName === "section" ? top.section : top.bar };
  },
  scrollIntoView(this: HTMLElement) {
    scrolled.push(this.localName);
    if (scrolled.length > undone) Object.assign(top, { section: 0, bar: 1 });
  },
});

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(top, { section: 0, bar: 1 });
  scrolled.length = 0;
  undone = 0;
  sent.length = 0;
  drawn.length = 0;
  answer = recordAll;
  saved.clear();
  lookedUp.length = 0;
  lookUp = async () => ({ status: "error", message: "não era para ler" });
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
    // O navegador desfaz a primeira: a do quadro seguinte vale.
    undone = 2;
    Object.assign(top, { section: -900, bar: 64 });
    await search("");
    await ready();
    expect(scrolled).toEqual(["section", "section", "section"]);
    expect(top).toEqual({ section: 0, bar: 1 });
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
    // Com alguém ainda marcado, a data ficou; sem ninguém, ela sai.
    expect(sent[1]!.paidOn).toBe("2027-03-10");
    expect(props(inputs("date")[0]!).value).toBe("");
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

const pix: DayPayment = { id: "p1", paidOn: "2027-03-10", amountCents: 18000, method: "pix" };
const ALREADY = "Já tem R$ 180,00 por Pix em 10/03/2027.";

describe("o mesmo Pix duas vezes", () => {
  it("escolhida a data, a linha e a folha avisam, e o envio diz que o aviso foi visto", async () => {
    await mount([invoice(1, { payments: [pix] }), invoice(2)]);
    expect(reads(ALREADY)).toBe(false);
    await setDate("2027-03-09");
    expect(reads(ALREADY)).toBe(false);
    drawn.length = 0;
    await setDate("2027-03-10");
    expect(boxes()).toHaveLength(2);
    expect(reads(ALREADY)).toBe(true);
    // Só a linha dele muda.
    expect(drawn).toEqual(["Mãe 1"]);
    await mark(0);
    await click("Conferir");
    expect(sheet().textContent).toContain(ALREADY);
    await ready();
    await submit();
    expect(sent[0]!.shown).toEqual(["p1"]);
  });

  it("o de um colega, que a lista não trazia: fica de fora e marcada; o envio seguinte já avisa", async () => {
    answer = async () => ({
      status: "success",
      data: { recorded: [], left: [{ invoiceId: "i1", reason: "same_day", payments: [pix] }] },
    });
    await mount(list(2));
    await sendFirst(1);
    expect(sent[0]!.shown).toEqual([]);
    expect(reads("já tem R$ 180,00 por Pix em 10/03/2027: continua marcada, confira")).toBe(true);
    expect(markedBoxes()).toBe(1);
    expect(props(inputs("date")[0]!).value).toBe("2027-03-10");
    expect(reads(ALREADY)).toBe(true);
    answer = recordAll;
    await click("Conferir");
    expect(sheet().textContent).toContain(ALREADY);
    await ready();
    await submit();
    expect(sent[1]!.shown).toEqual(["p1"]);
    expect(sent[1]!.requestId).not.toBe(sent[0]!.requestId);
  });
});

describe("a folha ajuda a conferir", () => {
  it("os responsáveis, na folha e no resultado, e a matrícula do homônimo", async () => {
    await mount([invoice(1, { homonym: true }), invoice(2)]);
    await setDate("2027-03-10");
    await mark(0);
    await click("Conferir");
    expect(sheet().textContent).toContain("Aluno 1, matrícula 0101, março de 2027, R$ 150,00");
    expect(sheet().textContent).toContain("Responsável: Mãe 1");
    await ready();
    await submit();
    const result = () => box.all().find((e) => e.getAttribute("role") === "status")!.textContent;
    expect(result()).toContain(
      "Aluno 1, matrícula 0101, março de 2027, R$ 150,00Responsável: Mãe 1",
    );
    answer = async () => ({
      status: "success",
      data: { recorded: [], left: [{ invoiceId: "i2", reason: "paid" }] },
    });
    await sendFirst(1);
    expect(result()).toContain("já estava pagaResponsável: Mãe 2");
  });

  it("data de há mais de dois meses: o destaque; de há 60 dias, não", async () => {
    const old = "Esta data é de há mais de dois meses. Confira o ano.";
    await mount(list(1));
    await setDate("2026-03-10");
    await mark(0);
    await click("Conferir");
    expect(sheet().textContent).toContain(old);
    await click("Voltar");
    await setDate("2027-01-14");
    await click("Conferir");
    expect(sheet().textContent).not.toContain(old);
  });

  it("“Pagou outro valor” leva às mensalidades da ficha, em outra aba, fora do rótulo da caixinha", async () => {
    await mount(list(1));
    const link = box.all().find((e) => e.textContent.startsWith("Pagou outro valor"))!;
    expect(link.getAttribute("href")).toBe("/app/academia-a/students/s1#mensalidades");
    expect(link.getAttribute("target")).toBe("_blank");
    const label = box
      .all()
      .find((e) => e.localName === "label" && e.textContent.includes("Aluno 1"))!;
    expect(label.textContent).not.toContain("Pagou outro valor");
  });
});

describe("sair da tela e voltar", () => {
  const BACK = "Suas marcas de antes continuam aqui.";
  const DAY = "2027-03-10";
  const date = () => props(inputs("date")[0]!).value;

  it("as marcas, a data e a forma voltam, com a frase, e nada de nome nem valor fica na aba", async () => {
    await mount(list(3));
    expect(reads(BACK)).toBe(false);
    await setDate(DAY);
    await mark(0);
    await mark(2);
    await act(
      async () =>
        void props(box.all().find((e) => e.localName === "select")!).onChange({
          target: { value: "cash" },
        }),
    );
    await reload(list(3));
    expect(reads(BACK)).toBe(true);
    expect(markedBoxes()).toBe(2);
    expect(date()).toBe(DAY);
    expect([...saved.values()].join()).not.toMatch(/Aluno|Mãe|15000|150,00/);
    await click("Conferir");
    await ready();
    await submit();
    expect(sent[0]).toMatchObject({ paidOn: DAY, method: "cash" });
    expect(sent[0]!.items.map((i) => i.invoiceId)).toEqual(["i1", "i3"]);
    // Registrado: não sobra nada na aba.
    expect(saved.size).toBe(0);
    expect(reads(BACK)).toBe(false);
  });

  it("a que foi paga ou mudou de valor sai das marcas; sem nenhuma, a data sai junto", async () => {
    await mount(list(3));
    await setDate(DAY);
    for (const at of [0, 1, 2]) await mark(at);
    const now = [invoice(1), invoice(2, { balanceCents: 5000, version: "v2" })];
    await reload(now);
    expect(markedBoxes()).toBe(1);
    expect(reads("1 marcada")).toBe(true);
    await reload(now.slice(1));
    expect(markedBoxes()).toBe(0);
    expect(reads(BACK)).toBe(false);
    expect(date()).toBe("");
    expect(saved.size).toBe(0);
  });

  it("outra conta ou outra academia não vê as marcas, e depois de 12 horas elas somem", async () => {
    await mount(list(2));
    await setDate(DAY);
    await mark(0);
    await reload(list(2), { ...OWNER, academyId: "academia-2" });
    expect(markedBoxes()).toBe(0);
    await reload(list(2));
    expect(markedBoxes()).toBe(1);
    vi.setSystemTime(Date.now() + 12 * 60 * 60 * 1000 + 1);
    await reload(list(2));
    expect(markedBoxes()).toBe(0);
    await mark(0);
    await reload(list(2), { ...OWNER, userId: "conta-2" });
    expect(markedBoxes()).toBe(0);
    expect(saved.size).toBe(0);
  });

  /** Marca duas, envia, e a página recarrega antes da resposta. A primeira entrou. */
  async function reloadWithoutAnswer() {
    let cut = () => {};
    answer = () =>
      new Promise((_, fail) => {
        cut = () => fail(new TypeError("Failed to fetch"));
      });
    await mount(list(3));
    await sendFirst(2);
    await act(async () => root.unmount());
    // Ninguém mais lê esta resposta. Sem ela, o React seguraria as transições da tela seguinte.
    await act(async () => cut());
    await mount([]);
    lookedUp.length = 0;
    answer = async (batch) => ({
      status: "success",
      data: { recorded: batch.items, left: [] },
    });
  }

  it("o envio sem resposta volta travado, com o mesmo número, e repetir diz o que entrou", async () => {
    await reloadWithoutAnswer();
    lookUp = async () => ({ status: "success", data: list(2) });
    await reload(list(3).slice(1));
    expect(lookedUp).toEqual([
      {
        requestId: sent[0]!.requestId,
        items: [
          { invoiceId: "i1", version: "v1" },
          { invoiceId: "i2", version: "v1" },
        ],
      },
    ]);
    expect(reads(WAITING)).toBe(true);
    expect(reads(BACK)).toBe(false);
    // A que entrou saiu da lista, e não está escondida pela busca.
    expect(reads("2 marcadas")).toBe(true);
    expect(reads("fora da busca")).toBe(false);
    const stopped = () =>
      box.all().filter((e) => e.localName === "fieldset" && props(e).disabled).length;
    expect(stopped()).toBe(2);
    await click("Conferir");
    expect(sheet().textContent).toContain("Aluno 1, março de 2027, R$ 150,00");
    await ready();
    await submit();
    expect(sent[1]).toEqual(sent[0]);
    expect(reads("2 pagamentos registrados, no total de R$ 300,00.")).toBe(true);
    expect(stopped()).toBe(0);
    expect(saved.size).toBe(0);
  });

  it("todas entraram: a lista vazia não esconde o envio", async () => {
    await reloadWithoutAnswer();
    lookUp = async () => ({ status: "success", data: list(2) });
    await reload([]);
    expect(reads(WAITING)).toBe(true);
    await click("Conferir");
    await ready();
    await submit();
    expect(reads("2 pagamentos registrados")).toBe(true);
  });

  it("sem conseguir ler o envio: continua travado, e Conferir tenta de novo", async () => {
    await reloadWithoutAnswer();
    lookUp = async () => ({ status: "error", message: "Sem conexão." });
    await reload(list(3).slice(1));
    expect(reads("Sem conexão.")).toBe(true);
    expect(sheet().open).toBe(false);
    lookUp = async () => ({ status: "success", data: list(2) });
    await click("Conferir");
    expect(reads("Sem conexão.")).toBe(false);
    expect(reads(WAITING)).toBe(true);
    // Uma recusa geral não fala do envio: ele continua travado, também recarregando outra vez.
    answer = async () => ({ status: "error", message: "Sua sessão terminou." });
    await click("Conferir");
    await ready();
    await submit();
    await reload(list(3).slice(1));
    expect(reads(WAITING)).toBe(true);
    expect(lookedUp.at(-1)!.requestId).toBe(sent[0]!.requestId);
  });
});
