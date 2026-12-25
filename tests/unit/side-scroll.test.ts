import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// O texto só para leitor de tela (sr-only) tem posição absoluta. Dentro de uma faixa que rola de lado e não é
// `relative`, ele escapa dela e alarga a página: no iPhone, o portal de quem tem três filhos deslizava inteiro.
// Aconteceu antes no site da academia (tests/e2e/site-mobile.spec.ts).
describe("faixas que rolam de lado", () => {
  it("toda faixa com overflow-x-auto é relative", () => {
    const root = path.join(process.cwd(), "src");
    const lists = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) =>
        [...readFileSync(path.join(root, file), "utf8").matchAll(/"([^"\n]*)"/g)].map(
          (match) => [file, match[1]!.split(/\s+/)] as const,
        ),
      )
      .filter(([, names]) => names.includes("overflow-x-auto"));
    expect(lists.length).toBeGreaterThan(10);
    expect(lists.filter(([, names]) => !names.includes("relative")).map(([file]) => file)).toEqual(
      [],
    );
  });
});
