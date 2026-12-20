import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));

const { AcademyReadOnlyProvider, readOnlyNoticeText } =
  await import("@/components/app/academy-read-only");
const { SubmitButton } = await import("@/components/forms/form-parts");
const { ActionLink } = await import("@/components/app/page-header");

// Sprint 09a (UX-A2): na academia suspensa ou encerrada, a ação de criar some e o envio dos
// formulários que gravam vira o aviso, perto de onde a pessoa ia tocar. Fora do app da academia
// (plataforma, login) e na academia que grava, nada muda.

type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];
type LinkProps = Parameters<typeof ActionLink>[0];

function render(kind: "suspended" | "cancelled" | null, node: ReactNode): string {
  return renderToStaticMarkup(
    createElement(AcademyReadOnlyProvider, { kind } as ProviderProps, node),
  );
}

const submit = (props: Record<string, unknown> = {}) =>
  createElement("form", null, createElement(SubmitButton, props, "Cadastrar aluno"));

describe("academia somente leitura (UX-A2)", () => {
  it("academia que grava: o botão de envio e a ação de criar aparecem", () => {
    expect(render(null, submit())).toContain("Cadastrar aluno");
    expect(
      render(null, createElement(ActionLink, { href: "/x/new" } as LinkProps, "Novo aluno")),
    ).toContain("Novo aluno");
  });

  it("suspensa: o envio vira o aviso (sem botão) e a ação de criar some", () => {
    const html = render("suspended", submit());
    expect(html).not.toContain("Cadastrar aluno");
    expect(html).not.toContain("<button");
    expect(html).toContain("data-read-only-notice");
    expect(html).toContain(readOnlyNoticeText("suspended"));
    expect(
      render("suspended", createElement(ActionLink, { href: "/x/new" } as LinkProps, "Novo aluno")),
    ).toBe("");
  });

  it("encerrada: o aviso fala do contrato encerrado", () => {
    expect(render("cancelled", submit())).toContain(readOnlyNoticeText("cancelled"));
    expect(readOnlyNoticeText("cancelled")).toMatch(/^Contrato encerrado/);
  });

  it("pedido de titular (LGPD, BD-B7) continua com o botão na suspensa", () => {
    const html = render("suspended", submit({ allowWhenReadOnly: true }));
    expect(html).toContain("Cadastrar aluno");
    expect(html).not.toContain("data-read-only-notice");
  });

  it("fora do app da academia (sem o provedor), o botão aparece", () => {
    expect(renderToStaticMarkup(submit())).toContain("Cadastrar aluno");
  });

  it("os textos não usam travessão como pontuação", () => {
    for (const kind of ["suspended", "cancelled"] as const)
      expect(readOnlyNoticeText(kind)).not.toMatch(/[\u2013\u2014]/);
  });
});
