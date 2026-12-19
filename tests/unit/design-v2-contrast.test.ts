import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buttonVariants } from "@/components/ui/button";

// Design v2 (docs/design/DESIGN_V2.md): laranja #E45735 na ação principal, azul-marinho no destaque.
// Branco sobre #E45735 dá 3,68:1: só passa como texto grande (WCAG AA 3:1, a partir de 18,66 px em
// negrito). O botão "action" precisa então de texto de pelo menos 18,66 px em negrito, e o hover
// (#C94A26) e o laranja de texto (--action-ink) passam como texto normal (4,5:1). As cores vêm de
// src/app/globals.css, no tema claro.

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const lightBlock = css.slice(
  css.indexOf(":root {"),
  css.indexOf("@media (prefers-color-scheme: dark) {"),
);

function token(name: string): string {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(lightBlock)?.[1];
  if (!value) throw new Error(`--${name} não encontrado`);
  return value;
}

const channel = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("design v2: contraste dos tokens novos (tema claro)", () => {
  it("a ação principal é o laranja #E45735 da paleta do Beltinho", () => {
    expect(token("action").toLowerCase()).toBe("#e45735");
  });

  it("branco sobre o laranja passa como texto grande, e o botão usa texto grande em negrito", () => {
    const ratio = contrast(token("action-foreground"), token("action"));
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeLessThan(4.5); // por isso o texto grande: se um dia passar, revise o botão
    const classes = buttonVariants({ variant: "action" });
    const size = /text-\[(\d+(?:\.\d+)?)rem\]/.exec(classes)?.[1];
    expect(size, "o botão action precisa declarar o tamanho do texto").toBeDefined();
    expect(Number(size) * 16).toBeGreaterThanOrEqual(18.66);
    expect(classes).toContain("font-bold");
  });

  it("o hover do laranja e o laranja de texto passam como texto normal", () => {
    expect(contrast(token("action-foreground"), token("action-hover"))).toBeGreaterThanOrEqual(4.5);
    for (const surface of [token("card"), token("background"), token("action-soft")]) {
      expect(contrast(token("action-ink"), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("o texto branco do cartão de destaque passa nas duas pontas do degradê azul-marinho", () => {
    expect(contrast("#ffffff", token("brand"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", token("navy-deep"))).toBeGreaterThanOrEqual(4.5);
  });

  it("o item ativo da barra lateral passa como texto normal", () => {
    expect(
      contrast(token("sidebar-active-foreground"), token("sidebar-active")),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("o verde de presença e pago passa no branco e no fundo suave", () => {
    for (const surface of [token("card"), token("success-soft")]) {
      expect(contrast(token("success"), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
