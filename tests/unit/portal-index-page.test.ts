import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PortalAccount } from "@/lib/auth/portal";

// A entrada do portal (src/app/portal/page.tsx): o que lê quem já vê alguém e espera outro, quem só espera e quem aceitou
// sem ter nada a esperar. O banco diz só a academia de quem espera, sem nada do aluno.

const mocks = vi.hoisted(() => ({
  account: { contexts: [], pendingAcademies: [] } as PortalAccount,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams("bem-vindo=1"),
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u", email: "vera@exemplo.test", fullName: "Vera Prado" }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/auth/portal", async () => ({
  getPortalAccount: async () => mocks.account,
  groupByAcademy: (await vi.importActual<typeof import("@/lib/auth/portal")>("@/lib/auth/portal"))
    .groupByAcademy,
}));

const { default: PortalIndexPage } = await import("@/app/portal/page");

const A = { slug: "academia-a", name: "Academia A" };
const B = { slug: "academia-b", name: "Academia B" };
const sees = (
  academy: typeof A,
  studentName: string,
  relation: "self" | "guardian" = "guardian",
) => ({
  academySlug: academy.slug,
  academyName: academy.name,
  studentId: `id-${studentName}`,
  studentName,
  relation,
});
async function page(): Promise<string> {
  const html = renderToStaticMarkup(
    await PortalIndexPage({
      params: Promise.resolve({}),
      searchParams: Promise.resolve({ "bem-vindo": "1" }),
    }),
  );
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const times = (text: string, part: string) => text.split(part).length - 1;

const MORE =
  "Há mais um aluno ligado ao seu cadastro, esperando a academia conferir. Se você não espera ver mais ninguém, avise a academia.";
const WAITING = "A academia ainda precisa confirmar o seu vínculo";

beforeEach(() => {
  mocks.account = { contexts: [], pendingAcademies: [] };
});

describe("quem já vê alguém e ainda espera outro aluno", () => {
  it.each([
    ["a filha", sees(A, "Bia Prado")],
    ["a si mesmo, porque treina", sees(A, "Vera Prado", "self")],
  ])(
    "vê %s: a frase fala de mais um aluno, no cartão da academia, e não nega o que já abriu",
    async (_who, context) => {
      mocks.account = { contexts: [context], pendingAcademies: [A] };
      const text = await page();
      expect(text).toContain("Pronto, acesso liberado.");
      expect(text).toContain(MORE);
      expect(text).not.toContain(WAITING);
      expect(times(text, "Academia A")).toBe(1);
    },
  );

  it("em outra academia, onde não vê ninguém, falta mesmo confirmar o vínculo", async () => {
    mocks.account = { contexts: [sees(A, "Bia Prado")], pendingAcademies: [B] };
    const text = await page();
    expect(text).toContain(`Academia B ${WAITING} de responsável.`);
    expect(text).not.toContain("Há mais um aluno");
  });

  it("sem nada por conferir, nenhuma das duas frases", async () => {
    mocks.account = {
      contexts: [sees(A, "Bia Prado"), sees(A, "Caio Prado")],
      pendingAcademies: [],
    };
    const text = await page();
    expect(text).toContain("Bia Prado");
    expect(text).not.toMatch(/Há mais um aluno|ainda precisa confirmar/);
  });
});

describe("logo depois do aceite, sem ninguém à vista", () => {
  it("à espera da conferência, o aviso diz o que falta", async () => {
    mocks.account = { contexts: [], pendingAcademies: [A] };
    const text = await page();
    expect(text).toContain("Falta só a academia confirmar o vínculo, como explicado abaixo.");
    expect(text).toContain(WAITING);
  });

  it("sem nada a conferir (a avó sem a marca de responsável legal), não promete confirmação", async () => {
    const text = await page();
    expect(text).toContain("Convite aceito.");
    expect(text).toContain("Esta conta não tem acesso ao portal agora");
    expect(text).not.toMatch(/Falta só|confirmar/);
  });
});
