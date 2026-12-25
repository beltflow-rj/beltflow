import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import type { StudentStatus } from "@/lib/students/domain";

// Sprint 15, parte C — "Mudar status" na ficha: ao escolher "Afastado", o aviso de que o plano continua.
// O formulário é o real, sobre um DOM mínimo; só a Server Action é trocada. O que o aviso diz a cada
// papel está em finance-student-view.test.ts.

const server = vi.hoisted(() => ({ answer: {} as object }));
vi.mock("@/features/students/actions", () => ({
  changeStatusAction: async () => ({ ...server.answer }),
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { StatusForm } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/status-form");

type El = {
  localName: string;
  textContent: string;
  value: string;
  getAttribute: (name: string) => string | null;
  parentNode: El;
};
let box: { all: () => El[] };
let root: Root;

const NOTICE = "O plano continua: as mensalidades seguem saindo.";
const node = ({
  current = "active" as StudentStatus,
  notice = NOTICE as string | null,
  kind = null as AcademyReadOnlyKind,
} = {}): ReactNode =>
  createElement(
    AcademyReadOnlyProvider,
    // O TypeScript pede `children` nas props; quem vale é o terceiro argumento.
    { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
    createElement(StatusForm, {
      slug: "academia-demo",
      studentId: "a1",
      current,
      targets: (["experimental", "active", "on_leave", "inactive"] as const).filter(
        (s) => s !== current,
      ),
      activeBlocked: false,
      onLeaveNotice: notice,
    }),
  );
const render = (element: ReactNode) => act(async () => root.render(element));
async function mount(element: ReactNode) {
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await render(element);
}
const find = (name: string) => box.all().find((e) => e.localName === name)!;
const choose = (value: StudentStatus) =>
  act(async () => props(find("select")).onChange({ target: { value } }));
/** Envia com a escolha e recebe a resposta. */
const send = (answer: object, status: StudentStatus = "on_leave") => {
  server.answer = answer;
  const data = new FormData();
  data.set("status", status);
  return act(async () => startTransition(() => props(find("form")).action(data)));
};
const shown = () => box.all().some((e) => e.localName === "p" && e.textContent === NOTICE);

beforeEach(() => {
  doc.activeElement = doc.body;
});
afterEach(async () => {
  await act(async () => root.unmount());
});

describe("Mudar status para Afastado", () => {
  it("o aviso aparece ao escolher Afastado e some em outra escolha", async () => {
    await mount(node());
    expect(shown()).toBe(false);
    await choose("on_leave");
    expect(shown()).toBe(true);
    // Numa região que o leitor de tela anuncia quando muda, e que já estava na tela.
    const region = box.all().find((e) => e.getAttribute("aria-live") === "polite");
    expect(region?.textContent).toBe(NOTICE);
    await choose("inactive");
    expect(shown()).toBe(false);
    expect(box.all().includes(region!)).toBe(true);
  });

  it("escolha feita antes de o JavaScript chegar: o aviso acompanha o que o campo já mostra", async () => {
    // Em celular lento o campo já responde, e ninguém ouviu a escolha: quando o React liga, ela está lá.
    const Slow = ({ children }: { children: ReactNode }) => {
      useLayoutEffect(() => {
        find("select").value = "on_leave";
      }, []);
      return children;
    };
    await mount(createElement(Slow, null, node()));
    expect(find("select").value).toBe("on_leave");
    expect(shown()).toBe(true);
    await choose("inactive");
    expect(shown()).toBe(false);
  });

  it("recusado, o campo volta com a escolha e o aviso continua; outra escolha recusada, não", async () => {
    await mount(node());
    await choose("on_leave");
    const before = find("select");
    const refused = { status: "error", message: "Revise.", fieldErrors: { reason: ["Longo."] } };
    await send({ ...refused, values: { status: "on_leave", reason: "x" } });
    // Outro elemento: o de antes, o React devolveria a "Escolha o novo status", com o aviso ainda na tela.
    expect(find("select") === before).toBe(false);
    expect(props(find("select")).defaultValue).toBe("on_leave");
    expect(shown()).toBe(true);
    await choose("inactive");
    await send({ ...refused, values: { status: "inactive", reason: "x" } }, "inactive");
    expect(props(find("select")).defaultValue).toBe("inactive");
    expect(shown()).toBe(false);
  });

  it("gravado, o campo volta ao começo e o aviso sai: quem fala agora é a seção Mensalidades", async () => {
    await mount(node());
    await choose("on_leave");
    await send({ status: "success", message: "Status atualizado." });
    await render(node({ current: "on_leave" }));
    expect(props(find("select")).defaultValue).toBe("");
    expect(shown()).toBe(false);
  });

  it("sem plano que cobra, e na academia suspensa ou encerrada, não há aviso", async () => {
    await mount(node({ notice: null }));
    await choose("on_leave");
    expect(box.all().some((e) => /plano|mensalidade/.test(e.textContent))).toBe(false);
    for (const kind of ["suspended", "cancelled"] as const) {
      await act(async () => root.unmount());
      await mount(node({ kind }));
      await choose("on_leave");
      expect(shown(), kind).toBe(false);
    }
  });
});
