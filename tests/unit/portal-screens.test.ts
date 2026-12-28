import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PortalInvoice } from "@/lib/data/portal";

// Ensaio antes do piloto: a saudação de uma conta sem nome, a saída da página não encontrada e o que
// falta pagar numa mensalidade parcial.

const mocks = vi.hoisted(() => ({
  fullName: "",
  relation: "guardian" as "self" | "guardian",
  /** O que falta de todos os filhos; null: um filho só. */
  family: null as { openCents: number; overdueCents: number } | null,
  invoices: [] as object[],
}));

vi.mock("@/features/notices/actions", () => ({}));
vi.mock("@/lib/data/notices", () => ({ noticeInviteText: async () => null }));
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
  getPortalOverview: async () => ({ academyPhone: "2126223040" }),
  listPortalInvoices: async () => mocks.invoices,
  listPortalAnnouncements: async () => [],
  getFamilyOpen: async () => mocks.family,
  recentPortalMessages: async () => [],
}));
vi.mock("@/components/portal/home", async () => {
  const { portalGreeting } = await import("@/components/portal/view");
  return {
    PortalHome: ({ accountName }: { accountName: string }) => portalGreeting(accountName),
  };
});

const { default: PortalHomePage } = await import("@/app/portal/[academySlug]/page");
const { default: PortalAcademyNotFound } = await import("@/app/portal/[academySlug]/not-found");
const { FamilyOpenLine } = await import("@/components/portal/family-open");
const { default: PortalInvoicesPage } =
  await import("@/app/portal/[academySlug]/mensalidades/page");
const { NextInvoiceCard } = await vi.importActual<typeof import("@/components/portal/home")>(
  "@/components/portal/home",
);
const { PortalInvoices } = await import("@/components/portal/invoice-list");

beforeEach(() => {
  Object.assign(mocks, { fullName: "", family: null, invoices: [] });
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

describe("o total em aberto de quem tem mais de um filho", () => {
  const line = (value: { openCents: number; overdueCents: number } | null) =>
    renderToStaticMarkup(createElement(FamilyOpenLine, { family: { ok: true, value } })).replace(
      /<[^>]+>/g,
      "",
    );
  it.each([
    ["nada vencido", 36000, 0, "Em aberto dos seus filhos: R$ 360,00. Nada venceu ainda."],
    ["parte", 36000, 12000, "Em aberto dos seus filhos: R$ 360,00. Já venceu: R$ 120,00."],
    ["tudo", 36000, 36000, "Em aberto dos seus filhos: R$ 360,00. Tudo isso já venceu."],
    ["zero", 0, 0, "Nenhuma mensalidade em aberto dos seus filhos."],
  ])("%s", (_, openCents, overdueCents, text) => {
    expect(line({ openCents, overdueCents }).replaceAll("\u00a0", " ")).toBe(text);
  });
  // Clarice em dia e Lara em aberto: o total aparecia sem o telefone, que só estava na ficha da Lara.
  it.each([
    ["este em dia, o irmão deve", "paid", 12000, 1],
    ["este deve: o telefone já está na mensalidade", "open", 24000, 1],
    ["ninguém deve", "paid", 0, 0],
  ] as const)("%s: o telefone aparece no máximo uma vez", async (_, status, openCents, times) => {
    mocks.family = { openCents, overdueCents: 0 };
    const own = {
      ...{ id: "i", competence: "2027-01-01", dueOn: "2027-01-10", amountCents: 12000 },
      ...{ paidCents: 0, overdue: false, status },
    };
    mocks.invoices = [{ ...own, payments: [] }];
    const page = renderToStaticMarkup(
      await PortalInvoicesPage({
        params: Promise.resolve({ academySlug: "demo" }),
        searchParams: Promise.resolve({}),
      }),
    );
    const home = renderToStaticMarkup(
      createElement(NextInvoiceCard, {
        invoice: status === "open" ? own : null,
        family: { ok: true, value: mocks.family },
        ...{ href: "/m", phone: "2126223040" },
      }),
    );
    for (const html of [page, home]) expect(html.match(/href="tel:/g) ?? []).toHaveLength(times);
  });
  it("um filho só: sem a linha; soma que falhou: diz, e não some", () => {
    expect(line(null)).toBe("");
    expect(
      renderToStaticMarkup(createElement(FamilyOpenLine, { family: { ok: false } })),
    ).toContain("Não foi possível somar agora");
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
      expect(render({ overdue })).toContain("Já pago R$\u00a050,00; falta R$\u00a0100,00.");
  });

  it("paga ou em aberto: sem essa frase", () => {
    expect(render({ status: "paid", paidCents: 15000 })).not.toContain("falta");
    expect(render({ status: "open", paidCents: 0, payments: [] })).not.toContain("Já pago");
  });
});

// Sprint 19b — o telefone das Configurações, para a família saber com quem falar.
describe("o telefone da academia", () => {
  const open: PortalInvoice = {
    ...{ id: "22222222-0000-4000-8000-000000000001", competence: "2026-12-01" },
    ...{ dueOn: "2026-12-10", amountCents: 15000, paidCents: 0, status: "open", overdue: false },
    payments: [],
  };
  const links = (phone: string | null, over: Partial<PortalInvoice> = {}) =>
    [
      ...renderToStaticMarkup(PortalInvoices({ invoices: [{ ...open, ...over }], phone })).matchAll(
        /href="([^"]*)"/g,
      ),
    ].map((m) => m[1]);

  it("celular daqui: ligar e WhatsApp, sem texto pronto; fixo e número de fora: sem WhatsApp", () => {
    expect(links("21988887777")).toEqual(["tel:+5521988887777", "https://wa.me/5521988887777"]);
    expect(links("5521988887777")).toEqual(["tel:+5521988887777", "https://wa.me/5521988887777"]);
    expect(links("2133334444")).toEqual(["tel:+552133334444"]);
    expect(links("351912345678")).toEqual([]);
  });

  it("sem telefone, ou sem nada a pagar, não aparece", () => {
    expect(links(null)).toEqual([]);
    expect(links("21988887777", { status: "paid", paidCents: 15000 })).toEqual([]);
  });
});
