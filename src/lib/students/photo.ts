import "server-only";

import sharp from "sharp";

import { PHOTO_MAX_SIDE } from "@/lib/students/domain";

/**
 * Limite de pixels da imagem de entrada (largura × altura, lido do cabeçalho). Um arquivo pequeno
 * pode declarar dimensões enormes e estourar a memória na decodificação; acima disto, recusa.
 */
export const PHOTO_MAX_INPUT_PIXELS = 40_000_000;

/** Qualidade do JPEG gravado (0 a 100). */
export const PHOTO_JPEG_QUALITY = 85;

/**
 * Regrava a foto no servidor, sem confiar no que o navegador mandou: decodifica a imagem,
 * aplica a orientação da câmera (EXIF), limita o maior lado a PHOTO_MAX_SIDE sem ampliar e
 * grava um JPEG novo. O sharp descarta os metadados por padrão (EXIF com localização GPS,
 * modelo do aparelho, data e hora, XMP), então nada disso chega ao bucket.
 *
 * Lança erro se os bytes não forem uma imagem legível ou se passarem do limite de pixels.
 * Confira a assinatura do arquivo (detectImageType) antes de chamar.
 */
export async function reencodePhoto(input: Uint8Array): Promise<Buffer> {
  return (
    sharp(input, { limitInputPixels: PHOTO_MAX_INPUT_PIXELS })
      .rotate()
      // PNG/WebP com transparência: fundo branco (o JPEG não tem canal alfa e ficaria preto).
      .flatten({ background: "#ffffff" })
      .resize({
        width: PHOTO_MAX_SIDE,
        height: PHOTO_MAX_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: PHOTO_JPEG_QUALITY, mozjpeg: true })
      .toBuffer()
  );
}
