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
  | "import_file_too_large"
  | "import_file_unreadable";

/** Erro do leitor, com a chave em português em src/lib/errors.ts. */
export class CsvError extends Error {
  constructor(public readonly key: CsvErrorKey) {
    super(key);
    this.name = "CsvError";
  }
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
export function parseCsvRecords(text: string, separator: CsvSeparator): string[][] {
  const records: string[][] = [];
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
  // Último registro sem quebra de linha no fim (um arquivo vazio não gera registro).
  if (field !== "" || record.length > 0) endRecord();
  return records;
}

/** Célula sem nada escrito. Só com traços também: é como muita planilha diz que não tem. */
export const isEmptyCell = (cell: string): boolean =>
  /^[-\s\u00ad\u200b-\u200d\u2010-\u2015\u2060\u2212]*$/.test(cell);

const isBlank = (record: string[]) => record.every(isEmptyCell);

/**
 * Lê a planilha: cabeçalho na primeira linha não vazia, linhas de dados depois. As linhas ficam
 * com o número de colunas do cabeçalho (falta vira "", sobra é descartada).
 */
export function parseCsv(input: string): CsvTable {
  if (new TextEncoder().encode(input).length > CSV_MAX_BYTES)
    throw new CsvError("import_file_too_large");
  const text = stripBom(input);
  const separator = detectSeparator(text);
  // Cada registro guarda a sua linha na planilha (a contagem inclui as linhas vazias).
  const records = parseCsvRecords(text, separator)
    .map((record, index) => ({ record, line: index + 1 }))
    .filter(({ record }) => !isBlank(record));
  const [head, ...rest] = records;
  const first = head?.record;
  const data = rest.map(({ record }) => record);
  if (!first || data.length === 0) throw new CsvError("import_empty");
  if (data.length > CSV_MAX_ROWS) throw new CsvError("import_too_many_rows");
  if (first.length > CSV_MAX_COLUMNS) throw new CsvError("import_too_many_columns");
  const headers = first.map((cell) => cell.trim());
  // trim, e não /\s+$/: a expressão recomeça em cada espaço, e uma célula com 100 mil deles no meio prendia o servidor,
  // para todas as academias, por mais de dez segundos.
  const rows = data.map((record) => headers.map((_, index) => (record[index] ?? "").trim()));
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
