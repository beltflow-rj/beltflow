import { readFileSync } from "node:fs";
import path from "node:path";

import type { Theme } from "@/lib/theme";

/** As cores de cada versão, lidas de src/app/globals.css na ordem em que o navegador as aplica. */
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8").replaceAll(
  "\r\n",
  "\n",
);

/** Do comentário que abre o bloco até a chave dele: é o que separa o Escuro do bloco dividido com o Azul. */
function block(opening: string, closing: string): string {
  const start = css.indexOf(`*/\n${opening} {\n`);
  if (start < 0) throw new Error(`bloco ${opening} não encontrado`);
  return css.slice(start, css.indexOf(closing, start));
}
const light = block(':root,\n[data-theme="light"]', "\n}\n");
const night = block('@media screen {\n  [data-theme="blue"],\n  [data-theme="dark"]', "\n  }\n");
const graphite = block('@media screen {\n  [data-theme="dark"]', "\n  }\n");
const LAYERS: Record<Theme, string[]> = {
  light: [light],
  blue: [night, light],
  dark: [graphite, night, light],
};

export function token(name: string, theme: Theme = "light"): string {
  for (const layer of LAYERS[theme]) {
    const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(layer)?.[1];
    if (value) return value;
  }
  throw new Error(`--${name} não encontrado em ${theme}`);
}

export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const channel = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r = 0, g = 0, b = 0]: number[]) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export function contrastRgb(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
export const contrast = (a: string, b: string) => contrastRgb(rgb(a), rgb(b));
