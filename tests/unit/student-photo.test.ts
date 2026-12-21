import { crc32, deflateSync } from "node:zlib";

import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import nextConfig from "../../next.config";
import { detectImageType, PHOTO_MAX_SIDE } from "@/lib/students/domain";
import { PHOTO_MAX_INPUT_PIXELS, reencodePhoto } from "@/lib/students/photo";
import { PHOTO_MAX_BYTES } from "@/lib/validations/students";

// "server-only" lança erro fora do React Server; aqui o módulo roda direto no Node.
vi.mock("server-only", () => ({}));

// Regravação da foto no servidor (revisão de segurança da Sprint 02, D2) e limite do corpo das
// Server Actions (D3). As imagens de teste são geradas aqui mesmo, sem arquivos externos.

function solid(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 30, g: 95, b: 199 } } });
}

/** PNG que declara uma imagem enorme no cabeçalho, num arquivo de menos de 2 KB. */
function hugePngHeader(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits por canal
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(1024))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("reencodePhoto: o que vai para o bucket é sempre um JPEG gerado no servidor", () => {
  it.each([
    ["PNG largo", () => solid(2000, 1000).png().toBuffer(), [800, 400]],
    ["WebP alto", () => solid(1000, 3000).webp().toBuffer(), [267, 800]],
    ["JPEG quadrado", () => solid(1600, 1600).jpeg().toBuffer(), [800, 800]],
  ] as const)("%s vira JPEG com o maior lado em 800 px", async (_case, make, [width, height]) => {
    const output = await reencodePhoto(await make());
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe("jpeg");
    expect([meta.width, meta.height]).toEqual([width, height]);
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(PHOTO_MAX_SIDE);
    expect(detectImageType(new Uint8Array(output.subarray(0, 12)))).toBe("image/jpeg");
  });

  it("não amplia foto pequena", async () => {
    const meta = await sharp(
      await reencodePhoto(await solid(300, 200).png().toBuffer()),
    ).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 300, 200]);
  });

  it("aplica a orientação da câmera (EXIF) e não grava EXIF nenhum", async () => {
    // Foto "deitada" de celular: 200×100 com Orientation 6 (girar 90° para ficar em pé).
    const input = await solid(200, 100)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .withExifMerge({ IFD0: { Make: "CameraFicticia", Model: "Modelo Teste" } })
      .toBuffer();
    const before = await sharp(input).metadata();
    expect(before.orientation).toBe(6);
    expect(input.includes(Buffer.from("CameraFicticia"))).toBe(true);

    const output = await reencodePhoto(input);
    const after = await sharp(output).metadata();
    expect([after.width, after.height]).toEqual([100, 200]);
    expect(after.orientation).toBeUndefined();
    expect(after.exif).toBeUndefined();
    expect(output.includes(Buffer.from("CameraFicticia"))).toBe(false);
  });

  it("descarta XMP com localização", async () => {
    const xmp =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="22,54.0S" exif:GPSLongitude="43,10.0W"/>' +
      "</rdf:RDF></x:xmpmeta>";
    const input = await solid(40, 40).webp().withXmp(xmp).toBuffer();
    expect((await sharp(input).metadata()).xmp).toBeDefined();

    const output = await reencodePhoto(input);
    expect((await sharp(output).metadata()).xmp).toBeUndefined();
    expect(output.includes(Buffer.from("GPSLatitude"))).toBe(false);
  });

  it("recusa bytes com assinatura de imagem que não são uma imagem legível", async () => {
    const fake = new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xe0,
      ...Buffer.from("<script>alert(1)</script>"),
    ]);
    expect(detectImageType(fake.subarray(0, 12))).toBe("image/jpeg");
    await expect(reencodePhoto(fake)).rejects.toThrow();
  });

  it("recusa, pelo cabeçalho, imagem acima do limite de pixels (bomba de descompressão)", async () => {
    const side = Math.ceil(Math.sqrt(PHOTO_MAX_INPUT_PIXELS)) + 1;
    const bomb = hugePngHeader(side, side);
    expect(bomb.length).toBeLessThan(2048);
    expect((await sharp(bomb).metadata()).width).toBe(side);
    await expect(reencodePhoto(bomb)).rejects.toThrow(/pixel limit/i);
  });
});

describe("limite de tamanho da foto (D3)", () => {
  // Sprint 10a: o corpo das Server Actions subiu para 3 MB por causa da importação de alunos
  // (planilha de 1 MB e a confirmação com as linhas em JSON). A foto continua limitada pela própria
  // ação (PHOTO_MAX_BYTES), conferido abaixo e em uploadPhotoAction.
  it("Server Actions com 3 MB no next.config (importação da 10a); a foto tem o teto próprio", () => {
    expect(nextConfig.experimental?.serverActions?.bodySizeLimit).toBe("3mb");
    expect(PHOTO_MAX_BYTES).toBeLessThan(1024 * 1024);
  });

  it("a foto máxima cabe em 1 MB com folga para o multipart (10 a 20 KB, pela documentação)", () => {
    expect(PHOTO_MAX_BYTES + 20 * 1024).toBeLessThanOrEqual(1024 * 1024);
  });
});
