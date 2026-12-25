import { describe, expect, it } from "vitest";

import {
  CSV_MAX_BYTES,
  CSV_MAX_COLUMNS,
  CSV_MAX_ROWS,
  CsvError,
  decodeCsvBytes,
  detectSeparator,
  parseCsv,
  parseCsvRecords,
  stripBom,
} from "@/lib/import/csv";

// Sprint 10a (contrato 10a, seção 2): o leitor de CSV próprio. RFC 4180 (aspas, aspas dobradas,
// quebra de linha dentro de aspas), `;` ou `,` detectado pela primeira linha, BOM fora, até 1 MB e
// 1.000 linhas de dados.

function keyOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof CsvError ? error.key : "outro";
  }
  return undefined;
}

describe("detectSeparator", () => {
  it("ponto e vírgula (Excel em português) e vírgula", () => {
    expect(detectSeparator("Nome;Data\nA;B")).toBe(";");
    expect(detectSeparator("Nome,Data\nA,B")).toBe(",");
  });

  it("conta só fora das aspas e só na primeira linha", () => {
    expect(detectSeparator('"Nome, completo";Data\nA,B,C,D')).toBe(";");
  });

  it("empate (uma coluna só) fica com ;", () => {
    expect(detectSeparator("Nome\nAna")).toBe(";");
  });
});

describe("parseCsvRecords (RFC 4180)", () => {
  it("aspas com separador, aspas dobradas e quebra de linha dentro do campo", () => {
    const text = 'a;"b;c";"diz ""oi""";"linha 1\nlinha 2"\r\nx;y;z;w';
    expect(parseCsvRecords(text, ";")).toEqual([
      ["a", "b;c", 'diz "oi"', "linha 1\nlinha 2"],
      ["x", "y", "z", "w"],
    ]);
  });

  it("CRLF, LF e CR separam registros; campo vazio no fim continua", () => {
    expect(parseCsvRecords("a;b\r\nc;\nd;e\re;f", ";")).toEqual([
      ["a", "b"],
      ["c", ""],
      ["d", "e"],
      ["e", "f"],
    ]);
  });

  it("aspas no meio do campo ficam como texto", () => {
    expect(parseCsvRecords('5" de altura;b', ";")).toEqual([['5" de altura', "b"]]);
  });

  it("texto vazio não gera registro", () => {
    expect(parseCsvRecords("", ";")).toEqual([]);
  });
});

describe("parseCsv", () => {
  it("tira o BOM, apara as células e completa as colunas que faltam", () => {
    const table = parseCsv("\uFEFFNome completo; Data de nascimento \n Ana ;01/02/2010\nBia\n");
    expect(table.separator).toBe(";");
    expect(table.headers).toEqual(["Nome completo", "Data de nascimento"]);
    expect(table.rows).toEqual([
      ["Ana", "01/02/2010"],
      ["Bia", ""],
    ]);
  });

  it("ignora linhas vazias (inclusive só com separadores) e descarta colunas a mais", () => {
    const table = parseCsv("a,b\n\n1,2,3\n,\n4,5\n");
    expect(table.rows).toEqual([
      ["1", "2"],
      ["4", "5"],
    ]);
  });

  it("ignora também a linha só com traços, e o número de cada linha continua o do Excel", () => {
    const table = parseCsv("-----;---\nNome;Data\n--;—\nAna;-\n–;\nBia;x\n");
    expect(table.headers).toEqual(["Nome", "Data"]);
    // Ao lado de um dado, o traço fica na célula: quem diz que ela é vazia é cada coluna.
    expect(table.rows).toEqual([
      ["Ana", "-"],
      ["Bia", "x"],
    ]);
    expect(table.lines).toEqual([4, 6]);
    expect(keyOf(() => parseCsv("Nome;Data\n-;-\n"))).toBe("import_empty");
  });

  it("sem linha de dados: import_empty", () => {
    expect(keyOf(() => parseCsv("Nome;Data\n"))).toBe("import_empty");
    expect(keyOf(() => parseCsv(""))).toBe("import_empty");
  });

  it("até 1.000 linhas de dados passa; 1.001 é import_too_many_rows", () => {
    const header = "Nome;Data\n";
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `Aluno ${i};01/01/2010`);
    expect(parseCsv(header + lines(CSV_MAX_ROWS).join("\n")).rows).toHaveLength(CSV_MAX_ROWS);
    expect(keyOf(() => parseCsv(header + lines(CSV_MAX_ROWS + 1).join("\n")))).toBe(
      "import_too_many_rows",
    );
  });

  it("mais de 100 colunas: import_too_many_columns, antes de alinhar as linhas (SEG-M1)", () => {
    const ok = `${Array.from({ length: CSV_MAX_COLUMNS }, (_, i) => `c${i}`).join(";")}\na\n`;
    expect(parseCsv(ok).headers).toHaveLength(CSV_MAX_COLUMNS);
    // O ataque da revisão: uma primeira linha com quase 1 MB de separadores e 1.000 linhas curtas.
    const bomb = "x;".repeat(450_000) + "\n" + Array.from({ length: 1000 }, () => "a").join("\n");
    const started = Date.now();
    expect(keyOf(() => parseCsv(bomb))).toBe("import_too_many_columns");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("mais de 1 MB: import_file_too_large", () => {
    const big = "Nome\n" + "a".repeat(CSV_MAX_BYTES);
    expect(keyOf(() => parseCsv(big))).toBe("import_file_too_large");
  });
});

describe("decodeCsvBytes", () => {
  it("UTF-8 (com acento) e Windows-1252 do Excel em português", () => {
    expect(decodeCsvBytes(new TextEncoder().encode("Mãe;Situação"))).toBe("Mãe;Situação");
    // "Mãe" em Windows-1252: ã = 0xE3 (UTF-8 inválido sozinho).
    expect(decodeCsvBytes(new Uint8Array([0x4d, 0xe3, 0x65]))).toBe("Mãe");
  });

  it("arquivo maior que 1 MB é recusado antes de decodificar", () => {
    expect(keyOf(() => decodeCsvBytes(new Uint8Array(CSV_MAX_BYTES + 1)))).toBe(
      "import_file_too_large",
    );
  });

  it("stripBom só tira o BOM do começo", () => {
    expect(stripBom("\uFEFFa\uFEFF")).toBe("a\uFEFF");
  });
});
