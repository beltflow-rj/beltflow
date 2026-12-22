import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PreviewStep } from "@/components/import/student-import-flow";
import type { ImportPreviewData } from "@/features/students/import-actions";
import { translateDbError } from "@/lib/errors";
import { parseCsv } from "@/lib/import/csv";
import {
  autoMapColumns,
  importCounts,
  type ImportOutcome,
  prepareImportRows,
} from "@/lib/import/students";

// Revisão antes do piloto (C1 e C2): a etapa 3 da importação como a pessoa a vê. O aviso das linhas sem
// data de matrícula fica acima da lista, e a data no futuro aparece junto com os outros problemas.

const TODAY = "2026-12-22";

/** A prévia de uma planilha, com o que o banco respondeu de cada linha. */
function previewOf(
  csv: string,
  results: [ImportOutcome, string?][],
  today: string | null = TODAY,
): ImportPreviewData {
  const table = parseCsv(csv);
  const mapping = autoMapColumns(table.headers);
  const { rows, lines, exampleLine } = prepareImportRows(table, mapping);
  const preview = results.map(([outcome, errorKey], index) => ({
    rowNumber: index + 1,
    outcome,
    errorKey: errorKey ?? null,
    errorMessage: errorKey ? translateDbError({ message: errorKey }) : null,
    studentId: null,
  }));
  return {
    step: "preview",
    fileName: "alunos.csv",
    table,
    mapping,
    missing: [],
    rows,
    lines,
    exampleLine,
    maxDegrees: {},
    today,
    preview,
    counts: importCounts(preview),
  };
}

const render = (data: ImportPreviewData) =>
  renderToStaticMarkup(
    createElement(PreviewStep, {
      data,
      commitError: null,
      committing: false,
      onCommit: () => {},
      onRemap: () => {},
    }),
  );

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** O texto do aviso, ou null quando a tela não o mostra. */
const notice = (html: string) => {
  const match = /<p[^>]*data-import-missing-enrollment[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return match ? text(match[1]!) : null;
};

describe("aviso das linhas sem data de matrícula", () => {
  it("aparece antes da lista, com quantas são", () => {
    const html = render(
      previewOf(
        "Aluno;Nasc.;Data de matrícula\nAna;10/05/1990;\nBia;11/05/1991;01/02/2024\nCaio;12/05/1992;\n",
        [["create"], ["create"], ["create"]],
      ),
    );
    expect(notice(html)).toBe(
      "2 linhas estão sem data de matrícula. Os alunos entram com a data de hoje, mas não contam como matrículas novas em Resultados. Se a data é outra, preencha na planilha e envie de novo.",
    );
    expect(html.indexOf("data-import-missing-enrollment")).toBeLessThan(
      html.indexOf("data-import-rows"),
    );
    expect(text(html)).toContain("Importar 3 alunos");
  });

  it("sem a coluna na planilha, lembra que dá para ligar", () => {
    const html = render(previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["create"]]));
    expect(notice(html)).toContain("ligue a coluna da data ou preencha na planilha");
  });

  it("não aparece quando todas têm a data, nem quando ninguém entra", () => {
    expect(
      notice(render(previewOf("Aluno;Nasc.;Início\nAna;10/05/1990;01/02/2024\n", [["create"]]))),
    ).toBeNull();
    expect(
      notice(
        render(
          previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["duplicate", "import_duplicate_existing"]]),
        ),
      ),
    ).toBeNull();
  });
});

describe("data de matrícula no futuro", () => {
  const csv = "Aluno;Nasc.;Telefone;Início\nAna;10/05/1990;123;23/12/2026\n";
  const enrolledError = translateDbError({ message: "import_enrolled_on_invalid" });

  it("sai na mesma linha do outro erro, pelo dia de hoje da academia", () => {
    const errors: [ImportOutcome, string][] = [["error", "import_phone_invalid"]];
    expect(text(render(previewOf(csv, errors)))).toContain(enrolledError);
    // No dia 23 a data já vale; sem o dia, quem acusa é o banco.
    expect(text(render(previewOf(csv, errors, "2026-12-23")))).not.toContain(enrolledError);
    expect(text(render(previewOf(csv, errors, null)))).not.toContain(enrolledError);
  });

  it("recusada pelo banco, a linha fica com erro e não entra", () => {
    const html = render(
      previewOf("Aluno;Nasc.;Início\nAna;10/05/1990;23/12/2026\n", [
        ["error", "import_enrolled_on_invalid"],
      ]),
    );
    expect(text(html)).toContain(enrolledError);
    expect(text(html)).toContain("Nenhum aluno novo para importar nesta planilha.");
    expect(notice(html)).toBeNull();
  });
});
