import { readFileSync } from "node:fs";
import path from "node:path";

import { create as createFont, type Font } from "fontkit";

import type { FontWeight } from "@/lib/certificates/templates/types";

// A página do certificado em mm por cima do pdfkit: retângulos, linhas, caminhos, texto numa linha
// de base e imagem. Também cuida das fontes (Manrope estática em brand/fonts) e da conferência de
// glifos. Só roda no Node.

/** Algum caractere do texto não existe na fonte: o PDF é recusado em vez de sair com "quadradinhos". */
export class CertificateGlyphError extends Error {
  readonly characters: string[];

  constructor(characters: string[]) {
    super(`certificate_glyph_missing: ${characters.join(" ")}`);
    this.name = "CertificateGlyphError";
    this.characters = characters;
  }
}

// ---------------------------------------------------------------- fontes

const FONT_DIR = path.join(process.cwd(), "brand", "fonts");
const FONT_FILES: Record<FontWeight, string> = {
  400: "Manrope-Regular.ttf",
  600: "Manrope-SemiBold.ttf",
  700: "Manrope-Bold.ttf",
};
export const FONT_NAMES: Record<FontWeight, string> = {
  400: "regular",
  600: "semibold",
  700: "bold",
};
export const FONT_WEIGHTS: readonly FontWeight[] = [400, 600, 700];

export const fontPath = (weight: FontWeight) => path.join(FONT_DIR, FONT_FILES[weight]);

/** Fontes abertas pelo fontkit, só para conferir glifos (carregadas uma vez por processo). */
let glyphFonts: Record<FontWeight, Font> | null = null;

function glyphFont(weight: FontWeight): Font {
  if (!glyphFonts) {
    const open = (w: FontWeight): Font => {
      const font = createFont(readFileSync(fontPath(w)));
      if (!("hasGlyphForCodePoint" in font)) throw new Error(`not a single font: ${FONT_FILES[w]}`);
      return font;
    };
    glyphFonts = { 400: open(400), 600: open(600), 700: open(700) };
  }
  return glyphFonts[weight];
}

/** Caracteres do texto sem glifo na fonte (espaços não contam). */
export function missingGlyphs(text: string, weight: FontWeight = 400): string[] {
  const font = glyphFont(weight);
  const missing = new Set<string>();
  for (const char of text.normalize("NFC")) {
    if (/\s/.test(char)) continue;
    if (!font.hasGlyphForCodePoint(char.codePointAt(0) ?? 0)) missing.add(char);
  }
  return [...missing];
}

// ---------------------------------------------------------------- página

/** 1 mm em pontos PDF: a página inteira é desenhada em mm (doc.scale(MM)). */
export const MM = 72 / 25.4;
/** 1 pt em mm (tamanhos de fonte e espessuras ficam em pt no layout). */
export const PT = 25.4 / 72;
export const PAGE_W = 297;
export const PAGE_H = 210;

/**
 * Medida e desenho sem kerning e sem ligaduras, como as maquetes (LAYOUT_SPEC, seção 1). O pdfkit
 * repassa `features` ao fontkit, que aceita também um objeto { recurso: false } para desligar um
 * recurso padrão (ShapingPlan.setFeatureOverrides); os tipos do pdfkit só descrevem a lista.
 */
const NO_KERNING = {
  kern: false,
  liga: false,
  clig: false,
  calt: false,
} as unknown as PDFKit.Mixins.OpenTypeFeatures[];

export type Style = { fill?: string; stroke?: string; strokePt?: number };
export type Anchor = "start" | "middle" | "end";

export class Page {
  constructor(readonly doc: PDFKit.PDFDocument) {}

  rect(x: number, y: number, w: number, h: number, style: Style): void {
    this.doc.rect(x, y, w, h);
    this.paint(style);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, strokePt: number): void {
    this.doc.moveTo(x1, y1).lineTo(x2, y2);
    this.paint({ stroke: color, strokePt });
  }

  /** Caminho no formato do atributo "d" do SVG, em mm. */
  path(d: string, style: Style): void {
    this.doc.path(d);
    this.paint(style);
  }

  private paint({ fill, stroke, strokePt }: Style): void {
    if (stroke) this.doc.lineWidth((strokePt ?? 1) * PT).strokeColor(stroke);
    if (fill) this.doc.fillColor(fill);
    if (fill && stroke) this.doc.fillAndStroke();
    else if (fill) this.doc.fill();
    else if (stroke) this.doc.stroke();
  }

  /** Largura do texto em mm. */
  measure(text: string, pt: number, weight: FontWeight): number {
    return this.doc
      .font(FONT_NAMES[weight])
      .fontSize(pt * PT)
      .widthOfString(text, { features: NO_KERNING });
  }

  /** Texto numa linha de base, alinhado pelo início, pelo meio ou pelo fim. */
  text(
    x: number,
    y: number,
    text: string,
    pt: number,
    weight: FontWeight,
    color: string,
    anchor: Anchor = "start",
  ): void {
    if (!text) return;
    const missing = missingGlyphs(text, weight);
    if (missing.length) throw new CertificateGlyphError(missing);
    const width = this.measure(text, pt, weight);
    const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
    this.doc.fillColor(color).text(text, left, y, {
      lineBreak: false,
      baseline: "alphabetic",
      features: NO_KERNING,
    });
  }

  /** Imagem inteira na caixa, mantendo a proporção, alinhada em cima. */
  image(
    dataUri: string,
    box: { x: number; y: number; w: number; h: number },
    align: "center" | "right",
  ) {
    this.doc.image(dataUri, box.x, box.y, { fit: [box.w, box.h], align });
  }
}
