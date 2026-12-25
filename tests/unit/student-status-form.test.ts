import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import type { NoticeText } from "@/components/finance/student/view";
import type { StudentStatus } from "@/lib/students/domain";

// Sprint 15, parte C — "Mudar status" na ficha: ao escolher Afastado, Inativo ou Cancelado, o aviso de que o
// plano continua. O formulário é o real, sobre um DOM mínimo; só a Server Action é trocada. O que o aviso diz
// a cada papel está em finance-student-view.test.ts.

const server = vi.hoisted(() => ({ answer: {} as object }));
vi.mock("@/features/students/actions", () => ({
  changeStatusAction: async () => ({ ...server.answer }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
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

const NOTICE = "O plano não se encerra sozinho. Se ele não vai pagar, encerre o plano.";
const LEFT = "O plano não se encerra sozinho. Se ele não vai mais pagar, encerre o plano.";
const node = ({
  current = "active" as StudentStatus,
  notices = { on_leave: [NOTICE], inactive: [LEFT], cancelled: [LEFT] } as Partial<
    Record<StudentStatus, NoticeText | null>
  >,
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
      targets: (["experimental", "active", "on_leave", "inactive", "cancelled"] as const).filter(
        (s) => s !== current,
      ),
      activeBlocked: false,
      planNotices: notices,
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
const shown = (text = NOTICE) =>
  box.all().some((e) => e.localName === "p" && e.textContent === text);

beforeEach(() => {
  doc.activeElement = doc.body;
});
afterEach(async () => {
  await act(async () => root.unmount());
});

describe("Mudar status para quem parou de treinar", () => {
  it("cada situação com o aviso dela, e nenhum para quem volta a treinar", async () => {
    await mount(node({ current: "experimental" }));
    expect(shown()).toBe(false);
    await choose("on_leave");
    expect(shown()).toBe(true);
    // O nome de plano sem espaço quebra a linha a 320 px.
    const text = box.all().find((e) => e.localName === "span" && e.textContent === NOTICE);
    expect(text?.getAttribute("class")).toBe("min-w-0 wrap-anywhere");
    // Numa região que o leitor de tela anuncia quando muda, e que já estava na tela.
    const region = box.all().find((e) => e.getAttribute("aria-live") === "polite");
    expect(region?.textContent).toBe(NOTICE);
    // Inativo e Cancelado também não param a cobrança.
    for (const status of ["inactive", "cancelled"] as const) {
      await choose(status);
      expect(region?.textContent, status).toBe(LEFT);
    }
    await choose("active");
    expect(region?.textContent).toBe("");
    expect(box.all().includes(region!)).toBe(true);
  });

  it("a mensalidade a cancelar antes leva o link para o mês dela", async () => {
    const steps: NoticeText = [
      "Cancele a mensalidade de ",
      { month: "2027-01-01" },
      " e depois encerre o plano.",
    ];
    await mount(node({ notices: { inactive: steps } }));
    await choose("inactive");
    expect(shown("Cancele a mensalidade de janeiro de 2027 e depois encerre o plano.")).toBe(true);
    const link = find("a");
    expect(link.textContent).toBe("janeiro de 2027");
    expect(link.getAttribute("href")).toBe("/app/academia-demo/finance?month=2027-01");
  });

  it("escolha feita antes de o JavaScript chegar: o aviso acompanha o que o campo já mostra", async () => {
    // Em celular lento o campo já responde, e ninguém ouviu a escolha: quando o React liga, ela está lá.
    const Slow = ({ children }: { children: ReactNode }) => {
      useLayoutEffect(() => {
        find("select").value = "on_leave";
      }, []);
      return children;
    };
    await mount(createElement(Slow, null, node({ current: "experimental" })));
    expect(find("select").value).toBe("on_leave");
    expect(shown()).toBe(true);
    await choose("active");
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
    await choose("experimental");
    await send({ ...refused, values: { status: "experimental", reason: "x" } }, "experimental");
    expect(props(find("select")).defaultValue).toBe("experimental");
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
    await mount(node({ notices: { on_leave: null } }));
    for (const status of ["on_leave", "inactive"] as const) {
      await choose(status);
      expect(box.all().some((e) => /plano|mensalidade/.test(e.textContent))).toBe(false);
    }
    for (const kind of ["suspended", "cancelled"] as const) {
      await act(async () => root.unmount());
      await mount(node({ kind }));
      await choose("on_leave");
      expect(shown(), kind).toBe(false);
      await choose("inactive");
      expect(shown(LEFT), kind).toBe(false);
    }
  });
});
