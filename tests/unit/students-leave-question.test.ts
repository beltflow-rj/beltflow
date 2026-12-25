import { doc } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Sair de um formulário com algo digitado pergunta antes. No cadastro do aluno, com a tela de verdade:
// tests/e2e/new-student.spec.ts.

vi.mock("@/components/classes/leave-guard", () => ({
  leavingTo: () => new URL("https://localhost/app/academia-demo/students"),
}));
const { useLeaveQuestion } = await import("@/components/students/use-leave-question");

const listening = new Map<string, (event: object) => void>();
const done = { current: false };
let root: Root;
const show = (active: boolean) =>
  act(async () =>
    root.render(
      createElement(function Form() {
        useLeaveQuestion(active, "Sair?", done);
        return null;
      }),
    ),
  );
const fire = (type: string) => {
  const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
  listening.get(type)!(event);
  return event.preventDefault.mock.calls.length > 0;
};

beforeEach(() => {
  done.current = false;
  Object.assign(window, {
    addEventListener: (type: string, listener: (event: object) => void) =>
      listening.set(type, listener),
    removeEventListener: (type: string) => listening.delete(type),
    confirm: vi.fn(() => false),
  });
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => act(async () => root.unmount()));

it("intocado não pergunta; com algo digitado, pergunta no link e na aba", async () => {
  await show(false);
  expect(listening.size).toBe(0);
  await show(true);
  expect(fire("click")).toBe(true);
  expect(window.confirm).toHaveBeenCalledExactlyOnceWith("Sair?");
  expect(fire("beforeunload")).toBe(true);
  vi.mocked(window.confirm).mockReturnValue(true);
  expect(fire("click")).toBe(false);
});

it("depois de enviado com sucesso, a tela já está saindo: não pergunta mais", async () => {
  await show(true);
  done.current = true;
  expect(fire("click")).toBe(false);
  expect(fire("beforeunload")).toBe(false);
  expect(window.confirm).not.toHaveBeenCalled();
});
