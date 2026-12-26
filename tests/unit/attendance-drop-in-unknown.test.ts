import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A criança que ninguém conhece: a busca de avulso não achava, e não dizia o que fazer.

const found = vi.hoisted(() => ({ students: [] as object[] }));
vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
vi.mock("@/components/classes/roll-send", () => ({
  searchDropIns: async () => ({ ok: true, students: found.students }),
}));

const { RollDropInSearch } = await import("@/components/classes/roll-drop-in-search");

const NEW = "/app/a/students/new?situation=trial";
let root: Root;
let box: ReturnType<typeof doc.createElement>;

async function search(registerHref: string | null) {
  await act(async () =>
    root.render(
      createElement(RollDropInSearch, {
        ...{ slug: "a", sessionId: "s1", exclude: new Set<string>(), disabled: false },
        registerHref,
        onAdd: () => {},
      }),
    ),
  );
  const at = (tag: string) =>
    box.all().find((el: ReturnType<typeof doc.createElement>) => el.localName === tag)!;
  await act(async () => props(at("button")).onClick());
  await act(async () => props(at("input")).onChange({ target: { value: "Kaique" } }));
  await act(async () => vi.advanceTimersByTimeAsync(400));
  return box.all().find((el: ReturnType<typeof doc.createElement>) => el.localName === "a");
}

beforeEach(() => {
  vi.useFakeTimers();
  found.students = [];
  box = doc.createElement("div");
  doc.body.appendChild(box);
  root = createRoot(box as never);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

it("sem resultado, quem pode cadastrar vai para o Novo aluno como experimental", async () => {
  const link = await search(NEW);
  expect(link!.textContent).toBe("Cadastrar como experimental");
  expect(props(link!).href).toBe(NEW);
  expect(box.textContent).toContain("Primeira vez? Cadastrar como experimental");
});

it("quem não cadastra, ou com alguém achado, não recebe o caminho", async () => {
  expect(await search(null)).toBeUndefined();
});

it("com alguém achado, também não: não é aluno novo", async () => {
  found.students = [{ id: "s", fullName: "Kaique", registrationNumber: 1, minor: true }];
  expect(await search(NEW)).toBeUndefined();
  expect(box.textContent).toContain("1 aluno encontrado.");
});
