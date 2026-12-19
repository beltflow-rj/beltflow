// Geometria dos modelos do certificado (A4 deitado, 297 x 210 mm). As medidas vêm das maquetes da
// frente DESIGN (docs/design/certificado/layouts.js e LAYOUT_SPEC.md). Origem no canto superior
// esquerdo, y para baixo, tudo em mm; tamanhos de fonte e espessuras de linha em pt. O "y" de um
// texto é sempre a linha de base.

export type FontWeight = 400 | 600 | 700;
export type TextColor = "accent" | "tinta" | "cinza";

/** Um degrau do texto editável: tamanho, entrelinha (pt) e quantas linhas cabem. */
export type BodyStep = { pt: number; lead: number; maxLines: number };

export type SignaturesLayout = {
  lineY: number;
  slotW: number;
  strokePt: number;
  /** Posição de cada assinatura conforme o total (1, 2 ou 3). */
  anchors: { 1: readonly number[]; 2: readonly number[]; 3: readonly number[] };
  anchorIs: "center" | "left";
};

export type TemplateLayout = {
  align: "center" | "left";
  /** Centro horizontal (modelos centralizados). */
  cx: number;
  /** Margem esquerda do texto (modelos alinhados à esquerda). */
  x: number;
  logo: { top: number; maxW: number; maxH: number; align: "center" | "right"; right?: number };
  academy: { yWithLogo: number; yNoLogo: number; pt: number; weight: FontWeight; color: TextColor };
  title: { y: number; maxPt: number; minPt: number; weight: FontWeight; maxW: number };
  name: {
    top: number;
    h: number;
    maxPt: number;
    minPt: number;
    floorPt: number;
    maxW: number;
    lead: number;
  };
  /** Faixa ao lado de "conferida a ..." (clássico e moderno). */
  beltRow?: {
    cy: number;
    beltW: number;
    beltH: number;
    gap: number;
    pt: number;
    weight: FontWeight;
  };
  /** Faixa sozinha e "conferida a ..." embaixo (minimalista). */
  beltStacked?: { y: number; w: number; h: number; textY: number; pt: number; weight: FontWeight };
  body: {
    top: number;
    h: number;
    maxW: number;
    valign: "middle" | "top";
    color: TextColor;
    steps: readonly BodyStep[];
  };
  lineage: {
    y: number;
    maxPt: number;
    minPt: number;
    weight: FontWeight;
    maxW: number;
    color: TextColor;
  };
  place: { y: number; pt: number };
  signatures: SignaturesLayout;
  hairline?: { x1: number; x2: number; y: number; strokePt: number };
  footer: {
    y: number;
    pt: number;
    left: number;
    center: number;
    centerAnchor: "middle" | "start";
    right: number;
  };
};

/** Primitivas de desenho em mm que os ornamentos de cada modelo usam. */
export type Canvas = {
  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    style: { fill?: string; stroke?: string; strokePt?: number },
  ): void;
  line(x1: number, y1: number, x2: number, y2: number, color: string, strokePt: number): void;
  /** Caminho no formato do atributo "d" do SVG, em mm. */
  path(d: string, style: { fill?: string; stroke?: string; strokePt?: number }): void;
};

export type TemplateDefinition = {
  layout: TemplateLayout;
  /** Molduras e barras, desenhadas antes do texto. */
  drawOrnaments(canvas: Canvas, accent: string): void;
  /** Enfeite logo abaixo do título (o losango do clássico). */
  drawAfterTitle?(canvas: Canvas, accent: string): void;
};
