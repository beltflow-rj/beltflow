import { doc, props, sight } from "./support/mini-dom";

import { act, createElement, startTransition, useActionState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FormMessage } from "@/components/forms/form-parts";
import { type ActionState, initialActionState } from "@/lib/forms";

// "Salvo" onde a pessoa está (Sprint 18a). Em Configurações, no celular, a confirmação nascia no alto, longe do botão, e
// parecia que o toque não tinha feito nada. No navegador: tests/e2e/long-forms.spec.ts.

type El = {
  localName: string;
  name: string;
  textContent: string;
  isConnected: boolean;
  focus: () => void;
  all: () => El[];
  getAttribute: (name: string) => string | null;
};
let box: El;
let root: Root;
let answer: ActionState;
/** O formulário que remonta a cada resposta (formKey) e o que continua o mesmo. */
function Form({ remounts = false }: { remounts?: boolean }) {
  const [state, action] = useActionState(async () => ({ ...answer }), initialActionState);
  return createElement(
    "form",
    { action, key: remounts ? state.status : "same" },
    createElement(FormMessage, { state }),
    createElement("input", { name: "city" }),
    createElement("button", { type: "submit" }, "Salvar"),
  );
}
const all = (tag: string) => box.all().filter((el) => el.localName === tag);
const button = () => all("button")[0]!;
const status = () => box.all().filter((el) => el.getAttribute("role") === "status");
const copies = (within = doc.body): El[] =>
  within.all().filter((el: El) => el.getAttribute("data-seen-here"));
async function mount(node = createElement(Form), tag = "div") {
  box = doc.body.appendChild(doc.createElement(tag));
  root = createRoot(box as unknown as Element);
  await act(async () => root.render(node));
}
/** Envia pelo botão, que para durante o envio: o foco se perde. `from`: a pessoa já foi para outro campo. */
async function save(from?: El) {
  doc.listeners.forEach(([type, listener]: [string, (event: object) => void]) => {
    if (type === "submit") listener({ submitter: button() });
  });
  doc.activeElement = doc.body;
  if (from) {
    from.focus();
    doc.emit("focusin");
  }
  await act(async () => startTransition(() => props(all("form")[0]!).action(new FormData())));
}
/** Onde a mensagem está: quanto dela aparece, e a que altura da tela ela começa. */
const message = (ratio: number, top: number) => act(async () => sight(status()[0], ratio, top));

beforeEach(() => {
  vi.useFakeTimers();
  answer = { status: "success", message: "Configurações salvas." };
});
afterEach(async () => {
  await act(async () => root.unmount());
  doc.body.removeChild(box);
  vi.useRealTimers();
});

describe("o que deu certo, com a mensagem fora da vista", () => {
  it("a mesma frase aparece flutuando, só para os olhos, e sem segurar toque", async () => {
    await mount();
    await save();
    await message(0, -900);
    const [copy, ...others] = copies();
    expect(others).toEqual([]);
    const text = copy!.all().find((el) => el.getAttribute("data-text"))!;
    expect(text.getAttribute("data-text")).toBe("Configurações salvas.");
    expect(props(text).className).toContain("before:content-[attr(data-text)]");
    expect(props(copy).className).toMatch(/pointer-events-none fixed .*top-\[/);
    // O leitor de tela ouve uma vez: a cópia é só desenho, fora da região que ele lê.
    expect(props(copy)["aria-hidden"]).toBe(true);
    expect(copy!.textContent).toBe("");
    expect(status().map((el) => el.textContent)).toEqual(["Configurações salvas."]);
  });

  it("à vista, não há cópia; com ela embaixo, a cópia aparece embaixo", async () => {
    await mount();
    await save();
    await message(1, 200);
    expect(copies()).toEqual([]);
    await save();
    await message(0, 900);
    expect(props(copies()[0]).className).toMatch(/bottom-\[/);
  });

  it("atrás do cabeçalho do celular, metade dela não se vê: a cópia aparece", async () => {
    await mount();
    await save();
    await message(0.3, 40);
    expect(props(copies()[0]).className).toMatch(/top-\[/);
  });

  it("some quando a pessoa chega na mensagem, e não volta quando ela rola de novo", async () => {
    await mount();
    await save();
    await message(0, -900);
    await message(1, 100);
    expect(copies()).toEqual([]);
    await message(0, -900);
    expect(copies()).toEqual([]);
  });

  it("some sozinha, com mais tempo para a frase comprida", async () => {
    for (const [text, still, gone] of [
      ["Salvo.", 5_900, 200],
      ["a".repeat(200), 13_900, 200],
    ] as const) {
      answer = { status: "success", message: text };
      await mount();
      await save();
      await message(0, -900);
      await act(async () => vi.advanceTimersByTime(still));
      expect(copies()).toHaveLength(1);
      await act(async () => vi.advanceTimersByTime(gone));
      expect(copies()).toEqual([]);
      await act(async () => root.unmount());
    }
    await mount();
  });

  it("salvar de novo, com a mesma frase, avisa de novo; fechar e abrir com a resposta velha, não", async () => {
    await mount();
    for (let i = 0; i < 2; i++) {
      await save();
      await message(0, -900);
      expect(copies()).toHaveLength(1);
      await act(async () => vi.advanceTimersByTime(7_000));
      expect(copies()).toEqual([]);
    }
    const old = { status: "success", message: "Salvo." } as const;
    const shown = () => createElement(FormMessage, { state: old });
    await act(async () => root.render(shown()));
    await message(1, 100);
    await act(async () => root.render(null));
    await act(async () => root.render(shown()));
    await message(0, -900);
    expect(copies()).toEqual([]);
  });

  it("numa folha <dialog>, aparece dentro dela: o resto da página fica por baixo", async () => {
    await mount(createElement(Form), "dialog");
    await save();
    await message(0, -900);
    expect(copies(box)).toHaveLength(1);
  });

  it("a recusa não ganha cópia: a tela já rola até ela", async () => {
    answer = { status: "error", message: "Não foi possível salvar." };
    await mount();
    await save();
    await act(async () =>
      sight(
        box.all().find((el) => el.getAttribute("role") === "alert"),
        0,
        0,
      ),
    );
    expect(copies()).toEqual([]);
  });
});

describe("o foco depois de dar certo", () => {
  it.each([false, true])(
    "volta para o botão que enviou, sem rolar (o formulário remonta: %s)",
    async (remounts) => {
      await mount(createElement(Form, { remounts }));
      const focus = vi.spyOn(Object.getPrototypeOf(doc.body), "focus");
      await save();
      expect(doc.activeElement).toBe(button());
      expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
      focus.mockRestore();
    },
  );

  it("quem já escreve em outro campo fica nele, e vê a cópia", async () => {
    await mount();
    await save(all("input")[0]);
    await message(0, -900);
    expect(doc.activeElement.name).toBe("city");
    expect(copies()).toHaveLength(1);
  });
});
