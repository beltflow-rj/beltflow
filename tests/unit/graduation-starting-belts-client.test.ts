import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { translateDbError } from "@/lib/errors";
import type { StartingBeltRow } from "@/lib/graduation/starting-belts";

// "Conferir faixas" (Sprint 10d) em uso: a página, a lista e a Server Action de verdade, com o banco
// de mentira. Como no Next, a página só é refeita depois da ação se ela chamou revalidatePath, e o
// estado da lista continua quando só o ?pagina= muda.

/**
 * O mínimo de DOM para o React montar a tela no Node (o projeto não tem jsdom): a árvore, os
 * atributos e o foco. Não há eventos: `click` e `fill`, abaixo, chamam o que o componente registrou.
 */
const dom = vi.hoisted(() => {
  class FakeNode {
    parentNode: FakeNode | null = null;
    childNodes: FakeNode[] = [];
    namespaceURI = "http://www.w3.org/1999/xhtml";
    style = { setProperty: () => undefined };
    validity = { badInput: false };
    attributes = new Map<string, string>();
    constructor(
      readonly nodeType: number,
      readonly nodeName: string,
      public nodeValue = "",
    ) {}
    get tagName() {
      return this.nodeName;
    }
    get ownerDocument(): FakeDocument {
      return page;
    }
    get firstChild(): FakeNode | null {
      return this.childNodes[0] ?? null;
    }
    get lastChild(): FakeNode | null {
      return this.childNodes.at(-1) ?? null;
    }
    get nextSibling(): FakeNode | null {
      const siblings = this.parentNode?.childNodes ?? [];
      return siblings[siblings.indexOf(this) + 1] ?? null;
    }
    get textContent(): string {
      return this.nodeType === 3
        ? this.nodeValue
        : this.childNodes.map((child) => child.textContent).join("");
    }
    set textContent(text: string) {
      this.childNodes = [];
      if (text !== "") this.appendChild(new FakeNode(3, "#text", text));
    }
    appendChild(child: FakeNode) {
      return this.insertBefore(child, null);
    }
    insertBefore(child: FakeNode, before: FakeNode | null) {
      child.parentNode?.removeChild(child);
      this.childNodes.splice(before ? this.childNodes.indexOf(before) : Infinity, 0, child);
      child.parentNode = this;
      return child;
    }
    removeChild(child: FakeNode) {
      this.childNodes = this.childNodes.filter((other) => other !== child);
      child.parentNode = null;
      return child;
    }
    /** O próprio elemento e tudo o que está dentro dele. */
    get all(): FakeNode[] {
      return [this, ...this.childNodes.flatMap((child) => child.all)];
    }
    contains(other: FakeNode) {
      return this.all.includes(other);
    }
    querySelector(selector: string) {
      const [, name = "", value] = /^\[([\w-]+)="(.*)"\]$/.exec(selector) ?? [];
      return this.all.find((node) => node.attributes.get(name) === value) ?? null;
    }
    setAttribute(name: string, value: unknown) {
      this.attributes.set(name, String(value));
    }
    removeAttribute(name: string) {
      this.attributes.delete(name);
    }
    hasAttribute(name: string) {
      return this.attributes.has(name);
    }
    focus() {
      page.activeElement = this;
    }
    /** Os dois são para a mensagem de erro, que pode rolar a tela até ela ou até o campo. */
    getAttribute() {
      return null;
    }
    closest(name: string): FakeNode | null {
      return this.nodeName === name.toUpperCase() ? this : (this.parentNode?.closest(name) ?? null);
    }
    scrollIntoView() {}
    addEventListener() {}
    removeEventListener() {}
  }
  class FakeDocument extends FakeNode {
    documentElement: FakeNode = this;
    activeElement: FakeNode | null = null;
    defaultView: unknown = null;
    createElement = (name: string) => new FakeNode(1, name.toUpperCase());
    createElementNS = (_namespace: string, name: string) => new FakeNode(1, name);
    createTextNode = (text: string) => new FakeNode(3, "#text", text);
    getElementById = (id: string) => this.querySelector(`[id="${id}"]`);
  }
  const page: FakeDocument = new FakeDocument(9, "#document");
  const view = {
    window: globalThis,
    document: page,
    HTMLIFrameElement: class {},
    HTMLInputElement: FakeNode,
    // Sem layout, ninguém sabe se a mensagem está à vista (form-seen-here.test.ts).
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    getComputedStyle: () => ({ scrollPaddingTop: "auto" }),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  page.defaultView = Object.assign(globalThis, view);
  return { page, FakeNode };
});
type Node = InstanceType<typeof dom.FakeNode>;

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const LEVEL = "55555555-0000-4000-8000-000000000001";
const id = (n: number) => `44444444-0000-4000-8000-${String(n).padStart(12, "0")}`;

type SentRow = { student_id: string; belt_since: string };
const bank = vi.hoisted(() => ({
  /** Quem está na fila agora: gravou, saiu. */
  queue: [] as StartingBeltRow[],
  /** Recusas a mais, por aluno (a de quem não está na fila o banco dá sozinho). */
  refusals: {} as Record<string, string>,
  /** O que cada chamada trouxe. */
  calls: [] as SentRow[][],
}));
const network = vi.hoisted(() => ({
  /** A resposta só chega depois disto. */
  delay: Promise.resolve(),
  /** A próxima resposta se perde: o banco grava, e o navegador não fica sabendo. */
  loseAnswer: false,
}));
const next = vi.hoisted(() => ({ revalidated: false, refresh: async () => {} }));
const session = vi.hoisted(() => ({ membershipId: "" }));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => undefined,
  redirect: () => undefined,
  unstable_rethrow: () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => (next.revalidated = true) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: session.membershipId, role: "owner", permissions: [] },
    user: { id: "u", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/data/classes", () => ({}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/graduation", () => ({
  getApproverProfile: async () => ({ fullName: "Mestre", belt: "black", degree: 3, active: true }),
  getStartingBeltQueue: async () => bank.queue,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    // confirm_starting_belts: tudo ou nada, com o motivo de cada aluno recusado.
    rpc: async (_name: string, { p_rows: rows }: { p_rows: SentRow[] }) => {
      bank.calls.push(rows);
      const waiting = new Set(bank.queue.map((row) => row.studentId));
      const data = rows.map(({ student_id }) => ({
        student_id,
        error_key:
          bank.refusals[student_id] ?? (waiting.has(student_id) ? null : "belt_already_confirmed"),
      }));
      const sent = new Set(rows.map((row) => row.student_id));
      if (data.every((result) => result.error_key === null))
        bank.queue = bank.queue.filter((row) => !sent.has(row.studentId));
      return { data, error: null };
    },
  }),
}));
vi.mock("@/features/graduation/actions", async (importOriginal) => {
  const { confirmStartingBeltsAction } =
    await importOriginal<typeof import("@/features/graduation/actions")>();
  const throughNetwork: typeof confirmStartingBeltsAction = async (...args) => {
    next.revalidated = false;
    const result = await confirmStartingBeltsAction(...args);
    await network.delay;
    if (network.loseAnswer) {
      network.loseAnswer = false;
      throw new TypeError("Failed to fetch");
    }
    if (next.revalidated) await next.refresh();
    return result;
  };
  return { confirmStartingBeltsAction: throughNetwork };
});

const { default: StartingBeltsPage } =
  await import("@/app/app/[academySlug]/graduation/confirm/page");

function row(n: number, over: Partial<StartingBeltRow> = {}): StartingBeltRow {
  return {
    studentId: id(n),
    fullName: `Aluno ${n}`,
    registrationNumber: n,
    birthDate: "1998-05-10",
    declared: true,
    levelId: LEVEL,
    belt: "blue",
    degree: 0,
    beltSince: null,
    degreeSince: null,
    blockedBy: null,
    reasons: [],
    ...over,
  };
}
const rows = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => row(from + i));

let root: Root;
let screen: Node;
/** Abre a página do endereço. Com a tela já aberta, é a troca de página do Next: numa transição. */
const open = (pagina = 1) =>
  act(async () => {
    next.refresh = async () => {
      const page = await StartingBeltsPage({
        params: Promise.resolve({ academySlug: ACADEMY.slug }),
        searchParams: Promise.resolve(pagina > 1 ? { pagina: String(pagina) } : {}),
      } as Parameters<typeof StartingBeltsPage>[0]);
      startTransition(() => root.render(page));
    };
    await next.refresh();
  });

type Props = {
  type?: string;
  value?: string;
  checked?: boolean;
  onClick?: (event: object) => void;
  onChange?: (event: object) => void;
  onSubmit?: (event: object) => void;
};
/** O que o componente passou para o elemento. */
const props = (node: Node | undefined): Props =>
  Object.entries(node ?? {}).find(([key]) => key.startsWith("__reactProps$"))?.[1] ?? {};
const button = (name: string) =>
  screen.all.find((node) => node.nodeName === "BUTTON" && node.textContent === name);
const isOff = (name: string) => button(name)?.hasAttribute("disabled");
/** Clique ou toque: botão desligado não recebe; o de enviar envia o formulário dele. */
const click = (name: string) =>
  act(async () => {
    const node = button(name);
    if (!node) throw new Error(`não existe o botão "${name}"`);
    if (node.hasAttribute("disabled")) return;
    const { type, onClick } = props(node);
    const form = screen.all.find((other) => other.nodeName === "FORM" && other.contains(node));
    if (type === "submit") props(form).onSubmit?.({ preventDefault: () => undefined });
    else onClick?.({});
  });
const item = (n: number) =>
  screen.all.find((node) => node.attributes.get("data-student-id") === id(n));
const field = (n: number, type: "checkbox" | "date") =>
  item(n)?.all.find((node) => props(node).type === type);
/** Marca o aluno e escreve desde quando ele está na faixa. */
const fill = (n: number, beltSince = "2024-05-01") =>
  act(async () => {
    props(field(n, "checkbox")).onChange?.({ target: { checked: true } });
    props(field(n, "date")).onChange?.({ target: { value: beltSince } });
  });
/** O que a linha do aluno mostra. */
const shown = (n: number) => ({
  marked: props(field(n, "checkbox")).checked,
  beltSince: props(field(n, "date")).value,
});
/** O botão que grava só liga depois do tempo de um toque duplo. */
const waitDoubleTap = () => act(async () => vi.advanceTimersByTime(600));
/** Os dois passos, sem pressa. */
async function confirm(count: number) {
  await click("Confirmar marcados");
  await waitDoubleTap();
  await click(count === 1 ? "Confirmar 1 faixa" : `Confirmar ${count} faixas`);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  Object.assign(bank, { queue: rows(1, 45), refusals: {}, calls: [] });
  Object.assign(network, { delay: Promise.resolve(), loseAnswer: false });
  // O rascunho é por vínculo e sobrevive à tela: com um vínculo por teste, um não vê o do outro.
  session.membershipId = crypto.randomUUID();
  screen = dom.page.createElement("div");
  dom.page.appendChild(screen);
  root = createRoot(screen as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  dom.page.removeChild(screen);
  vi.useRealTimers();
});

describe("dois passos", () => {
  it("dois toques rápidos abrem a frase e não gravam; o botão liga sozinho logo depois", async () => {
    await open();
    await fill(1);
    await click("Confirmar marcados");
    expect(screen.textContent).toContain("Você vai confirmar a faixa atual de 1 aluno.");
    expect(isOff("Confirmar 1 faixa")).toBe(true);
    await click("Confirmar 1 faixa");
    expect(bank.calls).toEqual([]);

    await waitDoubleTap();
    expect(isOff("Confirmar 1 faixa")).toBe(false);
    await click("Confirmar 1 faixa");
    expect(bank.calls).toHaveLength(1);
    expect(screen.textContent).toContain("1 faixa confirmada.");
  });

  it("voltar e abrir de novo: o botão começa desligado outra vez", async () => {
    await open();
    await fill(1);
    await click("Confirmar marcados");
    await waitDoubleTap();
    await click("Voltar");
    await click("Confirmar marcados");
    expect(isOff("Confirmar 1 faixa")).toBe(true);
    expect(isOff("Voltar")).toBe(false);
  });
});

describe("a fila mudou com a lista aberta", () => {
  it("a resposta se perdeu depois de gravar: a segunda tentativa conta quem já estava confirmado", async () => {
    await open();
    await fill(1);
    await fill(2);
    network.loseAnswer = true;
    await confirm(2);
    expect(screen.querySelector('[role="alert"]')).not.toBeNull();
    expect(shown(1).marked).toBe(true);

    await confirm(2);
    expect(screen.textContent).toContain(
      "Nada foi gravado agora. 2 alunos já estavam confirmados e saíram da lista.",
    );
    expect(screen.textContent).toContain("Faltam 43 alunos");
    expect(item(1) ?? item(2)).toBeUndefined();
    expect(screen.textContent).toContain("Nenhum aluno marcado nesta página");
    // Não há o que corrigir: a mensagem fica em cima da lista nova, e o foco vai para ela.
    expect(screen.textContent.indexOf("Nada foi gravado agora.")).toBeLessThan(
      screen.textContent.indexOf("Faltam 43 alunos"),
    );
    expect(dom.page.activeElement?.textContent).toContain("Nada foi gravado agora.");
  });

  it("era o último da fila: a mensagem aparece junto de Nenhuma faixa para confirmar", async () => {
    bank.queue = rows(1, 1);
    await open();
    await fill(1);
    network.loseAnswer = true;
    await confirm(1);
    await confirm(1);
    expect(screen.textContent).toContain(
      "Nada foi gravado agora. 1 aluno já estava confirmado e saiu da lista.",
    );
    expect(screen.textContent).toContain("Nenhuma faixa para confirmar");
  });

  it("outra pessoa confirmou um dos marcados: só ele sai, e o resto grava em seguida", async () => {
    await open();
    await fill(1);
    await fill(2, "2023-02-01");
    await fill(3, "2022-03-01");
    bank.queue = bank.queue.slice(1);
    await confirm(3);
    expect(screen.textContent).toContain(
      "Nada foi gravado agora. 1 aluno já estava confirmado e saiu da lista. Confirme de novo quem continua marcado.",
    );
    expect(item(1)).toBeUndefined();
    expect(shown(2)).toEqual({ marked: true, beltSince: "2023-02-01" });
    expect(shown(3)).toEqual({ marked: true, beltSince: "2022-03-01" });

    await confirm(2);
    expect(bank.calls.at(-1)?.map((sent) => [sent.student_id, sent.belt_since])).toEqual([
      [id(2), "2023-02-01"],
      [id(3), "2022-03-01"],
    ]);
    expect(screen.textContent).toContain("2 faixas confirmadas.");
  });

  it("a confirmação foi anulada: o aluno volta para a lista sem a marca e a data de antes", async () => {
    await open();
    await fill(1);
    await confirm(1);
    bank.queue = rows(1, 45);
    await act(next.refresh);
    expect(shown(1)).toEqual({ marked: false, beltSince: "" });
  });

  it("a ficha mudou: a linha mostra a faixa de agora, sem a marca, e diz o que fazer", async () => {
    await open();
    await fill(1);
    await fill(2);
    bank.queue = [row(1, { levelId: LEVEL.replace("1", "2"), belt: "purple" }), ...rows(2, 45)];
    bank.refusals = { [id(1)]: "justification_required" };
    await confirm(2);
    expect(screen.textContent).toContain(
      "Nada foi gravado. Confira os alunos com aviso e confirme de novo.",
    );
    expect(item(1)?.textContent).toContain("Roxa");
    expect(item(1)?.textContent).toContain(
      "A ficha deste aluno mudou. Confira a faixa e marque de novo.",
    );
    expect(shown(1)).toEqual({ marked: false, beltSince: "" });
    expect(shown(2)).toEqual({ marked: true, beltSince: "2024-05-01" });
    expect(dom.page.activeElement).toBe(field(1, "checkbox"));
  });

  it("a faixa foi desligada nos critérios: a linha perde a caixa e mostra o caminho", async () => {
    await open();
    await fill(1);
    await fill(2);
    bank.queue = [row(1, { blockedBy: "level", levelId: null }), ...rows(2, 45)];
    bank.refusals = { [id(1)]: "belt_level_inactive" };
    await confirm(2);
    expect(screen.textContent).toContain("Nada foi gravado. Confira os alunos com aviso");
    expect(item(1)?.textContent).toContain(translateDbError({ message: "belt_level_inactive" }));
    expect(item(1)?.textContent).toContain("Escolher a faixa");
    expect(field(1, "checkbox")).toBeUndefined();
    expect(screen.textContent).toContain("1 aluno marcado nesta página");
  });
});

describe("a mensagem é da página em que a pessoa confirmou", () => {
  it("trocar de página tira a de erro e guarda as marcas", async () => {
    await open();
    await fill(1);
    await fill(2);
    bank.refusals = { [id(1)]: "graduation_date_invalid" };
    await confirm(2);
    expect(screen.textContent).toContain("Nada foi gravado.");
    await open(2);
    expect(screen.textContent).toContain("Página 2 de 3");
    expect(screen.textContent).not.toContain("Nada foi gravado");
    await open();
    expect(screen.textContent).not.toContain("Nada foi gravado");
    expect(shown(1).marked).toBe(true);
  });

  it("trocar de página tira a de sucesso", async () => {
    await open();
    await fill(1);
    await confirm(1);
    expect(screen.textContent).toContain("1 faixa confirmada.");
    await open(2);
    expect(screen.textContent).not.toContain("1 faixa confirmada.");
  });

  it("trocar de página com o envio no meio do caminho: a resposta aparece na página nova", async () => {
    let answer = () => {};
    network.delay = new Promise((resolve) => (answer = resolve));
    await open();
    await fill(1);
    await confirm(1);
    await open(2);
    await act(async () => answer());
    expect(screen.textContent).toContain("Página 2 de 3");
    expect(screen.textContent).toContain("1 faixa confirmada.");
  });

  it("a última página ficou vazia: a mensagem continua na que sobrou, mesmo se a lista vier depois", async () => {
    bank.queue = rows(1, 41);
    await open(3);
    const { refresh } = next;
    next.refresh = async () => {};
    await fill(41);
    await confirm(1);
    expect(screen.textContent).toContain("1 faixa confirmada.");
    await act(refresh);
    expect(screen.textContent).toContain("Página 2 de 2");
    expect(screen.textContent).toContain("1 faixa confirmada.");
  });
});
