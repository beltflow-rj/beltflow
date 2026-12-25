import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SignOutForm } from "@/components/app/sign-out-form";

// "Sair" com o aparelho sem rede: o pedido não sai, e o aviso manda tocar no botão que está na tela. Que ele cabe no
// cartão do convite, em 320 px, quem confere é tests/e2e/portal-invites.spec.ts.

type El = {
  localName: string;
  textContent: string;
  getAttribute: (name: string) => string | null;
  all: () => El[];
};
let box: El;
let root: Root;
beforeEach(() => {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el as unknown as El;
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

/** Toca em sair, e devolve se o pedido parou e o aviso. */
async function signOut(onLine: boolean, label?: string) {
  vi.stubGlobal("navigator", { onLine });
  await act(async () =>
    root.render(createElement(SignOutForm, { action: "/auth/sign-out", label })),
  );
  const form = box.all().find((e) => e.localName === "form");
  const preventDefault = vi.fn();
  await act(async () => props(form).onSubmit({ preventDefault }));
  const alert = box.all().find((e) => e.getAttribute("role") === "alert");
  return { stopped: preventDefault.mock.calls.length > 0, alert: alert?.textContent };
}

it.each([
  [undefined, "Sair"],
  ["Sair e entrar com outra conta", "“Sair e entrar com outra conta”"],
])("sem rede, para o pedido e chama o botão pelo nome que está nele: %s", async (label, name) => {
  expect(await signOut(false, label)).toEqual({
    stopped: true,
    alert: `Sem conexão: não foi possível sair. Conecte-se e toque em ${name} de novo.`,
  });
  expect(box.all().find((e) => e.localName === "button")!.textContent).toBe(label ?? "Sair");
});

it("com rede, sai sem aviso", async () => {
  expect(await signOut(true)).toEqual({ stopped: false, alert: undefined });
});
