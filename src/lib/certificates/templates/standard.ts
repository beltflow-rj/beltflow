import { PT, type Page } from "@/lib/certificates/templates/page";
import {
  accentTextColor,
  baselines,
  clean,
  COLORS,
  drawBelt,
  drawFooter,
  drawLogo,
  drawSignatures,
  fitBody,
  fitName,
  HALF_CAP,
  shrinkToFit,
  type Signature,
} from "@/lib/certificates/templates/primitives";
import type { TemplateDefinition, TextColor } from "@/lib/certificates/templates/types";
import { beltPhrase, beltTitle, dateLong, fillBody } from "@/lib/certificates/text";
import type { CertificateSnapshot } from "@/lib/certificates/types";

// A estrutura comum dos modelos (LAYOUT_SPEC, seção 3): academia, título, nome, faixa conferida,
// texto, linhagem, cidade e data, assinaturas e rodapé. Cada modelo só muda a geometria e os
// ornamentos; um modelo com outra estrutura pode trazer o próprio desenho no futuro.

const DEFAULT_ACCENT = "#1B3A6B";

export function drawStandardCertificate(
  page: Page,
  template: TemplateDefinition,
  s: CertificateSnapshot,
  logo: string | null,
): void {
  const L = template.layout;
  const accent = /^#[0-9A-Fa-f]{6}$/.test(s.accent_color)
    ? s.accent_color.toUpperCase()
    : DEFAULT_ACCENT;
  const accentText = accentTextColor(accent);
  const colorOf = (c: TextColor) => (c === "accent" ? accentText : COLORS[c]);
  const cx = L.cx;
  const tx = L.align === "center" ? cx : L.x;
  const anchor = L.align === "center" ? "middle" : "start";
  const degree = Math.max(0, s.degree ?? 0);

  template.drawOrnaments(page, accent);

  // logo e academia
  if (logo) drawLogo(page, L.logo, cx, logo);
  const academy = clean(s.academy_name);
  const A = L.academy;
  // Encolhe só se passar da largura do título (os limites do banco não chegam lá).
  const academyPt = shrinkToFit(page, academy, L.title.maxW, A.pt, 7, A.weight);
  page.text(
    tx,
    logo ? A.yWithLogo : A.yNoLogo,
    academy,
    academyPt,
    A.weight,
    colorOf(A.color),
    anchor,
  );

  // título
  const title = clean(s.title);
  const T = L.title;
  const titlePt = shrinkToFit(page, title, T.maxW, T.maxPt, T.minPt, T.weight);
  page.text(tx, T.y, title, titlePt, T.weight, COLORS.tinta, anchor);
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
    const baseline = B.cy + HALF_CAP * B.pt * PT;
    page.text(x0 + B.beltW + B.gap, baseline, conferred, B.pt, B.weight, COLORS.tinta);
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
  const approver = s.approver_name ? clean(s.approver_name) : "";
  if (approver) {
    signatures.push({
      name: approver,
      lines: [
        ...(s.approver_belt ? [beltTitle(s.approver_belt, s.approver_degree)] : []),
        "Aprovou a graduação",
      ],
    });
  }
  for (const extra of s.extra_signatures ?? []) {
    const extraName = clean(extra.name);
    if (extraName) signatures.push({ name: extraName, lines: [clean(extra.role)].filter(Boolean) });
  }
  drawSignatures(page, L.signatures, signatures);

  // rodapé
  if (L.hairline) {
    const H = L.hairline;
    page.line(H.x1, H.y, H.x2, H.y, COLORS.borda, H.strokePt);
  }
  drawFooter(page, L.footer, [
    `Certificado nº ${s.number}`,
    `Emitido em ${dateLong(s.issued_on)}`,
    "Gerado pelo BeltFlow",
  ]);
}
