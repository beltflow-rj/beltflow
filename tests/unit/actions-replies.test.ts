import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AlertReply } from "@/lib/actions/domain";
import type { ActionState } from "@/lib/forms";

// Sprint 18 — o contato registrado tira o aviso da lista: a resposta fica à vista, presa ao pé da tela, com o outro prazo
// a um toque; e a pergunta "Mandou a mensagem?" não volta quando ele aparece de novo. No navegador: home-day.spec.ts.

vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));

const { AlertReplies, goneAlertReply } = await import("@/components/actions/alert-replies");
const { AlertActions } = await import("@/components/actions/alert-actions");

const RESTED = "Contato registrado. O aviso volta em 28/12 se nada mudar.";
const NOT_RESTED = "Contato registrado, mas não foi possível guardar o aviso para depois.";
const PENDING = "beltflow:whatsapp-pendente:a1";

type El = { localName: string; textContent: string; getAttribute: (name: string) => string | null };
let box: { all: () => El[]; textContent: string };
let root: Root;
let reply: ActionState<AlertReply>;
const stored = new Map<string, string>();

const card = createElement(AlertActions, {
  alertId: "a1",
  who: "Ana Lima",
  contactKind: true,
  whatsappHref: "https://wa.me/5521999990000",
  telHref: null,
  link: null,
  historyHref: null,
  act: async () => reply,
  snooze: async () => ({
    status: "success" as const,
    message: "O aviso volta em 01/01 se nada mudar.",
    data: { until: "2027-01-01" },
  }),
  dismiss: null,
  snoozeOptions: [
    { value: "3", label: "Em 3 dias" },
    { value: "7", label: "Em 7 dias" },
  ],
  snoozeRange: { min: "2026-12-26", max: "2027-01-24" },
});
/** A tela com o cartão ou, depois da resposta do servidor, sem ele. */
const show = (present: string[]) =>
  act(async () =>
    root.render(
      createElement(
        AlertReplies,
        { present } as unknown as Parameters<typeof AlertReplies>[0],
        present.length > 0 ? card : null,
      ),
    ),
  );
const button = (text: string) => {
  const el = box.all().find((e) => e.localName === "button" && e.textContent.includes(text));
  if (!el) throw new Error(`sem o botão ${text}: ${box.textContent}`);
  return el;
};
const click = (text: string) =>
  act(async () => (props(button(text) as never) as { onClick: () => void }).onClick());
const submit = () =>
  act(async () => {
    const form = box.all().find((e) => e.localName === "form")!;
    (props(form as never) as { action: (data: FormData) => void }).action(new FormData());
  });
const panel = () => box.all().find((e) => e.localName === "section");

beforeEach(async () => {
  stored.clear();
  stored.set(PENDING, "1");
  vi.stubGlobal("window", {
    ...globalThis.window,
    sessionStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    },
  });
  reply = { status: "success", message: RESTED, data: { until: "2026-12-28" } };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  (doc as { querySelector?: unknown }).querySelector = () => null;
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el as never;
  root = createRoot(el as never);
  await show(["a1"]);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("com o cartão na tela, a resposta fica nele; quando ele sai, no painel, com o nome", async () => {
  expect(box.textContent).toContain("Mandou a mensagem?");
  await submit();
  // Recarregada, a pergunta só estava à vista pela pendência: a resposta não some com ela.
  expect(stored.has(PENDING)).toBe(false);
  expect(box.textContent).toContain(RESTED);
  expect(panel()).toBeUndefined();
  await show([]);
  expect(panel()?.getAttribute("aria-label")).toBe("Resposta do aviso: Ana Lima");
  expect(panel()?.textContent).toContain(RESTED);
  await click("Fechar");
  expect(panel()).toBeUndefined();
});

it("a pergunta e o outro prazo começam no primeiro campo visível, e não no escondido", async () => {
  const focused = () => (doc.activeElement as { localName: string; type?: string }) ?? {};
  expect(focused().localName).toBe("button");
  await submit();
  await show([]);
  await click("Escolher outro prazo");
  expect([focused().localName, focused().type]).toEqual(["input", "radio"]);
});

it("outro prazo sai dali mesmo, e a frase passa a ser a dele", async () => {
  await submit();
  await show([]);
  await click("Escolher outro prazo");
  expect(panel()?.textContent).toContain("Lembrar quando");
  await submit();
  expect(panel()?.textContent).toContain("O aviso volta em 01/01 se nada mudar.");
  expect(panel()?.textContent).not.toContain("Lembrar quando");
});

it("não deu para guardar: a frase diz, e o painel não oferece outro prazo", async () => {
  reply = { status: "success", message: NOT_RESTED };
  await submit();
  expect(box.textContent).toContain(NOT_RESTED);
  await show([]);
  expect(panel()?.textContent).toContain(NOT_RESTED);
  expect(panel()?.textContent).not.toContain("Escolher outro prazo");
});

it("recusado: nada vai para o painel, e a pergunta continua pendente", async () => {
  reply = { status: "error", message: "Este aviso já foi fechado." };
  await submit();
  expect(box.textContent).toContain("Mandou a mensagem?");
  expect(stored.has(PENDING)).toBe(true);
  await show([]);
  expect(panel()).toBeUndefined();
});

it("goneAlertReply: só a do cartão que saiu", () => {
  const last = { id: "a1" } as Parameters<typeof goneAlertReply>[0];
  expect(goneAlertReply(last, ["a1"])).toBeNull();
  expect(goneAlertReply(last, ["b2"])).toBe(last);
  expect(goneAlertReply(null, [])).toBeNull();
});
