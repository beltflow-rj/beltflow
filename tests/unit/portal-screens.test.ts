import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PortalInvoice } from "@/lib/data/portal";

// Ensaio antes do piloto: a saudação de uma conta sem nome, a saída da página não encontrada e o que
// falta pagar numa mensalidade parcial.

const mocks = vi.hoisted(() => ({
  fullName: "",
  relation: "guardian" as "self" | "guardian",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ academySlug: "demo" }) }));
vi.mock("@/lib/auth/portal", () => ({
  requirePortal: async () => {
    const student = {
      studentId: "11111111-0000-4000-8000-000000000001",
      studentName: "Nina (fictícia)",
      relation: mocks.relation,
    };
    return {
      user: { id: "u", email: "conta@beltflow.test", fullName: mocks.fullName },
      academy: { slug: "demo", name: "Academia Demo" },
      student,
      students: [student],
    };
  },
}));
vi.mock("@/lib/data/portal", () => ({
  getPortalOverview: async () => ({}),
  listPortalAnnouncements: async () => [],
}));
vi.mock("@/components/portal/home", async () => {
  const { portalGreeting } = await import("@/components/portal/view");
  return {
    PortalHome: ({ accountName }: { accountName: string }) => portalGreeting(accountName),
  };
});

const { default: PortalHomePage } = await import("@/app/portal/[academySlug]/page");
const { default: PortalAcademyNotFound } = await import("@/app/portal/[academySlug]/not-found");
const { PortalInvoices } = await import("@/components/portal/invoice-list");

beforeEach(() => {
  mocks.fullName = "";
  mocks.relation = "guardian";
});

describe("saudação do Início", () => {
  it.each([
    ["responsável sem nome na conta: nunca o nome do filho", "guardian", "", "Oss!"],
    ["responsável com nome", "guardian", "Marta Souza (fictícia)", "Oss, Marta!"],
    ["aluno sem nome na conta: o nome do cadastro dele", "self", "", "Oss, Nina!"],
  ] as const)("%s", async (_, relation, fullName, greeting) => {
    mocks.relation = relation;
    mocks.fullName = fullName;
    const page = await PortalHomePage({
      params: Promise.resolve({ academySlug: "demo" }),
      searchParams: Promise.resolve({}),
    });
    expect(renderToStaticMarkup(page)).toBe(greeting);
  });
});

describe("página não encontrada dentro do portal", () => {
  it("volta à entrada do portal, que explica quando o acesso caiu", () => {
    const html = renderToStaticMarkup(createElement(PortalAcademyNotFound));
    expect(html).toMatch(/<a href="\/portal"[^>]*>.*Voltar ao portal<\/a>/);
    expect(html).not.toContain('href="/portal/demo"');
  });
});

describe("mensalidades", () => {
  const invoice: PortalInvoice = {
    id: "22222222-0000-4000-8000-000000000001",
    competence: "2026-12-01",
    dueOn: "2026-12-10",
    amountCents: 15000,
    paidCents: 5000,
    status: "partial",
    overdue: false,
    payments: [{ paidOn: "2026-12-05", amountCents: 5000, method: "pix" }],
  };
  const render = (next: Partial<PortalInvoice>) =>
    renderToStaticMarkup(PortalInvoices({ invoices: [{ ...invoice, ...next }] }));

  it("parcial, vencida ou não: diz quanto já foi pago e quanto falta", () => {
    for (const overdue of [false, true])
      expect(render({ overdue })).toContain("Já pago R$ 50,00; falta R$ 100,00.");
  });

  it("paga ou em aberto: sem essa frase", () => {
    expect(render({ status: "paid", paidCents: 15000 })).not.toContain("falta");
    expect(render({ status: "open", paidCents: 0, payments: [] })).not.toContain("Já pago");
  });
});
