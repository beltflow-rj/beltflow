import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { describe, expect, it } from "vitest";

// O que entra em TODA rota: a página de erro da raiz e o arquivo que roda antes da hidratação. A
// folha "Fale com a BeltFlow", o diálogo e o Zod inteiro iam junto para o login, o portal e o site,
// que não usam nada disso (67 KB comprimidos, um quarto do JavaScript do login no 4G fraco).

const ROOT = process.cwd();
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm;

function file(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? resolve(ROOT, "src", spec.slice(2))
    : spec.startsWith(".")
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(
    (path) => /\.tsx?$/.test(path) && existsSync(path),
  ) as string;
}

/** Tudo o que o arquivo puxa: os do projeto (caminho) e os pacotes (nome). */
function reach(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [resolve(ROOT, entry)];
  while (queue.length > 0) {
    const path = queue.pop()!;
    if (files.has(path)) continue;
    files.add(path);
    for (const [, spec] of readFileSync(path, "utf8").matchAll(IMPORT)) {
      if (!spec!.startsWith("@/") && !spec!.startsWith(".")) {
        packages.add(spec!);
        continue;
      }
      const next = file(path, spec!);
      if (next) queue.push(next);
    }
  }
  return { files: [...files].map((f) => f.replaceAll("\\", "/")), packages: [...packages] };
}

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
