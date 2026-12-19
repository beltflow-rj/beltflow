import type { Page } from "@/lib/certificates/templates/page";

// Geometria dos modelos do certificado (A4 deitado, 297 x 210 mm), conforme a especificação aprovada
// pelo fundador em docs/design/certificado/LAYOUT_SPEC.md (render_version 1) e a fonte única das
// maquetes, docs/design/certificado/layouts.js. Origem no canto superior esquerdo, y para baixo,
// tudo em mm; tamanhos de fonte e espessuras de linha em pt. O "y" de um texto é a linha de base.
//
// Para acrescentar um modelo: crie templates/<chave>.ts com o layout e os ornamentos, registre em
// templates/index.ts e acrescente a chave em TemplateKey (types.ts) e no CHECK do banco.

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
  /** "center": o número é o centro da vaga; "left": o início. */
  anchorIs: "center" | "left";
};

export type FooterLayout = {
  y: number;
  pt: number;
  left: number;
  center: number;
  centerAnchor: "middle" | "start";
  right: number;
};

export type TemplateLayout = {
  align: "center" | "left";
  /** Centro horizontal (modelos centralizados). */
  cx: number;
  /** Início do texto (modelos alinhados à esquerda). */
  x: number;
  logo: { top: number; maxW: number; maxH: number; align: "center" | "right"; right?: number };
  academy: {
    yWithLogo: number;
    yNoLogo: number;
    pt: number;
    weight: FontWeight;
    color: TextColor;
  };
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
  /** Faixa sozinha e "conferida a ..." embaixo (mínimo). */
  beltStacked?: {
    y: number;
    w: number;
    h: number;
    textY: number;
    pt: number;
    weight: FontWeight;
  };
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
  footer: FooterLayout;
};

export type TemplateDefinition = {
  /** Nome do modelo na tela de configurações. */
  label: string;
  layout: TemplateLayout;
  /** Molduras e barras, desenhadas antes do texto. */
  drawOrnaments(page: Page, accent: string): void;
  /** Enfeite logo abaixo do título (o losango do clássico). */
  drawAfterTitle?(page: Page, accent: string): void;
};
