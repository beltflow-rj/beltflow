import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { create as createFont, type Font } from "fontkit";
import PDFDocument from "pdfkit";

import { TEMPLATES } from "@/lib/certificates/templates";
import type {
  Canvas,
  FontWeight,
  SignaturesLayout,
  TemplateLayout,
  TextColor,
} from "@/lib/certificates/templates/types";
import { beltPhrase, beltTitle, dateLong, fillBody } from "@/lib/certificates/text";
import type { CertificateRenderItem, CertificateSnapshot } from "@/lib/certificates/types";
import { BELTS, type BeltColor } from "@/lib/students/domain";

// Renderizador do certificado em PDF (Sprint 06a). Gera o PDF na hora a partir do snapshot, sem
// arquivo guardado (CONTRACT_06A, seção 1, regra 7): uma página A4 deitada por item, com a Manrope
// estática embutida e recortada. Os bytes são estáveis: datas, /ID e Producer saem do snapshot,
// então o mesmo snapshot na mesma RENDER_VERSION gera o mesmo sha256. Só roda no Node (lê as
// fontes do disco; a rota declara runtime = "nodejs").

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
const FONT_NAMES: Record<FontWeight, string> = { 400: "regular", 600: "semibold", 700: "bold" };

const fontPath = (weight: FontWeight) => path.join(FONT_DIR, FONT_FILES[weight]);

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

/** Caracteres do texto sem glifo na fonte (espaços e quebras não contam). */
export function missingGlyphs(text: string, weight: FontWeight = 400): string[] {
  const font = glyphFont(weight);
  const missing = new Set<string>();
  for (const char of text.normalize("NFC")) {
    if (/\s/.test(char)) continue;
    if (!font.hasGlyphForCodePoint(char.codePointAt(0) ?? 0)) missing.add(char);
  }
  return [...missing];
}

// ---------------------------------------------------------------- medidas e cores

/** 1 mm em pontos PDF. A página inteira é desenhada em mm (doc.scale(MM)). */
const MM = 72 / 25.4;
/** 1 pt em mm (tamanhos de fonte e espessuras ficam em pt no layout). */
const PT = 25.4 / 72;
const PAGE_W = 297;
const PAGE_H = 210;
/** Altura das maiúsculas da Manrope, em em (centraliza o texto numa caixa). */
const CAP = 0.72;

const COLORS = { tinta: "#0E1726", cinza: "#4A5568", borda: "#D5DBE4", red: "#C1121F" } as const;

function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** O destaque só pinta texto se tiver contraste de pelo menos 3:1 sobre o branco. */
function accentTextColor(accent: string): string {
  return 1.05 / (luminance(accent) + 0.05) >= 3 ? accent : COLORS.tinta;
}

/** Normaliza para NFC e junta espaços (nomes podem chegar decompostos ou com espaço duplo). */
function clean(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- página

type Doc = PDFKit.PDFDocument;

class Page implements Canvas {
  constructor(private readonly doc: Doc) {}

  rect(x: number, y: number, w: number, h: number, style: Style): void {
    this.doc.rect(x, y, w, h);
    this.paint(style);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, strokePt: number): void {
    this.doc.moveTo(x1, y1).lineTo(x2, y2);
    this.paint({ stroke: color, strokePt });
  }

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
      .widthOfString(text);
  }

  /** Texto numa linha de base, alinhado pelo início, pelo meio ou pelo fim. */
  text(
    x: number,
    y: number,
    text: string,
    pt: number,
    weight: FontWeight,
    color: string,
    anchor: "start" | "middle" | "end" = "start",
  ): void {
    if (!text) return;
    const missing = missingGlyphs(text, weight);
    if (missing.length) throw new CertificateGlyphError(missing);
    const width = this.measure(text, pt, weight);
    const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
    this.doc.fillColor(color).text(text, left, y, { lineBreak: false, baseline: "alphabetic" });
  }

  image(
    dataUri: string,
    box: { x: number; y: number; w: number; h: number },
    align: "center" | "right",
  ) {
    this.doc.image(dataUri, box.x, box.y, { fit: [box.w, box.h], align, valign: "center" });
  }
}

type Style = { fill?: string; stroke?: string; strokePt?: number };

// ---------------------------------------------------------------- quebra de linha e tamanho

function wrap(page: Page, text: string, maxW: number, pt: number, weight: FontWeight): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ").filter(Boolean)) {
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
function splitInTwo(page: Page, text: string, pt: number, weight: FontWeight) {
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

function shrinkToFit(
  page: Page,
  text: string,
  maxW: number,
  maxPt: number,
  minPt: number,
  weight: FontWeight,
) {
  for (let pt = maxPt; pt >= minPt; pt -= 0.5) {
    if (page.measure(text, pt, weight) <= maxW) return pt;
  }
  return minPt;
}

function fitName(page: Page, text: string, L: TemplateLayout["name"]) {
  for (let pt = L.maxPt; pt >= L.minPt; pt -= 1) {
    if (page.measure(text, pt, 700) <= L.maxW) return { pt, lines: [text] };
  }
  for (let pt = L.minPt; pt >= L.floorPt; pt -= 1) {
    const split = splitInTwo(page, text, pt, 700);
    if (split.w <= L.maxW) return { pt, lines: split.lines };
  }
  return { pt: L.floorPt, lines: splitInTwo(page, text, L.floorPt, 700).lines };
}

function fitBody(page: Page, text: string, L: TemplateLayout["body"]) {
  for (const step of L.steps) {
    const lines = wrap(page, text, L.maxW, step.pt, 400);
    if (lines.length <= step.maxLines) return { ...step, lines };
  }
  const last = L.steps[L.steps.length - 1] ?? { pt: 9, lead: 13, maxLines: 6 };
  return { ...last, lines: wrap(page, text, L.maxW, last.pt, 400) };
}

/** Linhas de base de um bloco com entrelinha leadPt numa caixa [top, top + h]. */
function baselines(
  n: number,
  leadPt: number,
  pt: number,
  top: number,
  h: number,
  valign: "middle" | "top",
) {
  const lead = leadPt * PT;
  const blockTop = valign === "top" ? top : top + (h - n * lead) / 2;
  return Array.from({ length: n }, (_, i) => blockTop + i * lead + lead / 2 + (CAP / 2) * pt * PT);
}

// ---------------------------------------------------------------- faixa desenhada

const BELT_INFO = new Map(BELTS.map((b) => [b.value, b]));

/** Faixa: corpo, tarja (faixas de duas cores), ponteira e os graus em listras brancas. */
function drawBelt(
  page: Page,
  x: number,
  y: number,
  w: number,
  h: number,
  belt: BeltColor,
  degree: number,
) {
  const info = BELT_INFO.get(belt);
  const [main, stripe] = info?.colors ?? ["#FFFFFF"];
  const red = belt === "red" || belt === "red_black" || belt === "red_white";
  page.rect(x, y, w, h, { fill: main });
  const px = x + w * 0.7;
  const pw = w * 0.22;
  if (stripe) page.rect(x, y + h / 3, red ? w : px - x, h / 3, { fill: stripe });
  if (!red) {
    page.rect(px, y, pw, h, { fill: belt === "black" ? COLORS.red : "#111111" });
    const tw = w * 0.018;
    const gap = w * 0.014;
    for (let i = 0; i < degree; i++) {
      const tx = px + pw - w * 0.015 - tw - i * (tw + gap);
      page.rect(tx, y, tw, h, { fill: "#FFFFFF" });
    }
  }
  page.rect(x, y, w, h, { stroke: COLORS.tinta, strokePt: 0.75 });
}

// ---------------------------------------------------------------- assinaturas

type Signature = { name: string; lines: string[] };

function drawSignatures(page: Page, L: SignaturesLayout, signatures: Signature[]) {
  const count = Math.min(signatures.length, 3) as 0 | 1 | 2 | 3;
  if (count === 0) return;
  const anchors = L.anchors[count];
  signatures.slice(0, 3).forEach((sig, i) => {
    const ax = anchors[i] ?? 0;
    const x0 = L.anchorIs === "center" ? ax - L.slotW / 2 : ax;
    const anchor = L.anchorIs === "center" ? "middle" : "start";
    page.line(x0, L.lineY, x0 + L.slotW, L.lineY, COLORS.tinta, L.strokePt);
    let y = L.lineY + 5;
    let namePt = 9.5;
    let nameLines = [sig.name];
    if (page.measure(sig.name, 9.5, 600) > L.slotW) {
      namePt = 8.5;
      nameLines = wrap(page, sig.name, L.slotW, 8.5, 600).slice(0, 2);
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

// ---------------------------------------------------------------- marca de cancelado

function drawRevokedStamp(page: Page, doc: Doc) {
  const cx = PAGE_W / 2;
  const cy = PAGE_H / 2;
  const label = "CANCELADO";
  const pt = 72;
  doc.save();
  doc.rotate(-24, { origin: [cx, cy] });
  doc.fillOpacity(0.85).strokeOpacity(0.85);
  const w = page.measure(label, pt, 700);
  const boxH = pt * PT * 1.1;
  page.rect(cx - w / 2 - 8, cy - boxH / 2, w + 16, boxH, { stroke: COLORS.red, strokePt: 4 });
  page.text(cx, cy + (CAP / 2) * pt * PT, label, pt, 700, COLORS.red, "middle");
  doc.restore();
}

// ---------------------------------------------------------------- um certificado

function logoDataUri(logo: Uint8Array | null): string | null {
  if (!logo || logo.length < 8) return null;
  const isPng = logo[0] === 0x89 && logo[1] === 0x50 && logo[2] === 0x4e && logo[3] === 0x47;
  const isJpeg = logo[0] === 0xff && logo[1] === 0xd8;
  if (!isPng && !isJpeg) return null;
  return `data:image/${isPng ? "png" : "jpeg"};base64,${Buffer.from(logo).toString("base64")}`;
}

function drawCertificate(doc: Doc, item: CertificateRenderItem, logo: string | null) {
  const s = item.snapshot;
  const template = TEMPLATES[s.template_key] ?? TEMPLATES.classic;
  const L = template.layout;
  const page = new Page(doc);
  const accent = /^#[0-9A-Fa-f]{6}$/.test(s.accent_color)
    ? s.accent_color.toUpperCase()
    : "#1D4ED8";
  const accentText = accentTextColor(accent);
  const colorOf = (c: TextColor) => (c === "accent" ? accentText : COLORS[c]);
  const cx = L.cx;
  const tx = L.align === "center" ? cx : L.x;
  const anchor = L.align === "center" ? "middle" : "start";
  const degree = Math.max(0, s.degree ?? 0);

  doc.save();
  doc.scale(MM);
  page.rect(0, 0, PAGE_W, PAGE_H, { fill: "#FFFFFF" });
  template.drawOrnaments(page, accent);

  // logo e academia
  if (logo) {
    const x =
      L.logo.align === "right" ? (L.logo.right ?? PAGE_W) - L.logo.maxW : cx - L.logo.maxW / 2;
    page.image(logo, { x, y: L.logo.top, w: L.logo.maxW, h: L.logo.maxH }, L.logo.align);
  }
  const academyName = clean(s.academy_name);
  const A = L.academy;
  const academyPt = shrinkToFit(page, academyName, L.title.maxW, A.pt, 7, A.weight);
  page.text(
    tx,
    logo ? A.yWithLogo : A.yNoLogo,
    academyName,
    academyPt,
    A.weight,
    colorOf(A.color),
    anchor,
  );

  // título
  const title = clean(s.title);
  const T = L.title;
  page.text(
    tx,
    T.y,
    title,
    shrinkToFit(page, title, T.maxW, T.maxPt, T.minPt, T.weight),
    T.weight,
    COLORS.tinta,
    anchor,
  );
  template.drawAfterTitle?.(page, accent);

  // nome do aluno
  const studentName = clean(s.student_name);
  const N = L.name;
  const name = fitName(page, studentName, N);
  baselines(name.lines.length, name.pt * N.lead, name.pt, N.top, N.h, "middle").forEach((y, i) =>
    page.text(tx, y, name.lines[i] ?? "", name.pt, 700, COLORS.tinta, anchor),
  );

  // faixa conferida
  const conferred = `conferida a ${beltPhrase(s.belt_color, degree)}`;
  if (L.beltRow) {
    const B = L.beltRow;
    const total = B.beltW + B.gap + page.measure(conferred, B.pt, B.weight);
    const x0 = L.align === "center" ? cx - total / 2 : L.x;
    drawBelt(page, x0, B.cy - B.beltH / 2, B.beltW, B.beltH, s.belt_color, degree);
    page.text(
      x0 + B.beltW + B.gap,
      B.cy + (CAP / 2) * B.pt * PT,
      conferred,
      B.pt,
      B.weight,
      COLORS.tinta,
    );
  } else if (L.beltStacked) {
    const B = L.beltStacked;
    drawBelt(page, cx - B.w / 2, B.y, B.w, B.h, s.belt_color, degree);
    page.text(cx, B.textY, conferred, B.pt, B.weight, COLORS.tinta, "middle");
  }

  // texto do modelo
  const Bo = L.body;
  const body = fitBody(page, clean(fillBody(s.body, { ...s, student_name: studentName })), Bo);
  baselines(body.lines.length, body.lead, body.pt, Bo.top, Bo.h, Bo.valign).forEach((y, i) =>
    page.text(tx, y, body.lines[i] ?? "", body.pt, 400, colorOf(Bo.color), anchor),
  );

  // linhagem (opcional)
  const lineage = s.lineage_line ? clean(s.lineage_line) : "";
  if (lineage) {
    const Li = L.lineage;
    const pt = shrinkToFit(page, lineage, Li.maxW, Li.maxPt, Li.minPt, Li.weight);
    page.text(tx, Li.y, lineage, pt, Li.weight, colorOf(Li.color), anchor);
  }

  // cidade e data
  const city = s.academy_city ? clean(s.academy_city) : "";
  const place = city ? `${city}, ${dateLong(s.graduated_on)}` : dateLong(s.graduated_on);
  const placePt = shrinkToFit(page, place, L.title.maxW, L.place.pt, 8, 400);
  page.text(tx, L.place.y, place, placePt, 400, COLORS.tinta, anchor);

  // assinaturas: a principal (quem aprovou) é sempre a primeira
  const signatures: Signature[] = [];
  if (s.approver_name && clean(s.approver_name)) {
    signatures.push({
      name: clean(s.approver_name),
      lines: [
        ...(s.approver_belt ? [beltTitle(s.approver_belt, s.approver_degree)] : []),
        "Aprovou a graduação",
      ],
    });
  }
  for (const extra of s.extra_signatures ?? []) {
    if (clean(extra.name))
      signatures.push({ name: clean(extra.name), lines: [clean(extra.role)].filter(Boolean) });
  }
  drawSignatures(page, L.signatures, signatures);

  // rodapé
  if (L.hairline) {
    const H = L.hairline;
    page.line(H.x1, H.y, H.x2, H.y, COLORS.borda, H.strokePt);
  }
  const F = L.footer;
  page.text(F.left, F.y, `Certificado nº ${s.number}`, F.pt, 400, COLORS.cinza);
  page.text(
    F.center,
    F.y,
    `Emitido em ${dateLong(s.issued_on)}`,
    F.pt,
    400,
    COLORS.cinza,
    F.centerAnchor,
  );
  page.text(F.right, F.y, "Gerado pelo BeltFlow", F.pt, 400, COLORS.cinza, "end");

  if (item.revoked) drawRevokedStamp(page, doc);
  doc.restore();
}

// ---------------------------------------------------------------- documento

/** Resumo estável dos itens: entra no /Info e, por ele, no /ID do arquivo. */
function digest(items: readonly CertificateRenderItem[]): string {
  const hash = createHash("sha256");
  for (const item of items) {
    const s = item.snapshot;
    const keys = Object.keys(s).sort() as (keyof CertificateSnapshot)[];
    hash.update(JSON.stringify(keys.map((k) => [k, s[k]])));
    hash.update(item.revoked ? "1" : "0");
    hash.update(item.logo ? createHash("sha256").update(item.logo).digest("hex") : "-");
  }
  return hash.digest("hex");
}

/** Meia-noite UTC da data AAAA-MM-DD (o PDF guarda datas em UTC). */
function utcDate(isoDate: string): Date {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new RangeError(`invalid date: ${isoDate}`);
  return date;
}

/**
 * Gera um PDF com uma página A4 deitada por certificado. Lança CertificateGlyphError se algum
 * caractere não existir na fonte (nada é gerado).
 */
export async function renderCertificatesPdf(items: CertificateRenderItem[]): Promise<Uint8Array> {
  const first = items[0];
  if (!first) throw new RangeError("renderCertificatesPdf: no items");

  // Confere tudo antes de desenhar a primeira página.
  for (const { snapshot: s } of items) {
    const texts = [
      s.student_name,
      s.academy_name,
      s.title,
      s.body,
      s.lineage_line ?? "",
      s.academy_city ?? "",
    ];
    texts.push(
      s.approver_name ?? "",
      ...(s.extra_signatures ?? []).flatMap((e) => [e.name, e.role]),
    );
    const missing = [
      ...new Set(texts.flatMap((t) => [...missingGlyphs(t, 400), ...missingGlyphs(t, 700)])),
    ];
    if (missing.length) throw new CertificateGlyphError(missing);
  }

  const issued = items.map((i) => i.snapshot.issued_on).sort();
  const date = utcDate(issued[issued.length - 1] ?? first.snapshot.issued_on);
  const single = items.length === 1;

  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 0,
    autoFirstPage: false,
    font: fontPath(400),
    lang: "pt-BR",
    displayTitle: true,
    info: {
      Title: single ? `Certificado ${first.snapshot.number}` : `Certificados (${items.length})`,
      Author: clean(first.snapshot.academy_name),
      Subject: "Certificado de graduação",
      Keywords: digest(items),
      Creator: "BeltFlow",
      Producer: "BeltFlow",
      CreationDate: date,
      ModDate: date,
    },
  });
  for (const weight of [400, 600, 700] as const)
    doc.registerFont(FONT_NAMES[weight], fontPath(weight));

  const chunks: Uint8Array[] = [];
  const done = new Promise<void>((resolve, reject) => {
    doc.on("data", (chunk: Uint8Array) => chunks.push(chunk));
    doc.on("end", () => resolve());
    doc.on("error", reject);
  });

  const logos = new Map<Uint8Array, string | null>();
  for (const item of items) {
    if (item.logo && !logos.has(item.logo)) logos.set(item.logo, logoDataUri(item.logo));
    doc.addPage({ size: "A4", layout: "landscape", margin: 0 });
    drawCertificate(doc, item, item.logo ? (logos.get(item.logo) ?? null) : null);
  }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}
