import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { decodeCsvBytes, parseCsv } from "@/lib/import/csv";
import { importEmails } from "@/lib/import/guardians";
import {
  autoMapColumns,
  importRowProblems,
  prepareImportRows,
  unusedColumns,
} from "@/lib/import/students";

// A planilha do ambiente de teste (docs/TEST_ENVIRONMENT.md) e do roteiro do fundador (docs/TEST_SCRIPT.md): se o
// modelo de importação mudar, ela tem de continuar mostrando o que o roteiro promete. Dez alunos entram; um fica de
// fora pelo ramal; dois responsáveis de famílias diferentes e dois adultos dividem e-mail; um aluno tem duas turmas.
describe("docs/test-data/alunos-ficticios.csv", () => {
  const table = parseCsv(decodeCsvBytes(readFileSync("docs/test-data/alunos-ficticios.csv")));
  const mapping = autoMapColumns(table.headers);
  const { rows, names } = prepareImportRows(table, mapping);
  const TODAY = "2026-12-25";

  it("tem todas as colunas reconhecidas, e só o telefone com ramal não entra", () => {
    expect(rows).toHaveLength(11);
    expect(unusedColumns(table, mapping)).toEqual([]);
    const refused = rows.filter((row) => importRowProblems(row, TODAY).length > 0);
    expect(refused.map((row) => row.full_name)).toEqual(["Olga Fictícia Ramos"]);
    expect(importRowProblems(refused[0]!, TODAY).map(({ message }) => message)).toEqual([
      "Telefone com ramal ou texto junto: deixe só o número, com DDD.",
    ]);
    expect(new Set(names.map((n) => n.className))).toEqual(
      new Set(["Adulto Noite", "Adulto Noite e Infantil", "Infantil"]),
    );
  });

  it("tem um e-mail de duas famílias e um de dois adultos", () => {
    const results = rows.map((row, index) => ({
      rowNumber: index + 1,
      outcome: importRowProblems(row, TODAY).length > 0 ? ("error" as const) : ("create" as const),
    }));
    const { conflicts, shared } = importEmails(rows, results, [], TODAY);
    expect(
      conflicts.map(({ email, keptName, lost }) => [email, keptName, lost.map((l) => l.name)]),
    ).toEqual([["familia@academia.test", "Helena Fictícia Dias", ["Jorge Fictício Reis"]]]);
    expect(shared.map(({ email, rowNumbers }) => [email, rowNumbers])).toEqual([
      ["casal@academia.test", [3, 4]],
    ]);
  });

  it("só tem gente fictícia: nome, e-mail .test e telefone com DDD que não existe", () => {
    for (const row of rows) {
      expect(row.full_name).toMatch(/Fictíci[ao]/);
      if (row.guardian_full_name) expect(row.guardian_full_name).toMatch(/Fictíci[ao]/);
      for (const email of [row.email, row.guardian_email])
        if (email) expect(email).toMatch(/@academia\.test$/);
      for (const phone of [row.phone, row.guardian_phone])
        if (phone) expect(phone).toMatch(/^\(?20/);
    }
  });
});
