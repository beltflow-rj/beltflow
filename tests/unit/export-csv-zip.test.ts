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

  it("data no formato do MS-DOS, no fuso pedido", () => {
    const { time, date } = dosDateTime(new Date("2026-12-20T16:45:31Z"), "America/Sao_Paulo");
    expect(date).toBe(((2026 - 1980) << 9) | (12 << 5) | 20);
    expect(time).toBe((13 << 11) | (45 << 5) | 15);
  });
});

/** A data e a hora do MS-DOS de volta em texto: "2026-12-19 23:30:00". */
function dosText({ time, date }: { time: number; date: number }): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    `${1980 + (date >> 9)}-${two((date >> 5) & 0x0f)}-${two(date & 0x1f)} ` +
    `${two(time >> 11)}:${two((time >> 5) & 0x3f)}:${two((time & 0x1f) * 2)}`
  );
}

/** A hora gravada no cabeçalho local e no diretório central do primeiro arquivo. */
function firstFileTimes(zip: Uint8Array): { local: string; central: string } {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const central = view.getUint32(zip.byteLength - 22 + 16, true);
  const read = (at: number) =>
    dosText({ time: view.getUint16(at, true), date: view.getUint16(at + 2, true) });
  return { local: read(10), central: read(central + 12) };
}

describe("hora dos arquivos do ZIP (não é a do servidor)", () => {
  // 23h30 do dia 19 em Brasília já é dia 20 em UTC, o fuso do processo na Vercel.
  const beforeMidnight = new Date("2026-12-20T02:30:00Z");

  it.each([
    ["America/Sao_Paulo", "2026-12-19 23:30:00"],
    ["America/Manaus", "2026-12-19 22:30:00"],
    ["America/Rio_Branco", "2026-12-19 21:30:00"],
    ["America/Noronha", "2026-12-20 00:30:00"],
    ["UTC", "2026-12-20 02:30:00"],
  ])("o mesmo instante em %s é %s", (timeZone, expected) => {
    expect(dosText(dosDateTime(beforeMidnight, timeZone))).toBe(expected);
  });

  it("logo depois da meia-noite a hora é 0, e a virada do ano muda dia, mês e ano", () => {
    const at = (iso: string) => dosText(dosDateTime(new Date(iso), "America/Sao_Paulo"));
    expect(at("2026-12-20T03:05:30Z")).toBe("2026-12-20 00:05:30");
    expect(at("2027-01-01T02:59:58Z")).toBe("2026-12-31 23:59:58");
    expect(at("2027-01-01T03:00:00Z")).toBe("2027-01-01 00:00:00");
  });

  it("antes de 1980 o formato não alcança: fica em 1980", () => {
    expect(dosText(dosDateTime(new Date("1975-06-10T15:00:00Z"), "UTC"))).toBe(
      "1980-06-10 15:00:00",
    );
  });

  it("o fuso do processo não muda a hora", () => {
    const saved = process.env.TZ;
    try {
      const seen = ["UTC", "Asia/Tokyo", "America/Sao_Paulo"].map((zone) => {
        process.env.TZ = zone;
        const text = dosText(dosDateTime(beforeMidnight, "America/Sao_Paulo"));
        return { processHour: beforeMidnight.getHours(), text };
      });
      // A troca do fuso valeu mesmo (senão o teste não provaria nada)...
      expect(seen.map((s) => s.processHour)).toEqual([2, 11, 23]);
      // ...e a hora do arquivo ficou parada.
      expect(new Set(seen.map((s) => s.text))).toEqual(new Set(["2026-12-19 23:30:00"]));
    } finally {
      if (saved === undefined) delete process.env.TZ;
      else process.env.TZ = saved;
    }
  });

  it("createZip grava a mesma hora nos dois cabeçalhos: a do fuso dado ou a de Brasília", () => {
    const entries = [{ name: "a.csv", data: "x", modifiedAt: beforeMidnight }];
    expect(firstFileTimes(createZip(entries))).toEqual({
      local: "2026-12-19 23:30:00",
      central: "2026-12-19 23:30:00",
    });
    expect(firstFileTimes(createZip(entries, "America/Manaus"))).toEqual({
      local: "2026-12-19 22:30:00",
      central: "2026-12-19 22:30:00",
    });
  });
});
