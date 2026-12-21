import { describe, expect, it } from "vitest";

import { csvCell, csvLine, neutralizeFormula, toCsv } from "@/lib/export/csv";
import { crc32, createZip, dosDateTime, ZipError } from "@/lib/export/zip";

// Sprint 10a (contrato 10a, seção 2): o escritor de CSV (`;`, UTF-8 com BOM, CRLF, proteção contra
// injeção de fórmula) e o gerador de ZIP próprio (STORE + CRC-32), conferido lendo a estrutura de
// volta byte a byte.

describe("escritor de CSV", () => {
  it.each(["=1+1", "+55 21", "-2", "@SUM(A1)", "\tx", "\rx", '=HYPERLINK("http://x")'])(
    "%j ganha o apóstrofo",
    (value) => {
      expect(neutralizeFormula(value)).toBe(`'${value}`);
    },
  );

  it("texto comum não muda; número negativo continua número", () => {
    expect(neutralizeFormula("Ana")).toBe("Ana");
    expect(csvCell(-150)).toBe("-150");
    expect(csvCell("-150")).toBe("'-150");
  });

  it("aspas, `;` e quebra de linha vão entre aspas (aspas dobradas)", () => {
    expect(csvCell('diz "oi"; tchau')).toBe('"diz ""oi""; tchau"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell("=a;b")).toBe('"\'=a;b"');
  });

  it("vírgula e tab também vão entre aspas: o Excel em inglês não abre outra célula (SEG-M2)", () => {
    expect(csvCell('Maria,=HYPERLINK("x")')).toBe('"Maria,=HYPERLINK(""x"")"');
    expect(csvCell("a\t=1+1")).toBe('"a\t=1+1"');
    expect(csvCell("Rua A, 10")).toBe('"Rua A, 10"');
  });

  it("nulo vazio, booleano em português", () => {
    expect(csvLine([null, undefined, true, false, Number.NaN])).toBe(";;sim;não;");
  });

  it("arquivo: BOM, cabeçalho e CRLF no fim de cada linha", () => {
    expect(toCsv(["A", "B"], [[1, "x"]])).toBe("\uFEFFA;B\r\n1;x\r\n");
  });
});

/** Lê um ZIP STORE (o suficiente para conferir a estrutura). */
function readZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  const centralSize = view.getUint32(end + 12, true);
  const centralOffset = view.getUint32(end + 16, true);
  expect(centralOffset + centralSize).toBe(end);
  const files: { name: string; data: Uint8Array; crc: number; flags: number }[] = [];
  let at = centralOffset;
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const flags = view.getUint16(at + 8, true);
    expect(view.getUint16(at + 10, true)).toBe(0); // STORE
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    expect(view.getUint32(at + 24, true)).toBe(size);
    const nameLength = view.getUint16(at + 28, true);
    const localOffset = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    // O cabeçalho local bate com o central.
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    expect(view.getUint32(localOffset + 14, true)).toBe(crc);
    const localName = view.getUint16(localOffset + 26, true);
    const extra = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localName + extra;
    files.push({ name, data: zip.subarray(start, start + size), crc, flags });
    at += 46 + nameLength;
  }
  return files;
}

describe("gerador de ZIP", () => {
  it("CRC-32 de referência", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("estrutura: cabeçalhos locais, diretório central, fim; dados e CRC de cada arquivo", () => {
    const zip = createZip([
      { name: "LEIAME.txt", data: "Olá, mundo" },
      { name: "alunos.csv", data: new Uint8Array([1, 2, 3, 255]) },
      { name: "vazio.csv", data: "" },
    ]);
    const files = readZip(zip);
    expect(files.map((f) => f.name)).toEqual(["LEIAME.txt", "alunos.csv", "vazio.csv"]);
    expect(new TextDecoder().decode(files[0]?.data)).toBe("Olá, mundo");
    expect([...(files[1]?.data ?? [])]).toEqual([1, 2, 3, 255]);
    for (const file of files) {
      expect(file.crc).toBe(crc32(file.data));
      expect(file.flags & 0x0800).toBe(0x0800); // nomes em UTF-8
    }
  });

  it("nome com caminho perigoso ou repetido é recusado", () => {
    expect(() => createZip([{ name: "../x.csv", data: "" }])).toThrow(ZipError);
    expect(() => createZip([{ name: "/x.csv", data: "" }])).toThrow(ZipError);
    expect(() => createZip([{ name: "a\\b.csv", data: "" }])).toThrow(ZipError);
    expect(() =>
      createZip([
        { name: "a.csv", data: "" },
        { name: "a.csv", data: "" },
      ]),
    ).toThrow(ZipError);
  });

  it("data no formato do MS-DOS", () => {
    const { time, date } = dosDateTime(new Date(2026, 11, 20, 13, 45, 31));
    expect(date).toBe(((2026 - 1980) << 9) | (12 << 5) | 20);
    expect(time).toBe((13 << 11) | (45 << 5) | 15);
  });
});
