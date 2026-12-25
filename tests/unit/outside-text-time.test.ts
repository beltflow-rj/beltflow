import { describe, expect, it } from "vitest";

import { siteContentSchema } from "@/features/site/form-data";
import { reportedBaselineSchema } from "@/features/results/schemas";
import { parseCsv } from "@/lib/import/csv";
import { sheetDiscount, sheetNames, suggestClass, suggestPlan } from "@/lib/import/links";
import {
  buildImportRows,
  emptyMapping,
  IMPORT_FIELD_KEYS,
  importRowProblems,
  type ImportRow,
  normalizeImportBelt,
  normalizeImportDegree,
} from "@/lib/import/students";

// O texto que vem de fora (a planilha, um campo de formulário) pode trazer 100 mil espaços ou traços seguidos. Ler isso
// tem de custar milissegundos: uma expressão como /\s+$/ recomeça em cada espaço, a conta cresce com o quadrado, e o
// servidor parava por mais de dez segundos, para todas as academias.

const HUGE = 100_000;
/** Folga de sobra para uma máquina ocupada; com o quadrado, cada texto destes leva vários segundos. */
const LIMIT_MS = 1_500;
const REPEATED = [" ", "\n", "\u00a0", "-", "/", ".", "1", "1 ", "a ", "a-"];
const texts = REPEATED.flatMap((part) => {
  const middle = part.repeat(HUGE / part.length);
  return [`1${middle}b`, `a${middle}!`, `a${middle}\nb`];
});

/** Quanto leva para ler todos (ms). Passou da folga, para: o defeito não segura a suíte por minutos. */
function msToRead(read: (text: string) => unknown): number {
  const started = performance.now();
  let passed = 0;
  for (const text of texts) {
    if (passed > LIMIT_MS) break;
    read(text);
    passed = performance.now() - started;
  }
  return passed;
}

const plans = [{ id: "p1", name: "Mensal", amountCents: 15_000 }];

describe("texto de fora com 100 mil caracteres repetidos", () => {
  it("uma célula da planilha", () => {
    const gap = " ".repeat(HUGE);
    const started = performance.now();
    const { rows } = parseCsv(`Nome;Anotações\n  Ana ;"a${gap}b"\nBia;${gap}`);
    expect(performance.now() - started).toBeLessThan(LIMIT_MS);
    expect(rows.map(([name, notes]) => [name, notes!.trim()])).toEqual([
      ["Ana", "a"],
      ["Bia", ""],
    ]);
    // Uma quebra de linha fora das aspas é outra linha da planilha: aqui, todas vão entre aspas.
    expect(msToRead((text) => parseCsv(`Nome\n"${text}"`))).toBeLessThan(LIMIT_MS);
  });

  it.each(IMPORT_FIELD_KEYS)("a coluna ligada a %s", (key) => {
    const mapping = { ...emptyMapping(), [key]: 0 };
    const read = (text: string) => {
      const [row] = buildImportRows({ rows: [[text]] }, mapping);
      importRowProblems(row as ImportRow, "2026-12-25");
    };
    expect(msToRead(read)).toBeLessThan(LIMIT_MS);
  });

  it("o nome da turma e o do plano, na etapa que os liga", () => {
    const read = (name: string) => {
      sheetNames([name]);
      suggestClass(name, [{ id: "c1", name: "Adulto" }]);
      suggestPlan(name, plans);
      sheetDiscount(name, plans[0]);
    };
    expect(msToRead(read)).toBeLessThan(LIMIT_MS);
  });

  it.each([
    ["os números de antes", reportedBaselineSchema, ["attendanceRate", "overdueCount", "source"]],
    ["os contatos do site", siteContentSchema, ["instagram", "whatsapp", "contactEmail"]],
  ] as const)("%s", (_name, schema, fields) => {
    const read = (text: string) =>
      schema.safeParse(Object.fromEntries(fields.map((field) => [field, text])));
    expect(msToRead(read)).toBeLessThan(LIMIT_MS);
  });
});

describe("a leitura rápida lê o mesmo que antes", () => {
  it("faixa com barra ou traço, com e sem espaço", () => {
    for (const text of ["Cinza/branca", "cinza - branca", "Cinza  /  Branca", "cinza-branca"])
      expect(normalizeImportBelt(text), text).toBe("grey_white");
  });

  it("grau com símbolo, com a palavra ou só o número", () => {
    for (const text of ["2", "2º", "2 °", "2o grau", "2 graus", "2 º  grau", "2GRAU"])
      expect(normalizeImportDegree(text), text).toBe(2);
    for (const text of ["2x", "grau 2", "2 faixa", "222"])
      expect(normalizeImportDegree(text), text).toBe(text);
  });
});
