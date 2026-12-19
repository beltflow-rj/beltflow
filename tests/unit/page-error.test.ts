import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PAGE_ERROR_TEXT, PAGE_ERROR_TITLE } from "@/components/errors/error-text";

import AcademyError from "../../src/app/app/[academySlug]/error";
import ErrorPage from "../../src/app/error";

// Páginas de erro (ux-UX3-07, ux-E2E-03): a mesma frase nas duas, sem culpar a conexão (sem rede,
// os formulários ficam de pé e mostram o erro neles: settledAction), "Tentar de novo" e um caminho
// para o início. Antes: "Algo deu errado. Não foi possível concluir…" na academia e "Não foi
// possível carregar esta página. Tente de novo em instantes." na raiz, sem logotipo nem saída.

const retry = () => {};

describe("páginas de erro", () => {
  it("academia: diz o que houve, Tentar de novo e Voltar ao início, sem detalhe técnico", () => {
    const html = renderToStaticMarkup(
      createElement(AcademyError, { error: new Error("detalhe interno"), retry }),
    );
    expect(html).toContain(PAGE_ERROR_TITLE);
    expect(html).toContain(PAGE_ERROR_TEXT);
    expect(html).toContain("Tentar de novo");
    expect(html).toContain("Voltar ao início");
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("detalhe interno");
    expect(html).not.toContain("Algo deu errado");
    expect(html).not.toMatch(/conex/);
  });

  it("raiz: o mesmo texto, com o logotipo e o caminho para o início", () => {
    const html = renderToStaticMarkup(
      createElement(ErrorPage, { error: new Error("detalhe interno"), retry }),
    );
    expect(html).toContain(PAGE_ERROR_TITLE);
    expect(html).toContain(PAGE_ERROR_TEXT);
    expect(html).toContain('href="/app"');
    expect(html).toContain("Voltar ao início");
    expect(html).toContain("<img");
    expect(html).not.toContain("detalhe interno");
  });
});
