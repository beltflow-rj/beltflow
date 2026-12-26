import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ListContact } from "@/components/actions/list-contact";
import { OpenedByProvider } from "@/components/app/opened-by";
import { clearRollStorage } from "@/components/app/sign-out-form";
import { WhatsappLink } from "@/components/finance/whatsapp-link";
import { markOpened, OPENED_MAX_AGE_MS, openedText, sweepOpened } from "@/lib/whatsapp-opened";

// "Vence em breve" e "Ainda não vieram": quem para no meio da lista sabe para quem já abriu a conversa.
class MemoryStorage implements Storage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const OWNER = { userId: "user-a", academyId: "academia-a" };
const ROW = "11111111-0000-4000-8000-000000000001";
const at = (time: string) => new Date(`2027-02-25T${time}:00`).getTime();
let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
});

describe("o que fica no aparelho", () => {
  it("guarda só o id e a hora, e diz quando abriu, por 24 horas", () => {
    markOpened(storage, OWNER, ROW, at("10:32"));
    expect([...storage.data.values()]).toEqual([JSON.stringify({ [ROW]: at("10:32") })]);
    const read = (now: number) => openedText(storage, OWNER, ROW, now);
    expect(read(at("18:00"))).toBe("Aberto hoje às 10:32");
    expect(read(at("10:32") + OPENED_MAX_AGE_MS - 1)).toBe("Aberto ontem às 10:32");
    expect(read(at("10:32") + OPENED_MAX_AGE_MS)).toBeNull();
    expect(openedText(storage, OWNER, "outra", at("10:33"))).toBeNull();
  });

  it("outra conta e outra academia não veem; a outra conta ainda apaga", () => {
    markOpened(storage, OWNER, ROW, at("10:32"));
    const other = { ...OWNER, userId: "user-b" };
    expect(openedText(storage, other, ROW, at("10:33"))).toBeNull();
    expect(openedText(storage, { ...OWNER, academyId: "b" }, ROW, at("10:33"))).toBeNull();
    sweepOpened(storage, { ...OWNER, academyId: "b" }, at("10:33"));
    expect(storage.length).toBe(1);
    sweepOpened(storage, other, at("10:33"));
    expect(storage.length).toBe(0);
  });

  it("o vencido sai na próxima visita, e o estragado não quebra", () => {
    markOpened(storage, OWNER, ROW, at("10:32"));
    markOpened(storage, OWNER, "nova", at("23:00"));
    sweepOpened(storage, OWNER, at("10:32") + OPENED_MAX_AGE_MS);
    expect([...storage.data.values()]).toEqual([JSON.stringify({ nova: at("23:00") })]);
    const [key] = storage.data.keys();
    storage.setItem(key!, "{estragado");
    expect(openedText(storage, OWNER, ROW, at("10:33"))).toBeNull();
    markOpened(null, OWNER, ROW);
    expect(openedText(null, OWNER, ROW)).toBeNull();
  });

  it("Sair apaga", () => {
    markOpened(storage, OWNER, ROW, at("10:32"));
    storage.setItem("outra.coisa", "fica");
    clearRollStorage(storage);
    expect([...storage.data.keys()]).toEqual(["outra.coisa"]);
  });
});

describe("a linha", () => {
  let root: Root;
  type El = { localName: string; textContent: string };
  let box: { all: () => El[]; textContent: string };
  const mark = { academyId: OWNER.academyId, id: ROW };
  const HREF = "https://wa.me/5521988887777?text=Oi";
  const LINES = {
    "Vence em breve": createElement(WhatsappLink, {
      offer: { href: HREF, to: "Carla" },
      about: "avisar Ana",
      mark,
    }),
    "Ainda não vieram": createElement(ListContact, {
      who: "Ana",
      offer: {
        ...{ target: "student", name: "Ana", message: "Oi", whatsappHref: HREF },
        ...{ telHref: null, blockedReason: null, blockedText: null },
      },
      mark,
    }),
  };
  const mount = async (node: (typeof LINES)[keyof typeof LINES], userId = OWNER.userId) => {
    const el = doc.createElement("div");
    doc.body.appendChild(el);
    box = el;
    root = createRoot(el);
    await act(async () => root.render(createElement(OpenedByProvider, { userId } as never, node)));
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: at("10:32") });
    Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
  });

  it.each(Object.entries(LINES))(
    "%s: aberta a conversa, diz a hora, sem dizer que enviou, e continua dizendo na volta",
    async (_name, node) => {
      await mount(node);
      expect(box.textContent).not.toContain("Aberto");
      const link = box.all().find((e) => e.localName === "a")!;
      await act(async () => void props(link).onClick({}));
      expect(box.textContent).toContain("Aberto hoje às 10:32");
      expect(box.textContent).not.toMatch(/enviad/i);
      await act(async () => root.unmount());
      vi.setSystemTime(at("15:00"));
      await mount(node);
      expect(box.textContent).toContain("Aberto hoje às 10:32");
      await act(async () => root.unmount());
      await mount(node, "user-b");
      expect(box.textContent).not.toContain("Aberto");
    },
  );

  it("sem a marca (o recibo), é só o link", async () => {
    await mount(createElement(WhatsappLink, { offer: { href: HREF, to: null }, about: "recibo" }));
    const link = box.all().find((e) => e.localName === "a")!;
    expect(props(link).onClick).toBeUndefined();
    expect(renderToStaticMarkup(LINES["Vence em breve"])).toContain(HREF);
  });
});
