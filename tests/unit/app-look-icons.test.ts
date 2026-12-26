import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { APP_ICON_MESSAGES, iconsFromSource, prepareAppIcons } =
  await import("@/features/app-look/icons");

// Sprint 20a — os ícones que o Android e o iPhone pedem, a partir do logo.

const COLOR = "#1b3a6b";
const NAVY = [0x1b, 0x3a, 0x6b];
/** Um logo vermelho de ponta a ponta. */
const logo = (width: number, height: number, alpha = 1) =>
  sharp({ create: { width, height, channels: 4, background: { r: 255, g: 0, b: 0, alpha } } });

async function made(input: Buffer, type = "image/png") {
  const result = await prepareAppIcons(input, type, COLOR);
  if (!result.ok) throw new Error(result.message);
  return result.icons;
}
async function pixels(icon: Buffer) {
  const { data, info } = await sharp(icon).raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => [
    ...data.subarray((y * info.width + x) * info.channels).subarray(0, 3),
  ];
  return { at, info };
}

describe("prepareAppIcons", () => {
  it("gera os tamanhos certos, opacos, com a cor no fundo", async () => {
    const icons = await made(await logo(400, 400).png().toBuffer());
    for (const [file, size] of [
      ["192", 192],
      ["512", 512],
      ["maskable-512", 512],
      ["apple-180", 180],
    ] as const) {
      const meta = await sharp(icons[file]).metadata();
      expect([meta.format, meta.width, meta.height, meta.hasAlpha], file).toEqual([
        "png",
        size,
        size,
        false,
      ]);
      const { at } = await pixels(icons[file]);
      expect(at(0, 0), file).toEqual(NAVY);
      expect(at(size / 2, size / 2), file).toEqual([255, 0, 0]);
    }
  });

  it.each([
    [400, 400],
    [900, 300],
    [300, 900],
  ])(
    "no mascarável, o desenho de %i por %i cabe inteiro no círculo que o Android garante",
    async (width, height) => {
      const { at, info } = await pixels(
        (await made(await logo(width, height).png().toBuffer()))["maskable-512"],
      );
      const radius = info.width * 0.4;
      let drawn = 0;
      for (let y = 0; y < info.height; y++)
        for (let x = 0; x < info.width; x++) {
          if (at(x, y)[0]! < 200) continue;
          drawn++;
          expect(Math.hypot(x + 0.5 - 256, y + 0.5 - 256)).toBeLessThanOrEqual(radius + 1);
        }
      expect(drawn).toBeGreaterThan(20_000);
    },
  );

  it("apara a sobra transparente em volta do logo", async () => {
    const input = await logo(300, 300)
      .extend({
        top: 300,
        bottom: 300,
        left: 300,
        right: 300,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
    expect((await sharp((await made(input)).source).metadata()).width).toBe(300);
  });

  it("o que conta é o desenho: pequeno no meio de uma imagem grande é recusado", async () => {
    const inside = async (side: number) =>
      prepareAppIcons(
        await sharp({
          create: { width: 1000, height: 1000, channels: 4, background: "#00000000" },
        })
          .composite([{ input: await logo(side, side).png().toBuffer() }])
          .png()
          .toBuffer(),
        "image/png",
        COLOR,
      );
    for (const side of [30, 250])
      expect(await inside(side)).toEqual({ ok: false, message: APP_ICON_MESSAGES.smallDrawing });
    expect((await inside(260)).ok).toBe(true);
  });

  it("tira os metadados da foto", async () => {
    const input = await logo(400, 400)
      .removeAlpha()
      .jpeg()
      .withExif({ IFD0: { Artist: "Nome Sigiloso" } })
      .toBuffer();
    expect(input.includes("Nome Sigiloso")).toBe(true);
    for (const icon of Object.values(await made(input, "image/jpeg"))) {
      expect(icon.includes("Nome Sigiloso")).toBe(false);
      expect((await sharp(icon).metadata()).exif).toBeUndefined();
    }
  });

  it("aceita WebP; o tipo vem dos bytes, e não do que o navegador diz", async () => {
    const webp = await logo(400, 400).webp().toBuffer();
    expect((await prepareAppIcons(webp, "image/webp", COLOR)).ok).toBe(true);
    const refused = { ok: false, message: APP_ICON_MESSAGES.type };
    expect(await prepareAppIcons(webp, "image/png", COLOR)).toEqual(refused);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"/>');
    for (const type of ["image/svg+xml", "image/png"])
      expect(await prepareAppIcons(svg, type, COLOR)).toEqual(refused);
    expect(
      await prepareAppIcons(await logo(400, 400).gif().toBuffer(), "image/gif", COLOR),
    ).toEqual(refused);
  });

  it("recusa o pequeno, o vazio, o grande demais e o quebrado", async () => {
    const ask = async (input: Uint8Array) => {
      const result = await prepareAppIcons(input, "image/png", COLOR);
      return result.ok ? null : result.message;
    };
    const good = await logo(400, 400).png().toBuffer();
    expect(await ask(await logo(100, 100).png().toBuffer())).toBe(APP_ICON_MESSAGES.small);
    expect(await ask(new Uint8Array())).toBe(APP_ICON_MESSAGES.tooLarge);
    expect(await ask(new Uint8Array(2 * 1024 * 1024 + 1))).toBe(APP_ICON_MESSAGES.tooLarge);
    expect(await ask(good.subarray(0, 60))).toBe(APP_ICON_MESSAGES.unreadable);
  });

  it("só a cor muda: os mesmos tamanhos, do original guardado", async () => {
    const { source } = await made(await logo(400, 400).png().toBuffer());
    const icons = await iconsFromSource(source, "#00aa00");
    expect((await pixels(icons["apple-180"])).at(0, 0)).toEqual([0, 0xaa, 0]);
    expect(icons.source).toBe(source);
  });
});
