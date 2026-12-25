import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

// Segue os imports de um arquivo pelo código do projeto, como o empacotador. `import type` não conta: some na
// compilação.

const ROOT = process.cwd();
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm;
const LAZY_IMPORT = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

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

/**
 * Tudo o que o arquivo puxa: os do projeto (caminho a partir da raiz) e os pacotes (nome). `lazy`: também o que ele só
 * carrega depois, com import().
 */
export function reach(
  entry: string,
  { lazy = false }: { lazy?: boolean } = {},
): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [resolve(ROOT, entry)];
  while (queue.length > 0) {
    const path = queue.pop()!;
    if (files.has(path)) continue;
    files.add(path);
    const code = readFileSync(path, "utf8");
    for (const [, spec] of [
      ...code.matchAll(IMPORT),
      ...(lazy ? code.matchAll(LAZY_IMPORT) : []),
    ]) {
      if (!spec!.startsWith("@/") && !spec!.startsWith(".")) {
        packages.add(spec!);
        continue;
      }
      const next = file(path, spec!);
      if (next) queue.push(next);
    }
  }
  return {
    files: [...files].map((path) => relative(ROOT, path).replaceAll("\\", "/")),
    packages: [...packages],
  };
}
