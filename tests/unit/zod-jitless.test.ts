import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

// Sprint 10a: a CSP não tem 'unsafe-eval'. Sem o modo jitless, o teste de eval do Zod gera uma
// violação de CSP em toda página que valida um formulário no navegador.
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Zod sem eval no navegador", () => {
  it("instrumentation-client liga o jitless no escopo do módulo, antes da hidratação", () => {
    const source = read("src/instrumentation-client.ts");
    expect(source).toMatch(/^config\(\{ jitless: true \}\);$/m);
    // Só código síncrono no topo vale antes da hidratação (docs do Next).
    expect(source).not.toMatch(/\bawait\b|import\(/);
  });

  it("a configuração feita por zod/v4/core vale para o z que o app usa", async () => {
    const { z } = await import("zod");
    const before = z.config().jitless;
    try {
      z.config({ jitless: undefined });
      vi.resetModules();
      await import("@/instrumentation-client");
      expect(z.config().jitless).toBe(true);
    } finally {
      z.config({ jitless: before });
    }
  });

  it("o componente antigo saiu do layout (a ordem de carga dos módulos não garantia nada)", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).not.toContain("ZodJitless");
  });

  it("a CSP de produção continua sem unsafe-eval", () => {
    const csp = read("src/lib/http/csp.ts");
    expect(csp).toMatch(/unsafe-eval/);
    // 'unsafe-eval' só aparece no ramo de desenvolvimento.
    const lines = csp.split("\n").filter((line) => line.includes("unsafe-eval"));
    for (const line of lines) expect(line).toMatch(/isDev|desenvolvimento/i);
  });
});
