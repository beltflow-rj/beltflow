import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { linkToRedo } from "@/components/finance/student/view";

// Ensaio da primeira semana (achado 3): com o plano ainda por começar, "Trocar de plano" sugeria hoje, data que o banco
// recusa, e o erro mandava para uma data mais à frente, que deixava o primeiro mês no plano errado. Agora são dois passos:
// anular a ligação e ligar ao plano novo, com o mesmo início.

const sent = vi.hoisted(() => ({ reasons: [] as string[] }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("@/features/finance/actions", () => ({
  subscribeStudentAction: async () => ({ status: "success", message: "Plano do aluno salvo." }),
  endSubscriptionAction: async () => ({ status: "idle" }),
  voidSubscriptionAction: async (...args: unknown[]) => {
    sent.reasons.push(String((args.at(-1) as FormData).get("reason")));
    return { status: "success", message: "Ligação anulada." };
  },
}));

const { SubscriptionControls } = await import("@/components/finance/student/subscription-controls");

type El = {
  localName: string;
  textContent: string;
  value: string;
  getAttribute: (name: string) => string | null;
  querySelector: (selector: string) => El | null;
};
let box: { all: () => El[] };
let root: Root;

const PLANS = [
  { id: "p1", name: "Mensal", amountCents: 18000 },
  { id: "p2", name: "Família", amountCents: 12000 },
];
const LINK = {
  ...{ id: "l1", planId: "p1", planName: "Mensal", startsOn: "2027-01-01", endsOn: null },
  ...{ dueDay: 15, discountKind: "none" as const, discountValue: null },
  ...{ billedCompetences: [] as string[], createdAt: "2026-12-20T12:00:00Z" },
};
const redo = linkToRedo(
  {
    ...{ today: "2026-12-21", defaultDueDay: 10, current: null },
    history: [{ ...LINK, voidedAt: "2026-12-21T12:00:00Z", voidReason: "Troca" }],
  },
  PLANS,
  "America/Sao_Paulo",
);
const controls = (over: object | null = {}) =>
  createElement(SubscriptionControls, {
    slug: "academia-demo",
    studentId: "a1",
    current: over && {
      ...LINK,
      charges: true,
      voidNotice: { effect: "Sai da conta.", next: "Ligue de novo." },
      ...over,
    },
    lastEnded: null,
    redo: over ? null : redo,
    plans: PLANS,
    today: "2026-12-21",
    defaultDueDay: 10,
    canSubscribe: true,
    plansHref: "/planos",
  });
const show = (node: ReactNode) => act(async () => root.render(node));
const reads = (text: string) => box.all().some((e) => e.textContent.includes(text));
const button = (label: string) =>
  box.all().find((e) => e.localName === "button" && e.textContent.startsWith(label));
const click = (label: string) => act(async () => void props(button(label)).onClick({}));
const field = (name: string) => {
  const el = box.all().find((e) => props(e)?.name === name);
  if (!el) throw new Error(`sem o campo ${name}`);
  return el;
};
async function send(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  const form = box.all().find((e) => e.localName === "form");
  await act(async () => startTransition(() => props(form).action(data)));
}

beforeEach(() => {
  sent.reasons = [];
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
});
afterEach(() => act(async () => root.unmount()));

it("plano que ainda não começou: anular e, em seguida, escolher o novo com o mesmo início", async () => {
  await show(controls());
  await click("Trocar de plano");
  expect(reads("Passo 1 de 2: anule a ligação com o plano Mensal. Ele ainda não começou")).toBe(
    true,
  );
  expect(reads("vale desde o mesmo dia, 01/01/2027.")).toBe(true);
  expect(props(field("reason")).defaultValue).toBe("Troca de plano antes do primeiro mês.");
  // Nenhuma data de hoje no caminho.
  expect(box.all().some((e) => props(e)?.name === "startsOn")).toBe(false);

  await send({ reason: "Vai para o Família" });
  expect(sent.reasons).toEqual(["Vai para o Família"]);
  await show(controls(null));
  expect(reads("Passo 2 de 2: escolha o plano novo.")).toBe(true);
  // O plano anulado não vem escolhido: salvar sem escolher deixaria tudo como estava.
  expect(props(field("planId")).value).toBe("");
  expect(props(field("startsOn")).value).toBe("2027-01-01");
  expect(props(field("dueDay")).value ?? props(field("dueDay")).defaultValue).toBe("15");

  await send({ planId: "p2", startsOn: "2027-01-01" });
  expect(reads("Plano do aluno salvo.")).toBe(true);
  expect(reads("Passo 2 de 2")).toBe(false);
});

it("desistir no segundo passo: o botão continua, com o que a ligação anulada tinha", async () => {
  await show(controls());
  await click("Trocar de plano");
  await send({ reason: "Troca" });
  await show(controls(null));
  await click("Cancelar");
  expect(reads("Passo 2 de 2")).toBe(false);
  await click("Ligar a um plano");
  expect(props(field("planId")).value).toBe("p1");
  expect(props(field("startsOn")).value).toBe("2027-01-01");
});

it("com o primeiro mês já gerado: sugere o seguinte e diz qual mês fica no plano atual", async () => {
  await show(controls({ billedCompetences: ["2027-01-01"] }));
  await click("Trocar de plano");
  expect(props(field("startsOn")).value).toBe("2027-02-01");
  expect(
    reads(
      "porque janeiro de 2027 já tem mensalidade e fica no plano atual. Para o plano novo valer nesse mês, cancele antes essa mensalidade e troque de novo.",
    ),
  ).toBe(true);
});

it("plano que já começou: um passo só, com a data de hoje", async () => {
  await show(controls({ startsOn: "2026-10-01" }));
  await click("Trocar de plano");
  expect(props(field("startsOn")).value).toBe("2026-12-21");
  expect(reads("Passo 1 de 2")).toBe(false);
});
