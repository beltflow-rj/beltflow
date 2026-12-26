import "server-only";

import sharp from "sharp";

import type { AppIconFile } from "@/lib/app-look/domain";
import { readLogoImageInfo } from "@/lib/certificates/logo-image";

// Sprint 20a — os ícones do aplicativo a partir do logo. Os cuidados do logo do site (src/features/site/logo.ts): o tipo
// vem dos bytes, nunca do nome nem do que o navegador diz; sem SVG, que pode carregar script; teto de pixels; e a imagem
// é redesenhada aqui, sem metadados, antes de qualquer byte ir ao bucket.

/** Maior arquivo que a equipe BeltFlow envia (cabe no corpo das Server Actions, next.config.ts). */
export const APP_ICON_MAX_BYTES = 2 * 1024 * 1024;
/** Teto do bucket, por arquivo gravado. */
const STORED_MAX_BYTES = 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
/** Menor que isto, o logo sai borrado no ícone de 512. */
export const APP_ICON_MIN_SIDE = 256;

/** O desenho cabe num quadrado com este lado, da largura do ícone. */
const PLAIN_AREA = 0.8;
/** No mascarável, a diagonal do desenho cabe no círculo de 80% da largura: o Android corta o resto. */
const SAFE_DIAMETER = 0.8;

export const APP_ICON_MESSAGES = {
  tooLarge: "O arquivo passa de 2 MB. Escolha um menor.",
  type: "Use um arquivo PNG, JPG ou WebP.",
  small: "A imagem é pequena demais e sairia borrada. Use uma com pelo menos 256 pixels.",
  smallDrawing:
    "O desenho é pequeno demais dentro da imagem e sairia borrado. Use um logo com pelo menos 256 pixels, sem contar a sobra em volta.",
  unreadable: "Não foi possível ler esta imagem. Tente outro arquivo.",
} as const;

export type AppIcons = Record<AppIconFile, Buffer>;
export type AppIconsResult = { ok: true; icons: AppIcons } | { ok: false; message: string };

function imageType(bytes: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 16 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return readLogoImageInfo(bytes)?.type ?? null;
}

const png = { compressionLevel: 9 } as const;

/** O logo centralizado sobre a cor, opaco. `box`: o maior lado e a maior diagonal do desenho, em pixels. */
async function onColor(source: Buffer, size: number, color: string, maskable: boolean) {
  const { width = 1, height = 1 } = await sharp(source).metadata();
  const scale = maskable
    ? (size * SAFE_DIAMETER) / Math.hypot(width, height)
    : (size * PLAIN_AREA) / Math.max(width, height);
  const logo = await sharp(source)
    .resize({
      width: Math.max(1, Math.floor(width * scale)),
      height: Math.max(1, Math.floor(height * scale)),
      fit: "fill",
    })
    .png()
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: color } })
    .composite([{ input: logo, gravity: "center" }])
    .removeAlpha()
    .png(png)
    .toBuffer();
}

/** Todos os tamanhos a partir do original já limpo (o `source` gravado): trocar só a cor não pede o arquivo de novo. */
export async function iconsFromSource(source: Buffer, color: string): Promise<AppIcons> {
  const [small, large, maskable, apple] = await Promise.all([
    onColor(source, 192, color, false),
    onColor(source, 512, color, false),
    onColor(source, 512, color, true),
    onColor(source, 180, color, false),
  ]);
  return { source, "192": small, "512": large, "maskable-512": maskable, "apple-180": apple };
}

/** Confere o arquivo enviado e gera os ícones. */
export async function prepareAppIcons(
  input: Uint8Array,
  declaredType: string,
  color: string,
): Promise<AppIconsResult> {
  if (input.byteLength === 0 || input.byteLength > APP_ICON_MAX_BYTES)
    return { ok: false, message: APP_ICON_MESSAGES.tooLarge };
  const type = imageType(input);
  if (!type || type !== declaredType) return { ok: false, message: APP_ICON_MESSAGES.type };
  try {
    const options = { limitInputPixels: MAX_INPUT_PIXELS } as const;
    const { width = 0, height = 0 } = await sharp(input, options).metadata();
    if (Math.max(width, height) < APP_ICON_MIN_SIDE)
      return { ok: false, message: APP_ICON_MESSAGES.small };
    const upright = await sharp(input, options).rotate().png().toBuffer();
    // A sobra em volta do desenho deixaria o ícone miúdo. Imagem de uma cor só não tem o que aparar.
    const trimmed = await sharp(upright, options)
      .trim({ threshold: 10 })
      .toBuffer()
      .catch(() => upright);
    // O tamanho que vale é o do desenho: um logo de 30 pixels no meio de uma imagem de 1.000 passava, e saía borrado.
    const drawing = await sharp(trimmed, options).metadata();
    if (Math.max(drawing.width, drawing.height) < APP_ICON_MIN_SIDE)
      return { ok: false, message: APP_ICON_MESSAGES.smallDrawing };
    for (const side of [1024, 768, 512, 384]) {
      const source = await sharp(trimmed, options)
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .png(png)
        .toBuffer();
      if (source.byteLength > STORED_MAX_BYTES) continue;
      return { ok: true, icons: await iconsFromSource(source, color) };
    }
    return { ok: false, message: APP_ICON_MESSAGES.tooLarge };
  } catch {
    return { ok: false, message: APP_ICON_MESSAGES.unreadable };
  }
}
