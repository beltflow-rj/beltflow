import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: quem aceitou o convite do portal não tinha onde reler o que aceitou, e é lá
// que está com quem falar para apagar os dados. A página vale para qualquer conta que entrou, e o link
// fica na moldura de todas as telas do portal.

const mocks = vi.hoisted(() => ({
  contexts: [] as { relation: "self" | "guardian" }[],
  nextPaths: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async (nextPath: string) => {
    mocks.nextPaths.push(nextPath);
    return { id: "u", email: "conta@beltflow.test", fullName: "Conta (fictício)" };
  },
}));
vi.mock("@/lib/auth/portal", () => ({
  getPortalAccount: async () => ({ contexts: mocks.contexts, pendingAcademies: [] }),
}));

const { default: PortalTermsPage } = await import("@/app/portal/termos-e-privacidade/page");
const { PortalShell } = await import("@/components/portal/portal-shell");
const { PORTAL_TERMS, PORTAL_TERMS_PATH } = await import("@/components/portal/terms");

/** O texto como a tela o mostra: sem as marcas e com as entidades do HTML desfeitas. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&quot;", '"')
    .replace(/\s+/g, " ");

beforeEach(() => {
  mocks.contexts = [];
  mocks.nextPaths = [];
});

describe("Termos e privacidade", () => {
  it.each([
    ["conta sem nenhum aluno (à espera da conferência ou sem acesso)", []],
    ["responsável", [{ relation: "guardian" as const }]],
  ])("%s: relê o texto inteiro de cada versão", async (_, contexts) => {
    mocks.contexts = contexts;
    const text = textOf(renderToStaticMarkup(await PortalTermsPage()));
    for (const { label, notice, termsOfUse, privacyPolicy } of Object.values(PORTAL_TERMS))
      for (const line of [label, notice, ...termsOfUse.paragraphs, ...privacyPolicy.paragraphs])
        expect(text).toContain(line);
    const before = Object.keys(PORTAL_TERMS).length - 1;
    expect(text).toMatch(new RegExp(`Versão em vigor .* Versões anteriores \\(${before}\\)`));
  });

  it("sem sessão, o login volta para a própria página", async () => {
    await PortalTermsPage();
    expect(mocks.nextPaths).toEqual([PORTAL_TERMS_PATH]);
  });

  it("cada seção tem o seu id, mesmo com várias versões na tela", async () => {
    const ids = [...renderToStaticMarkup(await PortalTermsPage()).matchAll(/ id="([^"]+)"/g)].map(
      ([, id]) => id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each([
    ["dentro de uma academia", { slug: "academia-a", academyName: "Academia A" }],
    ["na entrada do portal", {}],
  ])("a moldura leva aos termos %s", (_, props) => {
    const html = renderToStaticMarkup(
      PortalShell({ accountName: "Conta", accountRole: "Aluno", ...props, children: null }),
    );
    expect(html).toMatch(
      new RegExp(`<footer[^>]*><a href="${PORTAL_TERMS_PATH}"[^>]*>Termos e privacidade</a>`),
    );
  });
});
