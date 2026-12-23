import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { decodeCsvBytes, parseCsv } from "@/lib/import/csv";
import {
  autoMapColumns,
  importRowProblems,
  prepareImportRows,
  unusedColumns,
} from "@/lib/import/students";

// A planilha do ambiente de teste (docs/TEST_ENVIRONMENT.md): se o modelo de importação mudar, ela
// tem de continuar entrando sem erro e sem coluna de fora.
describe("docs/test-data/alunos-ficticios.csv", () => {
  const table = parseCsv(decodeCsvBytes(readFileSync("docs/test-data/alunos-ficticios.csv")));
  const mapping = autoMapColumns(table.headers);

  it("tem todas as colunas reconhecidas e nenhum problema", () => {
    const { rows, names } = prepareImportRows(table, mapping);
    expect(rows).toHaveLength(10);
    expect(unusedColumns(table, mapping)).toEqual([]);
    expect(rows.flatMap((row) => importRowProblems(row, "2026-12-23"))).toEqual([]);
    expect(new Set(names.map((n) => n.className))).toEqual(new Set(["Adulto Noite", "Infantil"]));
  });

  it("só tem gente fictícia, pelo nome", () => {
    const { rows } = prepareImportRows(table, mapping);
    for (const row of rows) {
      expect(row.full_name).toMatch(/Fictíci[ao]/);
      if (row.guardian_full_name) expect(row.guardian_full_name).toMatch(/Fictíci[ao]/);
    }
  });
});
