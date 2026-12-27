import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

// Sprint 19c: "Receber" e "Recebi hoje" só existem para o professor com a marca, e a segunda só traz o que é dele.

const mocks = vi.hoisted(() => ({
  role: "instructor",
  permissions: [] as string[],
  received: null as object | null,
  asked: [] as string[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));
vi.mock("@/components/app/link-pending", () => ({ LinkPending: () => null }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", name: "Onda", slug: "onda" },
    membership: { id: "m", role: mocks.role, permissions: mocks.permissions },
    user: { id: "u", email: "p@beltflow.test", fullName: "Paulo" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/receive", () => ({
  getReceived: async (_academy: string, day: string) => {
    mocks.asked.push(day);
    return mocks.received;
  },
}));
vi.mock("@/features/finance/receive", () => ({ myPaymentReceiptAction: async () => ({}) }));
vi.mock("@/features/finance/receipt", () => ({ paymentReceiptAction: async () => ({}) }));
vi.mock("@/components/finance/receive/receive-panel", () => ({
  ReceivePanel: () => createElement("div", { id: "panel" }),
}));

const { default: ReceivePage } = await import("@/app/app/[academySlug]/receive/page");
const { default: ReceivedPage } = await import("@/app/app/[academySlug]/receive/received/page");
const params = Promise.resolve({ academySlug: "onda" });
const receive = async () =>
  renderToStaticMarkup(await ReceivePage({ params, searchParams: Promise.resolve({}) }));
const received = async (query = {}) =>
  renderToStaticMarkup(await ReceivedPage({ params, searchParams: Promise.resolve(query) }));

const payment = (over: object) => ({
  id: "p1",
  studentName: "Ana Souza",
  competence: "2026-12-01",
  amountCents: 5000,
  method: "cash",
  recordedAt: new Date().toISOString(),
  reversed: false,
  ...over,
});

beforeEach(() => {
  mocks.role = "instructor";
  mocks.permissions = ["payments.record"];
  mocks.received = { payments: [], reversed: [], receivedCents: 0, reversedCents: 0 };
  mocks.asked = [];
});

it.each([
  ["instructor", []],
  ["instructor", ["graduation.approve"]],
  ["owner", []],
  ["admin", []],
  ["financial", []],
])("%s %j: as duas páginas não existem, e nada é lido", async (role, permissions) => {
  mocks.role = role;
  mocks.permissions = permissions;
  await expect(receive()).rejects.toThrow("NEXT_NOT_FOUND");
  await expect(received()).rejects.toThrow("NEXT_NOT_FOUND");
  expect(mocks.asked).toEqual([]);
});

it("Receber não traz valor nenhum com a página", async () => {
  const html = await receive();
  expect(html).toContain('id="panel"');
  expect(html).not.toContain("R$");
});

it("a marca desligada entre a conferência e a leitura: não existe", async () => {
  mocks.received = null;
  await expect(received()).rejects.toThrow("NEXT_NOT_FOUND");
});

it("Recebi hoje: total, formas e o estornado à parte, sem recibo", async () => {
  mocks.received = {
    payments: [payment({}), payment({ id: "p2", method: "pix", amountCents: 7000 })],
    reversed: [payment({ id: "p3", studentName: "Bia", amountCents: 900, reversed: true })],
    receivedCents: 12000,
    reversedCents: 900,
  };
  const html = await received();
  expect(html).toMatch(/data-received-total[^>]*>R\$ 120,00</);
  expect(html).toContain("1 estornado à parte, fora da soma.");
  expect(html).toContain("R$\u00a09,00 que o dono ou o financeiro estornou.");
  expect(html.match(/>Recibo</g)).toHaveLength(2);
  expect(html).toContain("Peça ao dono ou ao financeiro para estornar.");
});

it("dia fora dos 7: vira hoje", async () => {
  await received({ day: "2020-01-01" });
  await received();
  expect(mocks.asked[0]).toBe(mocks.asked[1]);
});
