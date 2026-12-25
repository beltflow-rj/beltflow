// Sprint 10a — leitor de CSV próprio (contrato 10a, seção 2; sem biblioteca nova). Segue a RFC 4180:
// campos entre aspas podem ter o separador, aspas dobradas ("") e quebras de linha; CRLF, LF ou CR
// separam os registros. Detecta `;` (o padrão do Excel em português) ou `,` pela primeira linha,
// fora das aspas; tira o BOM do UTF-8. Sem dependência de servidor: roda também no navegador.
//
// Limites (plano, seção 3): até 1 MB de texto e 1.000 linhas de dados (a linha de cabeçalho não
// conta; linhas totalmente vazias, ou só com traços, são ignoradas). Passou disso, CsvError com a chave
// `import_too_many_rows` (a mesma do banco, traduzida em src/lib/errors.ts) ou `import_file_too_large`.

/** Maior arquivo aceito, em bytes (1 MB). */
export const CSV_MAX_BYTES = 1024 * 1024;
/** Mais linhas de dados por arquivo (o banco recusa acima disso com a mesma chave). */
export const CSV_MAX_ROWS = 1000;
/**
 * Mais colunas por linha. Conferido ANTES de alinhar as linhas ao cabeçalho: uma primeira linha com
 * centenas de milhares de separadores faria cada uma das 1.000 linhas virar um array desse tamanho e
 * derrubaria o servidor por falta de memória (revisão de segurança da 10a, SEG-M1).
 */
export const CSV_MAX_COLUMNS = 100;
/** Quantas letras de uma célula valem. O que passa é cortado, menos uma: é ela que diz que passou. */
export const CSV_CELL_MAX = 2_000;
/** O título de uma coluna: o que passa é cortado. Nenhum que a importação reconhece chega perto. */
export const CSV_HEADER_MAX = 200;

export type CsvSeparator = ";" | ",";

export type CsvTable = {
  separator: CsvSeparator;
  /** A primeira linha, aparada. */
  headers: string[];
  /** As linhas de dados, cada uma com o mesmo número de colunas do cabeçalho. */
  rows: string[][];
  /**
   * A linha de cada registro de dados na planilha, como o Excel numera (o cabeçalho costuma ser a
   * 1, e as linhas vazias contam): o mestre acha "Linha 4" na linha 4 do Excel (UX-M2).
   */
  lines: number[];
};

export type CsvErrorKey =
  | "import_empty"
  | "import_too_many_rows"
  | "import_too_many_columns"
  | "import_quotes_open"
  | "import_file_too_large"
  | "import_file_unreadable";

/** Onde a pessoa acha a célula: a linha, como o Excel numera, e a coluna (columnText; null: a linha é a dos títulos). */
export type CsvPlace = { line: number; column: string | null };

/** Erro do leitor, com a chave em português em src/lib/errors.ts ou em csvErrorMessage. */
export class CsvError extends Error {
  constructor(
    public readonly key: CsvErrorKey,
    public readonly place?: CsvPlace,
  ) {
    super(key);
    this.name = "CsvError";
  }
}

/** `coluna "Anotações"`, ou `coluna 5` quando ela não tem título. */
export function columnText(headers: readonly string[], index: number): string {
  const title = (headers[index] ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  return title ? `coluna "${title}"` : `coluna ${index + 1}`;
}

const BOM = "\uFEFF";

/** Tira o BOM do começo, se houver. */
export function stripBom(text: string): string {
  return text.startsWith(BOM) ? text.slice(BOM.length) : text;
}

/**
 * O separador da planilha: conta `;` e `,` na primeira linha, fora das aspas. Empate (inclusive
 * uma coluna só) fica com `;`, o padrão do Excel em português e o do nosso modelo.
 */
export function detectSeparator(text: string): CsvSeparator {
  let semicolons = 0;
  let commas = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      quoted = !quoted;
    } else if (!quoted) {
      if (char === "\n" || char === "\r") break;
      if (char === ";") semicolons += 1;
      else if (char === ",") commas += 1;
    }
  }
  return commas > semicolons ? "," : ";";
}

/** Os registros do texto, campo a campo (RFC 4180). Não apara nem descarta nada. */
export const parseCsvRecords = (text: string, separator: CsvSeparator): string[][] =>
  readRecords(text, separator).records;

/**
 * `openQuote`: onde aspas perdidas abriram uma célula e levaram para dentro dela o que vinha depois. Elas não fecham até
 * o fim do arquivo, ou fecham nas aspas de outra linha, com o texto dela logo a seguir.
 */
function readRecords(
  text: string,
  separator: CsvSeparator,
): { records: string[][]; openQuote: { record: number; field: number } | null } {
  const records: string[][] = [];
  let openQuote: { record: number; field: number } | null = null;
  const lost = () => (openQuote ??= { record: records.length, field: record.length });
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const endField = () => {
    record.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
  };
  while (i < text.length) {
    const char = text[i] as string;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        const ends = [separator, "\r", "\n", undefined].includes(text[i + 1]);
        if (!ends && /[\r\n]/.test(field)) lost();
      } else {
        field += char;
      }
      i += 1;
      continue;
    }
    if (char === '"') {
      // Aspas só abrem um campo no começo dele; no meio (ex.: 5" de altura) ficam como texto.
      if (field === "") quoted = true;
      else field += char;
    } else if (char === separator) {
      endField();
    } else if (char === "\r") {
      endRecord();
      if (text[i + 1] === "\n") i += 1;
    } else if (char === "\n") {
      endRecord();
    } else {
      field += char;
    }
    i += 1;
  }
  // Só na última célula, sem nada depois, elas não levaram nada.
  if (quoted && (/[\r\n]/.test(field.trimEnd()) || field.includes(separator))) lost();
  // Último registro sem quebra de linha no fim (um arquivo vazio não gera registro).
  if (field !== "" || record.length > 0) endRecord();
  return { records, openQuote };
}

/** Célula sem nada escrito. Só com traços também: é como muita planilha diz que não tem. */
export const isEmptyCell = (cell: string): boolean =>
  /^[-\s\u00ad\u200b-\u200d\u2010-\u2015\u2060\u2212]*$/.test(cell);

const isBlank = (record: string[]) => record.every(isEmptyCell);

/**
 * A célula comprida é um texto, ou são as linhas de baixo, que aspas perdidas levaram para dentro dela? São, se cada
 * linha de dentro tem as colunas da planilha. Cortada sem isto, os alunos sumiam sem ninguém saber.
 */
function holdsRows(cell: string, separator: CsvSeparator, columns: number): boolean {
  const inside = cell
    .split(/\r\n?|\n/)
    .slice(1, -1)
    .filter((line) => line.trim() !== "");
  return (
    columns > 1 &&
    inside.length > 0 &&
    inside.every((line) => line.split(separator).length >= columns)
  );
}

/**
 * Lê a planilha: cabeçalho na primeira linha não vazia, linhas de dados depois. As linhas ficam
 * com o número de colunas do cabeçalho (falta vira "", sobra é descartada). O texto comprido demais é cortado
 * (CSV_CELL_MAX): numa coluna que não entra em lugar nenhum, ele não atrapalha.
 */
export function parseCsv(input: string): CsvTable {
  if (new TextEncoder().encode(input).length > CSV_MAX_BYTES)
    throw new CsvError("import_file_too_large");
  const text = stripBom(input);
  const separator = detectSeparator(text);
  const { records: all, openQuote } = readRecords(text, separator);
  // Cada registro guarda a sua linha na planilha (a contagem inclui as linhas vazias).
  const records = all
    .map((record, index) => ({ record, line: index + 1 }))
    .filter(({ record }) => !isBlank(record));
  const [head, ...rest] = records;
  const first = head?.record;
  const quotesOpen = (line: number, field: number) =>
    new CsvError("import_quotes_open", {
      line,
      column: head && line > head.line ? columnText(head.record, field) : null,
    });
  if (openQuote) throw quotesOpen(openQuote.record + 1, openQuote.field);
  const data = rest.map(({ record }) => record);
  if (!first || data.length === 0) throw new CsvError("import_empty");
  if (data.length > CSV_MAX_ROWS) throw new CsvError("import_too_many_rows");
  if (first.length > CSV_MAX_COLUMNS) throw new CsvError("import_too_many_columns");
  const headers = first.map((cell) => cell.trim().slice(0, CSV_HEADER_MAX));
  for (const { record, line } of rest) {
    const swallower = record.findIndex(
      (cell) => cell.length > CSV_CELL_MAX && holdsRows(cell, separator, first.length),
    );
    if (swallower >= 0) throw quotesOpen(line, swallower);
  }
  // trim, e não /\s+$/: a expressão recomeça em cada espaço, e uma célula com 100 mil deles no meio prendia o servidor,
  // para todas as academias, por mais de dez segundos.
  const rows = data.map((record) =>
    headers.map((_, index) => (record[index] ?? "").trim().slice(0, CSV_CELL_MAX + 1)),
  );
  return { separator, headers, rows, lines: rest.map(({ line }) => line) };
}

/**
 * Os bytes do arquivo enviado como texto. O modelo é UTF-8; a planilha salva pelo Excel em
 * português costuma vir em Windows-1252 ("Cinza e branca", "Mãe"), então UTF-8 inválido é lido
 * de novo nessa codificação. Nada aqui interpreta o conteúdo.
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes.byteLength > CSV_MAX_BYTES) throw new CsvError("import_file_too_large");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("windows-1252").decode(bytes);
    } catch {
      throw new CsvError("import_file_unreadable");
    }
  }
}
