// Sprint 10a — escritor de CSV próprio (contrato 10a, seção 2; sem biblioteca nova). Formato que o
// Excel em português abre direto: separador `;`, UTF-8 com BOM e quebra de linha CRLF. Campo com
// `;`, `,`, tab, aspas ou quebra de linha vai entre aspas (aspas dobradas por dentro).
//
// Injeção de fórmula (CSV/formula injection): uma célula que começa com `=`, `+`, `-`, `@`, tab ou
// CR seria lida como fórmula pela planilha (ex.: um nome de aluno "=HYPERLINK(...)"). Essas células
// ganham um apóstrofo na frente e ficam como texto. Vale para todo texto, inclusive o que veio do
// próprio banco. Números (JavaScript `number`) não passam pela proteção: -150 continua número.

export const CSV_SEPARATOR = ";";
export const CSV_NEWLINE = "\r\n";
export const CSV_BOM = "\uFEFF";

/** Caracteres que fazem a planilha tratar a célula como fórmula. */
const FORMULA_START = /^[=+\-@\t\r]/;

export type CsvCell = string | number | boolean | null | undefined;

/** O texto da célula, protegido contra fórmula. */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** Uma célula pronta para o arquivo (protegida e, se preciso, entre aspas). */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  const text =
    typeof value === "number"
      ? Number.isFinite(value)
        ? String(value)
        : ""
      : typeof value === "boolean"
        ? value
          ? "sim"
          : "não"
        : neutralizeFormula(value);
  // Vírgula e tab também vão entre aspas: o Excel em inglês abre o CSV separando por vírgula, e o
  // trecho depois de uma vírgula viraria outra célula, sem o apóstrofo (revisão da 10a, SEG-M2).
  return /[;,"\t\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Uma linha (sem a quebra). */
export function csvLine(cells: readonly CsvCell[]): string {
  return cells.map(csvCell).join(CSV_SEPARATOR);
}

/** O arquivo inteiro: BOM, cabeçalho e linhas, cada linha terminada em CRLF. */
export function toCsv(headers: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return CSV_BOM + [headers, ...rows].map((row) => csvLine(row) + CSV_NEWLINE).join("");
}
