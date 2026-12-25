import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { CopyButton } from "@/components/copy-button";

// O botão do convite do portal e do "Copiar para o WhatsApp" do Mural (Sprint 14).

type El = { localName: string; textContent: string; getAttribute: (name: string) => string };

afterEach(() => vi.unstubAllGlobals());

it("copia; quando o navegador recusa, a frase aparece na tela, e não só para o leitor de tela", async () => {
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  const root = createRoot(box);
  await act(async () =>
    root.render(
      createElement(CopyButton, {
        value: "texto",
        label: "Copiar",
        done: "Recado copiado.",
        icon: null,
      }),
    ),
  );
  const button = () => box.all().find((e: El) => e.localName === "button");
  const said = (): El => box.all().find((e: El) => e.getAttribute("aria-live") === "polite");
  const tap = () => act(async () => props(button()).onClick());
  const writeText = vi.fn().mockRejectedValue(new Error("sem permissão"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });

  await tap();
  expect(button().textContent).toBe("Copiar");
  expect(said().textContent).toContain("Selecione o texto e copie à mão.");
  expect(said().getAttribute("class")).not.toContain("sr-only");

  writeText.mockResolvedValue(undefined);
  button().offsetWidth = 214;
  expect(props(button()).style).toBeUndefined();
  await tap();
  // Se o botão encolhesse, o vizinho ficaria debaixo do dedo.
  expect(props(button()).style).toEqual({ minWidth: 214 });
  expect(writeText).toHaveBeenLastCalledWith("texto");
  expect(button().textContent).toBe("Copiado");
  expect(said().textContent).toBe("Recado copiado.");
  expect(said().getAttribute("class")).toBe("sr-only");
  await act(async () => root.unmount());
});
