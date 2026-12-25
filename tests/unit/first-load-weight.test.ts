import { describe, expect, it } from "vitest";

import { reach } from "./support/import-graph";

// O que entra em TODA rota: a página de erro da raiz e o arquivo que roda antes da hidratação. A
// folha "Fale com a BeltFlow", o diálogo e o Zod inteiro iam junto para o login, o portal e o site,
// que não usam nada disso (67 KB comprimidos, um quarto do JavaScript do login no 4G fraco).

describe("peso da primeira visita", () => {
  it("a página de erro da raiz não puxa a folha de suporte, o diálogo nem a validação", () => {
    const { files, packages } = reach("src/app/error.tsx");
    // O caminho é seguido de verdade: os componentes que ela usa estão na lista.
    expect(files.some((f) => f.endsWith("src/components/errors/error-code.tsx"))).toBe(true);
    expect(files.some((f) => f.endsWith("src/components/brand/logo.tsx"))).toBe(true);
    expect(files.filter((f) => /components\/support|ui\/sheet|ui\/dialog/.test(f))).toEqual([]);
    expect(packages.filter((p) => p === "zod" || p.startsWith("zod/"))).toEqual([]);
  });

  it("a página de erro da academia continua com o botão de mandar o código", () => {
    const { files } = reach("src/app/app/[academySlug]/error.tsx");
    expect(files.some((f) => f.endsWith("src/components/support/support-sheet.tsx"))).toBe(true);
  });

  it("o arquivo que roda antes da hidratação só traz a configuração do Zod", () => {
    expect(reach("src/instrumentation-client.ts").packages).toEqual(["zod/v4/core"]);
  });
});
