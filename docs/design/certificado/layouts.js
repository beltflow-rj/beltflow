/*
 * Geometria dos 3 modelos de certificado (A4 deitado, 297 x 210 mm).
 * Fonte única das medidas usadas nas maquetes; o LAYOUT_SPEC.md repete estes números.
 * Origem no canto superior esquerdo, y para baixo, tudo em mm; tamanhos de fonte em pt.
 * "y" de texto é sempre a linha de base.
 */
window.CERT_LAYOUTS = {
  classic: {
    align: "center",
    cx: 148.5,
    frame: {
      outer: { x: 10, y: 10, w: 277, h: 190, strokePt: 1.5 },
      inner: { x: 13.5, y: 13.5, w: 270, h: 183, strokePt: 0.5 },
      cornerSquare: 3.5, // quadrado cheio entre as duas molduras, nos 4 cantos
      cornerArcR: 9, // quarto de círculo, centro no canto da moldura interna
      cornerArcStrokePt: 0.5,
    },
    logo: { top: 22, maxW: 40, maxH: 16, align: "center" },
    academy: { yWithLogo: 45, yNoLogo: 38, pt: 10, weight: 600, color: "accent" },
    title: { y: 60, maxPt: 26, minPt: 16, weight: 700, maxW: 230 },
    divider: { y: 66.5, halfGap: 3, lineLen: 27, strokePt: 0.6, diamond: 1.8 },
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
      lineY: 170,
      slotW: 62,
      strokePt: 0.6,
      anchors: { 1: [148.5], 2: [103.5, 193.5], 3: [70.5, 148.5, 226.5] },
      anchorIs: "center",
    },
    footer: { y: 191.5, pt: 7.5, left: 25, center: 148.5, right: 272 },
  },

  modern: {
    align: "left",
    x: 38,
    bar: { x: 10, y: 10, w: 12, h: 190 },
    logo: { top: 18, right: 277, maxW: 44, maxH: 20, align: "right" },
    academy: { yWithLogo: 24, yNoLogo: 24, pt: 10, weight: 600, color: "accent" },
    title: { y: 42, maxPt: 28, minPt: 16, weight: 700, maxW: 190 },
    rule: { x: 38, y: 48, w: 22, h: 1.2 },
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
      lineY: 168,
      slotW: 64,
      strokePt: 0.6,
      anchors: { 1: [38], 2: [38, 114], 3: [38, 114, 190] },
      anchorIs: "left",
    },
    hairline: { x1: 38, x2: 277, y: 188.5, strokePt: 0.5 },
    footer: { y: 194.5, pt: 7.5, left: 38, center: 120, centerAnchor: "start", right: 277 },
  },

  minimal: {
    align: "center",
    cx: 148.5,
    logo: { top: 18, maxW: 36, maxH: 14, align: "center" },
    academy: { yWithLogo: 39, yNoLogo: 36, pt: 9.5, weight: 400, color: "cinza" },
    rule: { x1: 138.5, x2: 158.5, y: 44.5, strokePt: 1 },
    title: { y: 57, maxPt: 20, minPt: 14, weight: 600, maxW: 220 },
    name: { top: 64, h: 22, maxPt: 34, minPt: 22, floorPt: 16, maxW: 230, lead: 1.18 },
    belt: { y: 92, w: 56, h: 6 },
    conferred: { y: 107, pt: 12, weight: 400 },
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
      lineY: 170,
      slotW: 60,
      strokePt: 0.5,
      anchors: { 1: [148.5], 2: [108.5, 188.5], 3: [78.5, 148.5, 218.5] },
      anchorIs: "center",
    },
    hairline: { x1: 30, x2: 267, y: 190, strokePt: 0.4 },
    footer: { y: 196, pt: 7, left: 30, center: 148.5, right: 267 },
  },
};
