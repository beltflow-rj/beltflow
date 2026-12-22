// Tipos de brand/scripts/export-png.mjs, para o teste em TypeScript.

export type PngItem = {
  file: string;
  svg: string;
  width?: number;
  height?: number;
  background?: string;
};

export const PLAN: PngItem[];
export const ICO: { file: string; svg: string; sizes: number[] };
export function render(item: Omit<PngItem, "file">): Promise<Buffer>;
export function buildIco(entries: { size: number; png: Buffer }[]): Buffer;
export function readIco(ico: Buffer): { size: number; png: Buffer }[];
export function difference(a: Buffer, b: Buffer): Promise<number>;
export function checkAll(): Promise<{ file: string; difference: number }[]>;
