import { describe, expect, it } from "vitest";

import { buttonVariants } from "@/components/ui/button";

import { contrastRgb as contrast, rgb, token } from "./theme-tokens";

// Botão destrutivo ("Confirmar cancelamento", "Remover"): texto na cor de erro sobre um fundo da
// mesma cor, translúcido. O contraste do texto precisa ficar em pelo menos 4,5:1 (WCAG AA) nas
// três versões, parado e com o ponteiro em cima, sobre o cartão e sobre o fundo da página
// (ux-CONTRASTE-DESTRUTIVO-ESCURO-HOVER: no escuro, 4,49:1 parado e 3,71:1 no hover). As cores
// vêm de src/app/globals.css; as transparências, das classes do botão.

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
    { theme: "light", states: { parado: light, hover: lightHover } },
    { theme: "dark", states: { parado: dark, hover: darkHover } },
    { theme: "blue", states: { parado: dark, hover: darkHover } },
  ] as const;

  for (const { theme, states } of cases) {
    for (const [state, a] of Object.entries(states)) {
      for (const surface of ["card", "background"]) {
        it(`${theme}, ${state}, sobre ${surface === "card" ? "o cartão" : "a página"}: pelo menos 4,5:1`, () => {
          const text = rgb(token("destructive", theme));
          const base = rgb(token(surface, theme));
          expect(contrast(text, over(text, a, base))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});
