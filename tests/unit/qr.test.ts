import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { QR_MARGIN, qrMatrix, qrPath } from "@/lib/qr";

// Sprint 20a — o QR Code feito aqui. Em 26/12/2026 cada desenho abaixo foi lido de volta, letra por letra, por um leitor
// independente (OpenCV 5.0, QRCodeDetector), da versão 1 à 10. O resumo prende o desenho: mudou o gerador, leia de novo.
const hash = (text: string) =>
  createHash("sha256")
    .update(
      qrMatrix(text)
        .map((row) => row.map(Number).join(""))
        .join("\n"),
    )
    .digest("hex")
    .slice(0, 16);
const sized = (length: number) => `https://x.br/${"aB3-".repeat(60).slice(0, length - 13)}`;

describe("QR Code", () => {
  it.each([
    ["a", 21, "e8ab680854e4019c"],
    ["https://beltflow-wheat.vercel.app/a/academia-demo/aplicativo", 33, "b0cb24877ebc482c"],
    [sized(20), 25, "c60aefe33541f469"],
    [sized(40), 29, "1890cb95d07ec09c"],
    [sized(60), 33, "75f1d9fbebe64910"],
    [sized(80), 37, "5ba5a57c292badfe"],
    [sized(100), 41, "431d4f5cb5a9635e"],
    [sized(120), 45, "3287f7856942b201"],
    [sized(150), 49, "67084a03672f931a"],
    [sized(180), 53, "3d2bdb733329af60"],
    [sized(213), 57, "a100e27cf0367f7f"],
  ])("%s", (text, size, expected) => {
    expect(qrMatrix(text)).toHaveLength(size);
    expect(hash(text)).toBe(expected);
  });

  it("texto que não cabe dá erro, e não um código que ninguém lê", () => {
    expect(() => qrMatrix(sized(214))).toThrow();
  });

  it("o desenho leva a margem clara dos dois lados", () => {
    const { path, size } = qrPath("a");
    expect(size).toBe(21 + QR_MARGIN * 2);
    expect(path.startsWith(`M${QR_MARGIN} ${QR_MARGIN}h1v1h-1z`)).toBe(true);
  });
});
