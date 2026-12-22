import { readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { checkAll, difference, PLAN, render } from "../../brand/scripts/export-png.mjs";

// Os PNGs da marca e os ícones do app saem dos SVGs oficiais (npm run brand:png). A exportação
// antiga gravou o ícone de "imagem quebrada" do navegador em todos eles, e ninguém percebeu.

describe("exportações PNG da marca", () => {
  it("cada PNG e cada tamanho do favicon batem com o SVG oficial", async () => {
    const wrong = (await checkAll()).filter((result) => result.difference > 0.01);
    expect(wrong).toEqual([]);
  }, 60_000);

  it("todo PNG de brand/exports/png está no plano de exportação", () => {
    const planned = PLAN.map((item) => item.file);
    const saved = readdirSync("brand/exports/png").map((name) => `brand/exports/png/${name}`);
    expect(saved.filter((file) => !planned.includes(file))).toEqual([]);
  });

  it("a comparação pega cor trocada e tamanho errado", async () => {
    const blue = await render({ svg: "beltflow-logo-azul", width: 400 });
    expect(await difference(blue, await render({ svg: "beltflow-logo-azul", width: 400 }))).toBe(0);
    expect(
      await difference(blue, await render({ svg: "beltflow-logo-branco", width: 400 })),
    ).toBeGreaterThan(0.2);
    expect(await difference(blue, await render({ svg: "beltflow-logo-azul", width: 401 }))).toBe(1);
  });
});
