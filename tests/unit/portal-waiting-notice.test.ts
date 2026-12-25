import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AcademyReadOnlyProvider } from "@/components/app/academy-read-only";
import { PortalWaitingNotice } from "@/components/portal-access/waiting-notice";
import type { SectionResult } from "@/lib/sections";

// Sprint 16 — o aviso da Visão geral: quantos responsáveis entraram no portal e esperam a conferência do vínculo.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));

type Provider = Parameters<typeof AcademyReadOnlyProvider>[0];
const html = (result: SectionResult<number> | null, kind: Provider["kind"] = null) =>
  renderToStaticMarkup(
    createElement(
      AcademyReadOnlyProvider,
      { kind } as Provider,
      createElement(PortalWaitingNotice, { slug: "academia-a", result }),
    ),
  );
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");
const count = (value: number) => ({ ok: true, value }) as const;

describe("quem espera a conferência, na Visão geral", () => {
  it("diz quantos são e leva para a tela", () => {
    expect(text(html(count(2)))).toBe(
      "2 responsáveis já entraram no portal e esperam você conferir o vínculo.Conferir agora",
    );
    expect(text(html(count(1)))).toContain(
      "1 responsável já entrou no portal e espera você conferir o vínculo.",
    );
    expect(html(count(1))).toContain('href="/app/academia-a/students/portal"');
  });

  it("some quando chega a zero e para quem não confere", () => {
    expect(html(count(0))).toBe("");
    expect(html(null)).toBe("");
  });

  it("a contagem que falhou diz isso, e nunca 'ninguém'", () => {
    expect(text(html({ ok: false }))).toBe(
      "Não foi possível ver agora se algum responsável espera a conferência do vínculo. Recarregue a página para tentar de novo.",
    );
  });

  it("academia somente leitura: não pede o que o banco recusaria", () => {
    expect(html(count(2), "suspended")).toBe("");
    expect(html({ ok: false }, "cancelled")).toBe("");
  });
});
