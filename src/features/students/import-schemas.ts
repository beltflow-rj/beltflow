import { z } from "zod";

import { translateDbError } from "@/lib/errors";
import { CSV_MAX_BYTES, CSV_MAX_ROWS, type CsvErrorKey } from "@/lib/import/csv";
import {
  type ColumnMapping,
  emptyMapping,
  IMPORT_FIELD_KEYS,
  type ImportFieldKey,
  type ImportRow,
} from "@/lib/import/students";

// Sprint 10a — validação das ações da importação de alunos (contrato 10a, seção 2), fora do arquivo
// "use server" para os testes e para as telas. NENHUM campo é academy_id: a academia vem do slug da
// URL (requireAcademy). O arquivo não é guardado: entre a prévia e a confirmação, as linhas já
// normalizadas voltam ao servidor no campo IMPORT_ROWS_FIELD e o banco valida tudo de novo.
//
// Campos dos formulários (os `name` dos inputs):
//   IMPORT_FILE_FIELD     o arquivo (input type="file", accept=IMPORT_FILE_ACCEPT), na 1ª prévia
//   IMPORT_TABLE_FIELD    a planilha já lida (JSON de ImportTable), para religar as colunas sem
//                         enviar o arquivo de novo (vem do estado da prévia: data.table), com
//                         IMPORT_FILE_NAME_FIELD (data.fileName)
//   mappingFieldName(k)   a coluna escolhida para o campo k ("" = nenhuma; senão o índice)
//   IMPORT_ROWS_FIELD     as linhas normalizadas (JSON, vem de data.rows) na confirmação
//   IMPORT_NOTICE_FIELD   a caixa de ciência dos dados ("on"), na prévia e na confirmação

export const IMPORT_FILE_FIELD = "file";
export const IMPORT_TABLE_FIELD = "table";
/** O nome do arquivo (só para mostrar), junto com IMPORT_TABLE_FIELD. */
export const IMPORT_FILE_NAME_FIELD = "fileName";
export const IMPORT_ROWS_FIELD = "rows";
export const IMPORT_NOTICE_FIELD = "dataNotice";
/** O `accept` do input do arquivo. */
export const IMPORT_FILE_ACCEPT = ".csv,text/csv";

/** O nome do seletor da coluna de cada campo na etapa de ligar colunas. */
export function mappingFieldName(key: ImportFieldKey): string {
  return `map_${key}`;
}

// Mensagens da própria ação (o resto vem de src/lib/errors.ts, pelas chaves do banco e do leitor).
export const IMPORT_FILE_REQUIRED = "Escolha o arquivo da planilha (.csv).";
export const IMPORT_FILE_TYPE = "Envie a planilha em CSV. No Excel, use Salvar como e escolha CSV.";
/** A planilha do Excel sem exportar, vista na tela antes de enviar. */
export const IMPORT_FILE_XLSX =
  "Essa planilha é do Excel (.xlsx). Abra no Excel e use Arquivo, Salvar como, CSV (separado por ponto e vírgula).";
export const IMPORT_FILE_TOO_LARGE =
  "O arquivo passa de 1 MB. Divida a planilha em partes menores e importe uma de cada vez.";
export const IMPORT_FILE_UNREADABLE =
  "Não foi possível ler o arquivo. Salve a planilha em CSV (UTF-8) e envie de novo.";
export const IMPORT_FILE_AND_NOTICE_REQUIRED =
  "Escolha o arquivo da planilha (.csv) e confirme que a academia avisou os alunos e responsáveis sobre o uso dos dados.";
export const IMPORT_NOTICE_REQUIRED =
  "Confirme que a academia avisou os alunos e responsáveis sobre o uso dos dados.";
export const IMPORT_INVALID = "A planilha mudou ou expirou. Envie o arquivo de novo.";
export const IMPORT_MAPPING_REQUIRED =
  "Escolha as colunas do nome completo e da data de nascimento para continuar.";
export const IMPORT_MAPPING_DUPLICATED = "Cada coluna pode ir para um campo só. Revise a ligação.";
export const IMPORT_FORBIDDEN = translateDbError({ message: "forbidden" });

/** A mensagem de cada erro do leitor de CSV. */
export function csvErrorMessage(key: CsvErrorKey): string {
  switch (key) {
    case "import_file_too_large":
      return IMPORT_FILE_TOO_LARGE;
    case "import_file_unreadable":
      return IMPORT_FILE_UNREADABLE;
    default:
      return translateDbError({ message: key });
  }
}

/** Tipos aceitos (o navegador manda vazio ou o do sistema; a extensão também vale). */
const CSV_TYPES = ["text/csv", "application/vnd.ms-excel", "text/plain", "application/csv", ""];

/** O arquivo enviado parece um CSV (tipo ou extensão)? O conteúdo é conferido ao ler. */
export function isCsvFile(file: { name: string; type: string }): boolean {
  const type = file.type.toLowerCase().split(";")[0]?.trim() ?? "";
  return CSV_TYPES.includes(type) && /\.(csv|txt)$/i.test(file.name);
}

export { CSV_MAX_BYTES as IMPORT_FILE_MAX_BYTES, CSV_MAX_ROWS as IMPORT_MAX_ROWS };

/**
 * O que a tela já sabe do arquivo escolhido, antes de enviar: a mensagem, ou null se ele pode ir. O
 * tamanho tem de ser visto aqui: acima do `bodySizeLimit` (next.config.ts) o Next recusa o envio
 * antes de a ação rodar, e a pessoa via um erro de conexão. A ação confere tudo de novo.
 */
export function chosenFileProblem(file: Pick<File, "name" | "size"> | null): string | null {
  if (!file) return IMPORT_FILE_REQUIRED;
  if (/\.xlsx?$/i.test(file.name)) return IMPORT_FILE_XLSX;
  if (file.size > CSV_MAX_BYTES) return IMPORT_FILE_TOO_LARGE;
  return null;
}

// ---------------------------------------------------------------------------- planilha e linhas
const cell = z.string().max(2000);

/** A planilha que volta do navegador para religar as colunas. */
export const importTableSchema = z
  .object({
    headers: z.array(z.string().max(200)).min(1).max(100),
    rows: z.array(z.array(cell).max(100)).min(1).max(CSV_MAX_ROWS),
    /** A linha da planilha de cada registro (como o Excel numera); opcional. */
    lines: z.array(z.number().int().positive().max(1_000_000)).max(CSV_MAX_ROWS).optional(),
  })
  .refine((t) => t.lines === undefined || t.lines.length === t.rows.length, {
    message: "lines",
  });
export type ImportTable = z.infer<typeof importTableSchema>;

const rowValue = z.union([z.string().max(2000), z.number().finite()]);

/** Uma linha normalizada: só as chaves conhecidas (o resto é descartado). */
export const importRowSchema = z
  .object(
    Object.fromEntries(IMPORT_FIELD_KEYS.map((key) => [key, rowValue.optional()])) as Record<
      ImportFieldKey,
      z.ZodOptional<typeof rowValue>
    >,
  )
  .strip();

export const importRowsSchema = z.array(importRowSchema).min(1).max(CSV_MAX_ROWS);

/** Teto do JSON que volta do navegador (as linhas normalizadas de até 1.000 alunos). */
export const IMPORT_JSON_MAX_CHARS = 2_500_000;

/** Lê o JSON de um campo e valida; null quando falta, é grande demais ou não bate com o esquema. */
export function parseJsonField<T>(
  value: FormDataEntryValue | null,
  schema: z.ZodType<T>,
): T | null {
  if (typeof value !== "string" || value.length === 0 || value.length > IMPORT_JSON_MAX_CHARS)
    return null;
  let json: unknown;
  try {
    json = JSON.parse(value);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** As linhas normalizadas do campo IMPORT_ROWS_FIELD, sem chaves vazias. */
export function parseImportRows(value: FormDataEntryValue | null): ImportRow[] | null {
  const rows = parseJsonField(value, importRowsSchema);
  if (!rows) return null;
  return rows.map((row) => {
    const clean: ImportRow = {};
    for (const key of IMPORT_FIELD_KEYS) {
      const v = row[key];
      if (v !== undefined && v !== "") clean[key] = v;
    }
    return clean;
  });
}

/**
 * A ligação manual das colunas (mappingFieldName de cada campo). `columns`: quantas colunas a
 * planilha tem. null quando algum seletor aponta para fora da planilha.
 */
export function parseMapping(formData: FormData, columns: number): ColumnMapping | null {
  const mapping = emptyMapping();
  for (const key of IMPORT_FIELD_KEYS) {
    const raw = formData.get(mappingFieldName(key));
    if (raw === null || raw === "") continue;
    if (typeof raw !== "string" || !/^\d{1,3}$/.test(raw)) return null;
    const index = Number(raw);
    if (index >= columns) return null;
    mapping[key] = index;
  }
  return mapping;
}

/** A pessoa marcou a ciência dos dados? */
export function noticeConfirmed(formData: FormData): boolean {
  return formData.get(IMPORT_NOTICE_FIELD) === "on";
}
