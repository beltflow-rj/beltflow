import type { TemplateDefinition } from "@/lib/certificates/templates/types";

// Modelo "Moderno": barra vertical na cor de destaque à esquerda, texto alinhado à esquerda e logo
// no canto superior direito (docs/design/certificado/layouts.js, chave modern).

const BAR = { x: 10, y: 10, w: 12, h: 190 } as const;
const RULE = { x: 38, y: 48, w: 22, h: 1.2 } as const;
const X = 38;

export const modern: TemplateDefinition = {
  layout: {
    align: "left",
    cx: 148.5,
    x: X,
    logo: { top: 18, right: 277, maxW: 44, maxH: 20, align: "right" },
    academy: { yWithLogo: 24, yNoLogo: 24, pt: 10, weight: 600, color: "accent" },
    title: { y: 42, maxPt: 28, minPt: 16, weight: 700, maxW: 190 },
    name: { top: 58, h: 22, maxPt: 38, minPt: 24, floorPt: 16, maxW: 239, lead: 1.15 },
    beltRow: { cy: 88, beltW: 56, beltH: 7, gap: 5, pt: 14, weight: 600 },
    body: {
      top: 98,
      h: 28,
      maxW: 200,
      valign: "top",
      color: "cinza",
      steps: [
        { pt: 12, lead: 17, maxLines: 4 },
        { pt: 10.5, lead: 15, maxLines: 5 },
        { pt: 9.5, lead: 13.5, maxLines: 6 },
      ],
    },
    lineage: { y: 134, maxPt: 9.5, minPt: 8, weight: 600, maxW: 239, color: "accent" },
    place: { y: 141, pt: 11 },
    signatures: {
      lineY: 170,
      slotW: 64,
      strokePt: 0.6,
      anchors: { 1: [38], 2: [38, 114], 3: [38, 114, 190] },
      anchorIs: "left",
    },
    hairline: { x1: 38, x2: 277, y: 188, strokePt: 0.5 },
    footer: { y: 194, pt: 7.5, left: 38, center: 120, centerAnchor: "start", right: 277 },
  },

  drawOrnaments(canvas, accent) {
    canvas.rect(BAR.x, BAR.y, BAR.w, BAR.h, { fill: accent });
    canvas.rect(RULE.x, RULE.y, RULE.w, RULE.h, { fill: accent });
  },
};
