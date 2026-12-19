// Conferência barata do logo do certificado, sem decodificar a imagem: lê só o cabeçalho.
// Um PNG pequeno em bytes pode ter milhões de pixels ("decompression bomb"); o pdfkit
// descompacta a imagem inteira de forma síncrona, o que travaria o servidor. Por isso o logo
// tem teto de pixels, no envio (action) e de novo na geração do PDF (o dono pode enviar direto
// ao Storage, e logos antigos já estão gravados).

/** Lado máximo do logo, em pixels. Sobra para imprimir o logo a 40 mm com 300 dpi. */
export const CERTIFICATE_LOGO_MAX_SIDE = 2000;

export type LogoImageInfo = {
  type: "image/png" | "image/jpeg";
  width: number;
  height: number;
  interlaced: boolean;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Byte na posição (0 fora do arquivo; quem chama já conferiu o tamanho). */
function byteAt(bytes: Uint8Array, offset: number): number {
  return bytes[offset] ?? 0;
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((byteAt(bytes, offset) << 24) |
      (byteAt(bytes, offset + 1) << 16) |
      (byteAt(bytes, offset + 2) << 8) |
      byteAt(bytes, offset + 3)) >>>
    0
  );
}

function readUint16(bytes: Uint8Array, offset: number): number {
  return (byteAt(bytes, offset) << 8) | byteAt(bytes, offset + 1);
}

function pngInfo(bytes: Uint8Array): LogoImageInfo | null {
  if (bytes.length < 33) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  // O primeiro bloco é sempre o IHDR (13 bytes): largura, altura, profundidade, cor,
  // compressão, filtro e entrelaçamento.
  const isIhdr =
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
  if (readUint32(bytes, 8) !== 13 || !isIhdr) return null;
  return {
    type: "image/png",
    width: readUint32(bytes, 16),
    height: readUint32(bytes, 20),
    interlaced: bytes[28] !== 0,
  };
}

// Marcadores SOF (começo de quadro) que trazem as dimensões: C0 a CF, menos C4 (DHT),
// C8 (reservado) e CC (DAC).
function isSofMarker(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function jpegInfo(bytes: Uint8Array): LogoImageInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = byteAt(bytes, offset + 1);
    if (marker === 0xff) {
      offset += 1; // preenchimento
      continue;
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2; // marcadores sem tamanho
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // fim ou começo dos dados sem SOF antes
    const length = readUint16(bytes, offset + 2);
    if (length < 2) return null;
    if (isSofMarker(marker)) {
      if (offset + 9 > bytes.length) return null;
      return {
        type: "image/jpeg",
        height: readUint16(bytes, offset + 5),
        width: readUint16(bytes, offset + 7),
        // JPEG progressivo é decodificado inteiro do mesmo jeito; o teto de pixels basta.
        interlaced: false,
      };
    }
    offset += 2 + length;
  }
  return null;
}

/** Tipo e dimensões do logo pelo cabeçalho, ou null se não for um PNG ou JPEG legível. */
export function readLogoImageInfo(bytes: Uint8Array): LogoImageInfo | null {
  return pngInfo(bytes) ?? jpegInfo(bytes);
}

/** O logo pode ir para o PDF? PNG ou JPEG legível, sem entrelaçamento e dentro do teto. */
export function isSafeLogoImage(info: LogoImageInfo | null): info is LogoImageInfo {
  if (!info) return false;
  if (info.width < 1 || info.height < 1) return false;
  if (info.width > CERTIFICATE_LOGO_MAX_SIDE || info.height > CERTIFICATE_LOGO_MAX_SIDE)
    return false;
  return !info.interlaced;
}
