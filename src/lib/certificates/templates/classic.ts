import type { TemplateDefinition } from "@/lib/certificates/templates/types";

// Modelo "Clássico": moldura dupla na cor de destaque, cantos com quadrado e arco, tudo centralizado
// (docs/design/certificado/layouts.js, chave classic).

const FRAME = {
  outer: { x: 10, y: 10, w: 277, h: 190, strokePt: 1.5 },
  inner: { x: 13.5, y: 13.5, w: 270, h: 183, strokePt: 0.5 },
  cornerSquare: 3.5,
  cornerArcR: 9,
  cornerArcStrokePt: 0.5,
} as const;

const DIVIDER = { y: 66.5, halfGap: 3, lineLen: 27, strokePt: 0.6, diamond: 1.8 } as const;

const CX = 148.5;

export const classic: TemplateDefinition = {
  layout: {
    align: "center",
    cx: CX,
    x: CX,
    logo: { top: 22, maxW: 40, maxH: 16, align: "center" },
    academy: { yWithLogo: 45, yNoLogo: 31, pt: 10, weight: 600, color: "accent" },
    title: { y: 60, maxPt: 26, minPt: 16, weight: 700, maxW: 230 },
    name: { top: 72, h: 20, maxPt: 34, minPt: 22, floorPt: 16, maxW: 240, lead: 1.18 },
    beltRow: { cy: 100.5, beltW: 40, beltH: 6, gap: 4, pt: 13, weight: 600 },
    body: {
      top: 108,
      h: 26,
      maxW: 215,
      valign: "middle",
      color: "cinza",
      steps: [
        { pt: 12, lead: 17, maxLines: 4 },
        { pt: 10.5, lead: 15, maxLines: 5 },
        { pt: 9.5, lead: 13.5, maxLines: 6 },
      ],
    },
    lineage: { y: 141.5, maxPt: 9.5, minPt: 8, weight: 600, maxW: 230, color: "accent" },
    place: { y: 148.5, pt: 11 },
    signatures: {
      lineY: 172,
      slotW: 62,
      strokePt: 0.6,
      anchors: { 1: [148.5], 2: [103.5, 193.5], 3: [70.5, 148.5, 226.5] },
      anchorIs: "center",
    },
    footer: { y: 191.5, pt: 7.5, left: 22, center: 148.5, centerAnchor: "middle", right: 275 },
  },

  drawOrnaments(canvas, accent) {
    const { outer, inner, cornerSquare: sq, cornerArcR: r } = FRAME;
    canvas.rect(outer.x, outer.y, outer.w, outer.h, { stroke: accent, strokePt: outer.strokePt });
    canvas.rect(inner.x, inner.y, inner.w, inner.h, { stroke: accent, strokePt: inner.strokePt });
    for (const x of [outer.x, outer.x + outer.w - sq]) {
      for (const y of [outer.y, outer.y + outer.h - sq])
        canvas.rect(x, y, sq, sq, { fill: accent });
    }
    const xs = [inner.x, inner.x + inner.w];
    const ys = [inner.y, inner.y + inner.h];
    for (const x of xs) {
      for (const y of ys) {
        const sx = x === xs[0] ? 1 : -1;
        const sy = y === ys[0] ? 1 : -1;
        const sweep = sx * sy > 0 ? 1 : 0;
        canvas.path(`M ${x + sx * r} ${y} A ${r} ${r} 0 0 ${sweep} ${x} ${y + sy * r}`, {
          stroke: accent,
          strokePt: FRAME.cornerArcStrokePt,
        });
      }
    }
  },

  drawAfterTitle(canvas, accent) {
    const { y, halfGap, lineLen, strokePt, diamond: s } = DIVIDER;
    canvas.line(CX - halfGap - lineLen, y, CX - halfGap, y, accent, strokePt);
    canvas.line(CX + halfGap, y, CX + halfGap + lineLen, y, accent, strokePt);
    canvas.path(`M ${CX} ${y - s} L ${CX + s} ${y} L ${CX} ${y + s} L ${CX - s} ${y} Z`, {
      fill: accent,
    });
  },
};
