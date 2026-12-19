import type { TemplateDefinition } from "@/lib/certificates/templates/types";

// Modelo "Minimalista": sem moldura, um traço fino na cor de destaque sob a academia, faixa sozinha
// e "conferida a ..." embaixo (docs/design/certificado/layouts.js, chave minimal).

const RULE = { x1: 138.5, x2: 158.5, y: 44.5, strokePt: 1 } as const;
const CX = 148.5;

export const minimal: TemplateDefinition = {
  layout: {
    align: "center",
    cx: CX,
    x: CX,
    logo: { top: 18, maxW: 36, maxH: 14, align: "center" },
    academy: { yWithLogo: 39, yNoLogo: 31, pt: 9.5, weight: 400, color: "cinza" },
    title: { y: 57, maxPt: 20, minPt: 14, weight: 600, maxW: 220 },
    name: { top: 64, h: 22, maxPt: 34, minPt: 22, floorPt: 16, maxW: 230, lead: 1.18 },
    beltStacked: { y: 92, w: 56, h: 6, textY: 107, pt: 12, weight: 400 },
    body: {
      top: 112,
      h: 26,
      maxW: 200,
      valign: "middle",
      color: "cinza",
      steps: [
        { pt: 11, lead: 16, maxLines: 4 },
        { pt: 10, lead: 14.5, maxLines: 5 },
        { pt: 9, lead: 13, maxLines: 6 },
      ],
    },
    lineage: { y: 145, maxPt: 9, minPt: 8, weight: 400, maxW: 230, color: "accent" },
    place: { y: 151.5, pt: 10.5 },
    signatures: {
      lineY: 174,
      slotW: 60,
      strokePt: 0.5,
      anchors: { 1: [148.5], 2: [108.5, 188.5], 3: [78.5, 148.5, 218.5] },
      anchorIs: "center",
    },
    hairline: { x1: 30, x2: 267, y: 189, strokePt: 0.4 },
    footer: { y: 195, pt: 7, left: 30, center: 148.5, centerAnchor: "middle", right: 267 },
  },

  drawOrnaments(canvas, accent) {
    canvas.line(RULE.x1, RULE.y, RULE.x2, RULE.y, accent, RULE.strokePt);
  },
};
