import { describe, expect, it } from "vitest";

import {
  CERTIFICATE_LOGO_MAX_SIDE,
  isSafeLogoImage,
  readLogoImageInfo,
} from "@/lib/certificates/logo-image";

// Logo do certificado: dimensões lidas só pelo cabeçalho, para recusar imagens que
// descompactam em gigabytes ("decompression bomb") antes de o pdfkit decodificá-las.

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function png(width: number, height: number, interlace = 0): Uint8Array {
  return Uint8Array.from([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...[0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52],
    ...be32(width),
    ...be32(height),
    8,
    6,
    0,
    0,
    interlace,
    ...[0, 0, 0, 0],
  ]);
}

function jpeg(width: number, height: number, marker = 0xc0, withApp0 = true): Uint8Array {
  const app0 = withApp0
    ? [0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]
    : [];
  return Uint8Array.from([
    0xff,
    0xd8,
    ...app0,
    0xff,
    marker,
    0,
    0x11,
    8,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    3,
  ]);
}

describe("readLogoImageInfo", () => {
  it("PNG: largura, altura e entrelaçamento pelo IHDR", () => {
    expect(readLogoImageInfo(png(640, 320))).toEqual({
      type: "image/png",
      width: 640,
      height: 320,
      interlaced: false,
    });
    expect(readLogoImageInfo(png(640, 320, 1))?.interlaced).toBe(true);
  });

  it("JPEG: dimensões pelo SOF, depois de outros segmentos, inclusive progressivo (C2)", () => {
    expect(readLogoImageInfo(jpeg(800, 600))).toMatchObject({
      type: "image/jpeg",
      width: 800,
      height: 600,
    });
    expect(readLogoImageInfo(jpeg(800, 600, 0xc2, false))).toMatchObject({
      width: 800,
      height: 600,
    });
  });

  it("DHT (C4) não é confundido com SOF", () => {
    const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xc4, 0, 4, 0, 0, ...jpeg(10, 20).slice(2)]);
    expect(readLogoImageInfo(bytes)).toMatchObject({ width: 10, height: 20 });
  });

  it("cabeçalho truncado, assinatura sem IHDR, GIF e lixo devolvem null", () => {
    expect(readLogoImageInfo(png(10, 10).slice(0, 20))).toBeNull();
    expect(
      readLogoImageInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBeNull();
    expect(readLogoImageInfo(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBeNull();
    expect(readLogoImageInfo(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull();
    expect(readLogoImageInfo(new Uint8Array(0))).toBeNull();
  });
});

describe("isSafeLogoImage", () => {
  it(`aceita até ${CERTIFICATE_LOGO_MAX_SIDE} px de lado, sem entrelaçamento`, () => {
    const max = CERTIFICATE_LOGO_MAX_SIDE;
    expect(isSafeLogoImage(readLogoImageInfo(png(max, max)))).toBe(true);
    expect(isSafeLogoImage(readLogoImageInfo(png(max + 1, 10)))).toBe(false);
    expect(isSafeLogoImage(readLogoImageInfo(jpeg(10, max + 1)))).toBe(false);
    expect(isSafeLogoImage(readLogoImageInfo(png(16000, 16000)))).toBe(false);
    expect(isSafeLogoImage(readLogoImageInfo(png(100, 100, 1)))).toBe(false);
    expect(isSafeLogoImage(readLogoImageInfo(png(0, 100)))).toBe(false);
    expect(isSafeLogoImage(null)).toBe(false);
  });
});
