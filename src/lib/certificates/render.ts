import { createHash } from "node:crypto";

import PDFDocument from "pdfkit";

import { isSafeLogoImage, readLogoImageInfo } from "@/lib/certificates/logo-image";
import { templateFor } from "@/lib/certificates/templates";
import {
  CertificateGlyphError,
  FONT_NAMES,
  FONT_WEIGHTS,
  fontPath,
  missingGlyphs,
  MM,
  Page,
  PAGE_H,
  PAGE_W,
  PT,
} from "@/lib/certificates/templates/page";
import { clean, HALF_CAP } from "@/lib/certificates/templates/primitives";
import { drawStandardCertificate } from "@/lib/certificates/templates/standard";
import type { CertificateRenderItem, CertificateSnapshot } from "@/lib/certificates/types";

// Renderizador do certificado em PDF (Sprint 06a). Gera o PDF na hora a partir do snapshot, sem
// arquivo guardado (CONTRACT_06A, seção 1, regra 7): uma página A4 deitada por item, com a Manrope
// estática embutida e recortada, no desenho da LAYOUT_SPEC.md. Os bytes são estáveis: datas, /ID e
// Producer saem do snapshot, então o mesmo snapshot na mesma RENDER_VERSION gera o mesmo sha256.
// Só roda no Node (lê as fontes do disco; as rotas declaram runtime = "nodejs").

export { CertificateGlyphError } from "@/lib/certificates/templates/page";
export { CertificateLayoutError } from "@/lib/certificates/templates/primitives";

/** Marca do cancelado (LAYOUT_SPEC, seção 11): Bold 72, #B42318 a 25%, girada 30° no centro. */
function drawRevokedStamp(page: Page): void {
  const cx = PAGE_W / 2;
  const cy = PAGE_H / 2;
  page.doc.save();
  page.doc.rotate(-30, { origin: [cx, cy] });
  page.doc.fillOpacity(0.25);
  page.text(cx, cy + HALF_CAP * 72 * PT, "CANCELADO", 72, 700, "#B42318", "middle");
  page.doc.restore();
}

/**
 * Logo como data URI (o pdfkit embute uma vez só o mesmo texto). Só PNG e JPEG legíveis, sem
 * entrelaçamento e dentro do teto de pixels: o pdfkit decodifica a imagem inteira de forma
 * síncrona, e um logo gravado direto no Storage não passou pela conferência do envio. Fora disso,
 * o certificado sai sem logo (em vez de travar o servidor).
 */
function logoDataUri(logo: Uint8Array | null): string | null {
  if (!logo || logo.length < 8) return null;
  const info = readLogoImageInfo(logo);
  if (!isSafeLogoImage(info)) return null;
  const subtype = info.type === "image/png" ? "png" : "jpeg";
  return `data:image/${subtype};base64,${Buffer.from(logo).toString("base64")}`;
}

/** Resumo estável dos itens: entra no /Info (Keywords) e, por ele, no /ID do arquivo. */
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || Number.isNaN(date.getTime())) {
    throw new RangeError(`invalid date: ${isoDate}`);
  }
  return date;
}

/** Todo texto variável do snapshot, para conferir os glifos antes de desenhar. */
function snapshotTexts(s: CertificateSnapshot): string[] {
  return [
    s.student_name,
    s.academy_name,
    s.academy_city ?? "",
    s.title,
    s.body,
    s.lineage_line ?? "",
    s.approver_name ?? "",
    ...(s.extra_signatures ?? []).flatMap((e) => [e.name, e.role]),
  ];
}

/**
 * Gera um PDF com uma página A4 deitada por certificado. Lança CertificateGlyphError se algum
 * caractere não existir na fonte e CertificateLayoutError se um texto não couber no papel (nada é
 * gerado nos dois casos).
 */
export async function renderCertificatesPdf(items: CertificateRenderItem[]): Promise<Uint8Array> {
  const first = items[0];
  if (!first) throw new RangeError("renderCertificatesPdf: no items");

  for (const { snapshot } of items) {
    const missing = new Set<string>();
    for (const text of snapshotTexts(snapshot)) {
      for (const weight of FONT_WEIGHTS) missingGlyphs(text, weight).forEach((c) => missing.add(c));
    }
    if (missing.size) throw new CertificateGlyphError([...missing]);
  }

  const lastIssued = items.map((i) => i.snapshot.issued_on).sort()[items.length - 1];
  const date = utcDate(lastIssued ?? first.snapshot.issued_on);

  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 0,
    autoFirstPage: false,
    // A fonte inicial é a própria Manrope: nenhuma fonte padrão do PDF é carregada.
    font: fontPath(400),
    lang: "pt-BR",
    displayTitle: true,
    info: {
      Title:
        items.length === 1
          ? `Certificado ${first.snapshot.number}`
          : `Certificados (${items.length})`,
      Author: clean(first.snapshot.academy_name),
      Subject: "Certificado de graduação",
      Keywords: digest(items),
      Creator: "BeltFlow",
      Producer: "BeltFlow",
      CreationDate: date,
      ModDate: date,
    },
  });
  for (const weight of FONT_WEIGHTS) doc.registerFont(FONT_NAMES[weight], fontPath(weight));

  const chunks: Uint8Array[] = [];
  const done = new Promise<void>((resolve, reject) => {
    doc.on("data", (chunk: Uint8Array) => chunks.push(chunk));
    doc.on("end", () => resolve());
    doc.on("error", reject);
  });

  const logos = new Map<Uint8Array, string | null>();
  const page = new Page(doc);
  for (const item of items) {
    if (item.logo && !logos.has(item.logo)) logos.set(item.logo, logoDataUri(item.logo));
    const logo = item.logo ? (logos.get(item.logo) ?? null) : null;
    doc.addPage({ size: "A4", layout: "landscape", margin: 0 });
    doc.save();
    doc.scale(MM);
    drawStandardCertificate(page, templateFor(item.snapshot.template_key), item.snapshot, logo);
    if (item.revoked) drawRevokedStamp(page);
    doc.restore();
  }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}
