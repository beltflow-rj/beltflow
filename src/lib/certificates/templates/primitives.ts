import { PT, type Anchor, type Page } from "@/lib/certificates/templates/page";
import type {
  FontWeight,
  FooterLayout,
  SignaturesLayout,
  TemplateLayout,
} from "@/lib/certificates/templates/types";
import { BELTS, type BeltColor } from "@/lib/students/domain";

// Primitivas reaproveitáveis entre os modelos: cores, quebra e encolhimento de texto, faixa,
// assinaturas, logo e rodapé. As regras são as da LAYOUT_SPEC.md (seções 2, 4, 5 e 6).

export const COLORS = { tinta: "#0E1726", cinza: "#4A5568", borda: "#D5DBE4" } as const;

/** Metade da altura das maiúsculas da Manrope (0,72 em): centraliza o texto numa caixa. */
export const HALF_CAP = 0.36;

/** O texto não cabe no papel (palavra maior que a largura): o PDF é recusado. */
export class CertificateLayoutError extends Error {
  constructor(what: string) {
    super(`certificate_layout_overflow: ${what}`);
    this.name = "CertificateLayoutError";
  }
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Contraste WCAG da cor sobre o branco. */
export function contrastOnWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

/** O destaque só pinta texto com contraste de pelo menos 4,5:1 sobre o branco; senão, a tinta. */
export function accentTextColor(accent: string): string {
  return contrastOnWhite(accent) >= 4.5 ? accent : COLORS.tinta;
}

/** Normaliza para NFC e junta espaços (nomes podem chegar decompostos ou com espaço duplo). */
export function clean(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- texto

/** Quebra gulosa por palavras. Uma palavra sozinha maior que a largura recusa o PDF. */
export function wrap(
  page: Page,
  text: string,
  maxW: number,
  pt: number,
  weight: FontWeight,
): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ").filter(Boolean)) {
    if (page.measure(word, pt, weight) > maxW) throw new CertificateLayoutError(word);
    const candidate = current ? `${current} ${word}` : word;
    if (!current || page.measure(candidate, pt, weight) <= maxW) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Duas linhas equilibradas: o corte que deixa a linha mais larga o menor possível. */
export function splitInTwo(page: Page, text: string, pt: number, weight: FontWeight) {
  const words = text.split(" ");
  let best: { w: number; lines: string[] } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const w = Math.max(page.measure(a, pt, weight), page.measure(b, pt, weight));
    if (!best || w < best.w) best = { w, lines: [a, b] };
  }
  return best ?? { w: page.measure(text, pt, weight), lines: [text] };
}

/** Do máximo ao mínimo em passos de 0,5 pt, o primeiro que cabe; senão, o mínimo. */
export function shrinkToFit(
  page: Page,
  text: string,
  maxW: number,
  maxPt: number,
  minPt: number,
  weight: FontWeight,
): number {
  for (let pt = maxPt; pt >= minPt; pt -= 0.5) {
    if (page.measure(text, pt, weight) <= maxW) return pt;
  }
  return minPt;
}

/** Nome do aluno: uma linha do máximo ao mínimo; depois duas linhas equilibradas até o piso. */
export function fitName(page: Page, text: string, L: TemplateLayout["name"]) {
  for (let pt = L.maxPt; pt >= L.minPt; pt -= 1) {
    if (page.measure(text, pt, 700) <= L.maxW) return { pt, lines: [text] };
  }
  for (let pt = L.minPt; pt >= L.floorPt; pt -= 1) {
    const split = splitInTwo(page, text, pt, 700);
    if (split.w <= L.maxW) return { pt, lines: split.lines };
  }
  throw new CertificateLayoutError("student_name");
}

/** Texto editável: o primeiro degrau em que as linhas cabem no máximo do degrau. */
export function fitBody(page: Page, text: string, L: TemplateLayout["body"]) {
  for (const step of L.steps) {
    const lines = wrap(page, text, L.maxW, step.pt, 400);
    if (lines.length <= step.maxLines) return { ...step, lines };
  }
  const last = L.steps[L.steps.length - 1];
  if (!last) throw new CertificateLayoutError("body");
  return { ...last, lines: wrap(page, text, L.maxW, last.pt, 400) };
}

/** Linhas de base de um bloco com entrelinha leadPt numa caixa [top, top + h]. */
export function baselines(
  n: number,
  leadPt: number,
  pt: number,
  top: number,
  h: number,
  valign: "middle" | "top",
): number[] {
  const lead = leadPt * PT;
  const blockTop = valign === "top" ? top : top + (h - n * lead) / 2;
  return Array.from({ length: n }, (_, i) => blockTop + i * lead + lead / 2 + HALF_CAP * pt * PT);
}

// ---------------------------------------------------------------- faixa

const BELT_INFO = new Map(BELTS.map((b) => [b.value, b]));
const NO_BAR: ReadonlySet<BeltColor> = new Set(["red", "red_black", "red_white"]);

/** Faixa: corpo, tarja (duas cores), ponteira, graus em tarjas brancas e contorno (seção 5). */
export function drawBelt(
  page: Page,
  x: number,
  y: number,
  w: number,
  h: number,
  belt: BeltColor,
  degree: number,
): void {
  const [main, stripe] = BELT_INFO.get(belt)?.colors ?? ["#FFFFFF"];
  page.rect(x, y, w, h, { fill: main });
  if (stripe) page.rect(x, y + h / 3, w, h / 3, { fill: stripe });
  if (!NO_BAR.has(belt)) {
    page.rect(x + 0.7 * w, y, 0.22 * w, h, { fill: belt === "black" ? "#C1121F" : "#111111" });
    for (let i = 0; i < degree; i++) {
      const tx = x + 0.92 * w - 0.015 * w - 0.018 * w - i * 0.032 * w;
      page.rect(tx, y, 0.018 * w, h, { fill: "#FFFFFF" });
    }
  }
  page.rect(x, y, w, h, { stroke: COLORS.tinta, strokePt: 0.75 });
}

// ---------------------------------------------------------------- assinaturas, logo e rodapé

export type Signature = { name: string; lines: string[] };

/** Até 3 assinaturas: linha, nome (SemiBold 9,5, ou 8,5 em até 2 linhas) e linhas de baixo. */
export function drawSignatures(page: Page, L: SignaturesLayout, signatures: readonly Signature[]) {
  const shown = signatures.slice(0, 3);
  if (shown.length === 0) return;
  const anchors = L.anchors[shown.length as 1 | 2 | 3];
  const anchor: Anchor = L.anchorIs === "center" ? "middle" : "start";
  shown.forEach((sig, i) => {
    const ax = anchors[i] ?? 0;
    const x0 = L.anchorIs === "center" ? ax - L.slotW / 2 : ax;
    page.line(x0, L.lineY, x0 + L.slotW, L.lineY, COLORS.tinta, L.strokePt);
    let y = L.lineY + 5;
    let namePt = 9.5;
    let nameLines = [sig.name];
    if (page.measure(sig.name, 9.5, 600) > L.slotW) {
      namePt = 8.5;
      nameLines = wrap(page, sig.name, L.slotW, 8.5, 600);
      if (nameLines.length > 2) throw new CertificateLayoutError("signature_name");
    }
    nameLines.forEach((line, j) => {
      page.text(ax, y, line, namePt, 600, COLORS.tinta, anchor);
      if (j < nameLines.length - 1) y += 3.8;
    });
    for (const sub of sig.lines) {
      for (const line of wrap(page, sub, L.slotW, 8, 400)) {
        y += 3.6;
        page.text(ax, y, line, 8, 400, COLORS.cinza, anchor);
      }
    }
  });
}

/** Logo inteiro na caixa do modelo, alinhado em cima, centrado ou à direita (seção 6). */
export function drawLogo(page: Page, L: TemplateLayout["logo"], cx: number, dataUri: string) {
  const x = L.align === "right" ? (L.right ?? 0) - L.maxW : cx - L.maxW / 2;
  page.image(dataUri, { x, y: L.top, w: L.maxW, h: L.maxH }, L.align);
}

/** Rodapé: número | emissão | "Gerado pelo BeltFlow". */
export function drawFooter(page: Page, F: FooterLayout, texts: [string, string, string]) {
  page.text(F.left, F.y, texts[0], F.pt, 400, COLORS.cinza);
  page.text(F.center, F.y, texts[1], F.pt, 400, COLORS.cinza, F.centerAnchor);
  page.text(F.right, F.y, texts[2], F.pt, 400, COLORS.cinza, "end");
}
