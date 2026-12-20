import "server-only";

import sharp from "sharp";

import { readLogoImageInfo } from "@/lib/certificates/logo-image";

// Sprint 07b, seção 4.2 — o logo do site público (bucket PÚBLICO site-assets). Como a foto do aluno
// (src/lib/students/photo.ts): o tipo vem dos bytes, nunca do nome nem do que o navegador diz; só
// PNG ou JPEG (sem SVG, que pode carregar script); e o servidor regrava a imagem, sem metadados
// (o sharp descarta EXIF, XMP e ICC por padrão), antes de qualquer byte ir ao bucket.

/** Maior arquivo aceito, enviado e gravado (o bucket também recusa acima disto). */
export const SITE_LOGO_MAX_BYTES = 1024 * 1024;
/** Maior lado gravado, em pixels (sobra para o topo do site em telas de alta densidade). */
export const SITE_LOGO_MAX_SIDE = 1200;
/** Teto de pixels da entrada (largura × altura do cabeçalho), contra a "bomba de descompressão". */
export const SITE_LOGO_MAX_INPUT_PIXELS = 40_000_000;

export type SiteLogo = {
  bytes: Buffer;
  contentType: "image/png" | "image/jpeg";
  ext: "png" | "jpg";
};

export type SiteLogoResult = { ok: true; logo: SiteLogo } | { ok: false; message: string };

export const SITE_LOGO_MESSAGES = {
  tooLarge: "O logo passa de 1 MB. Escolha um arquivo menor.",
  type: "Use um logo PNG ou JPEG.",
  unreadable: "Não foi possível ler esta imagem. Tente outro arquivo PNG ou JPEG.",
} as const;

/**
 * Confere e regrava o logo. O tipo declarado pelo navegador precisa bater com o dos bytes; PNG
 * continua PNG (mantém a transparência) e JPEG continua JPEG.
 */
export async function prepareSiteLogo(
  input: Uint8Array,
  declaredType: string,
): Promise<SiteLogoResult> {
  if (input.byteLength === 0 || input.byteLength > SITE_LOGO_MAX_BYTES)
    return { ok: false, message: SITE_LOGO_MESSAGES.tooLarge };
  const info = readLogoImageInfo(input);
  if (!info || info.type !== declaredType) return { ok: false, message: SITE_LOGO_MESSAGES.type };
  if (info.width < 1 || info.height < 1 || info.width * info.height > SITE_LOGO_MAX_INPUT_PIXELS)
    return { ok: false, message: SITE_LOGO_MESSAGES.unreadable };

  try {
    const pipeline = sharp(input, { limitInputPixels: SITE_LOGO_MAX_INPUT_PIXELS })
      .rotate()
      .resize({
        width: SITE_LOGO_MAX_SIDE,
        height: SITE_LOGO_MAX_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      });
    const logo: SiteLogo =
      info.type === "image/png"
        ? {
            bytes: await pipeline.png({ compressionLevel: 9 }).toBuffer(),
            contentType: "image/png",
            ext: "png",
          }
        : {
            bytes: await pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer(),
            contentType: "image/jpeg",
            ext: "jpg",
          };
    if (logo.bytes.byteLength > SITE_LOGO_MAX_BYTES)
      return { ok: false, message: SITE_LOGO_MESSAGES.tooLarge };
    return { ok: true, logo };
  } catch {
    return { ok: false, message: SITE_LOGO_MESSAGES.unreadable };
  }
}
