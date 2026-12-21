import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

// Sprint 10a: a CSP não tem 'unsafe-eval'. Sem o modo jitless, o teste de eval do Zod gera uma
// violação de CSP em toda página que valida um formulário no navegador.
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Zod sem eval no navegador", () => {
  it("o componente liga o jitless no escopo do módulo e é de cliente", () => {
    const source = read("src/components/zod-jitless.tsx");
    expect(source.startsWith('"use client";')).toBe(true);
    expect(source).toMatch(/^z\.config\(\{ jitless: true \}\);$/m);
  });

  it("o layout raiz monta o componente (vale para app, portal, plataforma e site)", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('from "@/components/zod-jitless"');
    expect(layout).toContain("<ZodJitless />");
  });

  it("a CSP de produção continua sem unsafe-eval", () => {
    const csp = read("src/lib/http/csp.ts");
    expect(csp).toMatch(/unsafe-eval/);
    // 'unsafe-eval' só aparece no ramo de desenvolvimento.
    const lines = csp.split("\n").filter((line) => line.includes("unsafe-eval"));
    for (const line of lines) expect(line).toMatch(/isDev|desenvolvimento/i);
  });
});
