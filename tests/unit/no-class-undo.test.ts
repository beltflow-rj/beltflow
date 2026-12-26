import { doc, props } from "./support/mini-dom";

import { act, createElement, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { NoClassPeriod } from "@/lib/days/domain";

// Desfazer um registro para voltar só alguns dias: a tela diz como, e as datas antigas voltam ao formulário.

vi.mock("next/link", () => ({ default: () => null }));
// O FormData do Node não lê o formulário do DOM em memória.
vi.stubGlobal(
  "FormData",
  class extends FormData {
    constructor() {
      super();
    }
  },
);
const { NoClassDesk, NoClassRows } = await import("@/components/days/no-class-desk");
const { NoClassForm } = await import("@/components/days/no-class-form");
const { UndoNoClass } = await import("@/components/days/undo-no-class");

const KIDS = "44444444-0000-4000-8000-000000000001";
const GONE = "44444444-0000-4000-8000-000000000009";
const period = (over: Partial<NoClassPeriod> = {}): NoClassPeriod => ({
  id: "p1",
  startsOn: "2027-01-02",
  endsOn: "2027-01-10",
  classIds: [KIDS, GONE],
  reason: "Recesso",
  ...over,
});
const ONE = period({ id: "p2", startsOn: "2027-01-20", endsOn: "2027-01-20" });
const TODAY = "2027-01-01";
const answer = { status: "success" as const, message: "Desfeito." };

type El = { localName: string; textContent: string };
let box: { all: () => El[]; textContent: string };
let root: Root;
const desk = (
  periods: NoClassPeriod[],
  reply: typeof answer | { status: "error"; message: string },
) =>
  createElement(
    NoClassDesk,
    null,
    createElement(NoClassForm, {
      action: async () => ({ status: "success" as const, message: "Registrado." }),
      classes: [
        { id: KIDS, name: "Kids" },
        { id: "a", name: "Adultos" },
      ],
      ...{ bounds: { min: "2026-11-02", max: "2028-01-01" }, today: TODAY },
      ...{ grid: [], held: [], periods },
    }),
    createElement(
      NoClassRows,
      { present: periods.map((p) => p.id) } as never,
      ...periods.map((p) =>
        createElement(UndoNoClass, { key: p.id, period: p, action: async () => reply }),
      ),
    ),
  );
async function mount(periods: NoClassPeriod[], reply: Parameters<typeof desk>[1] = answer) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await act(async () => root.render(desk(periods, reply)));
}
const byId = (id: string) => box.all().find((e) => props(e)?.id === id)!;
/** O que o formulário mostra ao montar. */
const form = () => {
  const inputs = box.all().filter((e) => e.localName === "input");
  const value = (name: string) =>
    props(inputs.find((e) => props(e).name === name)!).defaultValue as string;
  const checked = (name: string) =>
    inputs
      .filter((e) => props(e).name === name && props(e).defaultChecked)
      .map((e) => props(e).value);
  return [
    value("startsOn"),
    value("endsOn"),
    checked("audience"),
    checked("classIds"),
    value("reason"),
  ];
};
const BLANK = [TODAY, "", ["all"], [], ""];
/** Os dois toques em Desfazer do registro número `n`, até a resposta. */
async function undo(n: number) {
  const triggers = () =>
    box.all().filter((e) => String(props(e)?.["aria-label"] ?? "").startsWith("Desfazer: "));
  await act(async () => void props(triggers()[n]!).onClick({}));
  const said = box.textContent;
  const confirm = box
    .all()
    .find((e) => e.localName === "form" && e.textContent.includes("Desfazer"))!;
  await act(async () => startTransition(() => props(confirm).action(new FormData())));
  return said;
}

afterEach(async () => {
  await act(async () => root.unmount());
});

it("vários dias: diz como voltar só alguns, e as datas, as turmas e o motivo voltam ao formulário", async () => {
  await mount([period(), ONE]);
  expect(form()).toEqual(BLANK);
  expect(await undo(0)).toContain(
    "Para voltar só alguns, desfaça e registre de novo os que continuam sem aula",
  );
  await act(async () => root.render(desk([ONE], answer)));
  expect(form()).toEqual(["2027-01-02", "2027-01-10", ["classes"], [KIDS], "Recesso"]);
  expect(box.textContent).toContain("Eram só alguns dias?");
  const change = box
    .all()
    .find((e) => e.localName === "button" && e.textContent === "Mudar as datas")!;
  const start = byId("no-class-start");
  Object.assign(document, { getElementById: (id: string) => byId(id) });
  await act(async () => void props(change).onClick({}));
  expect(doc.activeElement).toBe(start);
});

it("a academia toda volta como a academia toda", async () => {
  await mount([period({ classIds: null, reason: null })]);
  await undo(0);
  expect(form()).toEqual(["2027-01-02", "2027-01-10", ["all"], [], ""]);
});

it("um dia só, ou o que não foi desfeito: o formulário fica como estava", async () => {
  await mount([ONE]);
  expect(await undo(0)).not.toContain("só alguns");
  await act(async () => root.render(desk([], answer)));
  expect(box.textContent).toContain("Desfeito.");
  expect(box.textContent).not.toContain("Eram só alguns dias?");
  expect(form()).toEqual(BLANK);
  await act(async () => root.unmount());
  await mount([period()], { status: "error", message: "Não foi possível." });
  await undo(0);
  expect(form()).toEqual(BLANK);
});
