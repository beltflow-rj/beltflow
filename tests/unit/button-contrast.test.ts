import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buttonVariants } from "@/components/ui/button";

// Botão destrutivo ("Confirmar cancelamento", "Remover"): texto na cor de erro sobre um fundo da
// mesma cor, translúcido. O contraste do texto precisa ficar em pelo menos 4,5:1 (WCAG AA) nos
// dois temas, parado e com o ponteiro em cima, sobre o cartão e sobre o fundo da página
// (ux-CONTRASTE-DESTRUTIVO-ESCURO-HOVER: no escuro, 4,49:1 parado e 3,71:1 no hover). As cores
// vêm de src/app/globals.css; as transparências, das classes do botão.

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const darkStart = css.indexOf("@media (prefers-color-scheme: dark) {");
const lightBlock = css.slice(css.indexOf(":root {"), darkStart);
const darkBlock = css.slice(darkStart);

function token(block: string, name: string): string {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];
  if (!value) throw new Error(`--${name} não encontrado`);
  return value;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const channel = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r = 0, g = 0, b = 0]: number[]) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** Cor translúcida (fração `alpha`) composta sobre um fundo opaco. */
const over = (color: number[], alpha: number, base: number[]) =>
  color.map((c, i) => alpha * c + (1 - alpha) * (base[i] ?? 0));

/** Transparência do fundo destrutivo para uma combinação de variantes ("" = parado). */
function alpha(classes: string[], prefix: string): number | undefined {
  const match = classes
    .map((c) => new RegExp(`^${prefix}bg-destructive/(\\d+)$`).exec(c))
    .find(Boolean);
  return match ? Number(match[1]) / 100 : undefined;
}

describe("botão destrutivo: contraste do texto (WCAG AA)", () => {
  const classes = buttonVariants({ variant: "destructive" }).split(/\s+/);
  const light = alpha(classes, "") ?? 0;
  const lightHover = alpha(classes, "hover:") ?? light;
  const dark = alpha(classes, "dark:") ?? light;
  const darkHover = alpha(classes, "dark:hover:") ?? alpha(classes, "hover:") ?? dark;

  const cases = [
    { theme: "claro", block: lightBlock, states: { parado: light, hover: lightHover } },
    { theme: "escuro", block: darkBlock, states: { parado: dark, hover: darkHover } },
  ];

  for (const { theme, block, states } of cases) {
    for (const [state, a] of Object.entries(states)) {
      for (const surface of ["card", "background"]) {
        it(`${theme}, ${state}, sobre ${surface === "card" ? "o cartão" : "a página"}: pelo menos 4,5:1`, () => {
          const text = rgb(token(block, "destructive"));
          const base = rgb(token(block, surface));
          expect(contrast(text, over(text, a, base))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});
