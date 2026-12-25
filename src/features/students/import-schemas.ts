import { z } from "zod";

import { dbDate, dbUuid } from "@/lib/actions/db";
import { translateDbError } from "@/lib/errors";
import {
  columnText,
  CSV_CELL_MAX,
  CSV_HEADER_MAX,
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
  type CsvError,
} from "@/lib/import/csv";
import { linesText } from "@/lib/import/guardians";
import {
  IMPORT_BILLING,
  IMPORT_MAX_CLASSES,
  IMPORT_MAX_NAMES,
  type ImportBilling,
} from "@/lib/import/links";
import {
  type ColumnMapping,
  emptyMapping,
  IMPORT_FIELD_KEYS,
  IMPORT_ROW_KEYS,
  type ImportFieldKey,
  type ImportRow,
  type ImportRowKey,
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
//   IMPORT_LINKS_FIELD    as respostas de "Turmas e planos" (JSON de LinkAnswers), com
//                         IMPORT_BILLING_FIELD (de quando se cobra). Sem IMPORT_LINKS_DONE_FIELD, a
//                         etapa volta com as listas lidas de novo e as respostas mantidas
//   IMPORT_CHILD_EMAILS_FIELD  "on": o e-mail na coluna do aluno menor é do responsável (a caixa da
//                         prévia). Vai com a planilha já lida; um arquivo novo começa sem ela
//   IMPORT_ROWS_FIELD     as linhas normalizadas (JSON, vem de data.rows) na confirmação, com
//                         IMPORT_PLANS_FROM_FIELD (data.plansFrom) quando algum aluno recebe plano
//   IMPORT_NOTICE_FIELD   a caixa de ciência dos dados ("on"), na prévia e na confirmação

export const IMPORT_FILE_FIELD = "file";
export const IMPORT_TABLE_FIELD = "table";
/** O nome do arquivo (só para mostrar), junto com IMPORT_TABLE_FIELD. */
export const IMPORT_FILE_NAME_FIELD = "fileName";
export const IMPORT_ROWS_FIELD = "rows";
export const IMPORT_NOTICE_FIELD = "dataNotice";
export const IMPORT_LINKS_FIELD = "links";
export const IMPORT_LINKS_DONE_FIELD = "linksDone";
export const IMPORT_BILLING_FIELD = "billing";
export const IMPORT_PLANS_FROM_FIELD = "plansFrom";
export const IMPORT_CHILD_EMAILS_FIELD = "childEmails";
/** O `accept` do input do arquivo. */
export const IMPORT_FILE_ACCEPT = ".csv,text/csv";

/** O nome do seletor da coluna de cada campo na etapa de ligar colunas. */
export function mappingFieldName(key: ImportFieldKey): string {
  return `map_${key}`;
}

// Mensagens da própria ação (o resto vem de src/lib/errors.ts, pelas chaves do banco e do leitor).
export const IMPORT_FILE_REQUIRED = "Escolha o arquivo da planilha (.csv).";
export const IMPORT_FILE_TYPE = "Envie a planilha em CSV. No Excel, use Salvar como e escolha CSV.";
/** O caminho no Excel em português; a versão antiga só tem a segunda opção. */
export const EXCEL_SAVE_AS =
  "Arquivo, Salvar como, CSV UTF-8 (delimitado por vírgulas) ou, na versão antiga, CSV (separado por vírgulas)";
/** A planilha do Excel sem exportar, vista na tela antes de enviar. */
export const IMPORT_FILE_XLSX = `Essa planilha é do Excel (.xlsx). Abra no Excel e use ${EXCEL_SAVE_AS}.`;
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
export const IMPORT_LINKS_REQUIRED =
  "Falta escolher a turma ou o plano de algum nome da planilha. Deixar sem também é uma escolha.";
export const IMPORT_LINKS_UNAVAILABLE =
  "Não foi possível carregar as turmas e os planos da academia. Tente de novo em instantes.";
export const IMPORT_PEOPLE_UNAVAILABLE =
  "Não foi possível conferir quem já está cadastrado. Tente de novo em instantes.";
export const IMPORT_FORBIDDEN = translateDbError({ message: "forbidden" });
export const IMPORT_CLASS_INVALID = translateDbError({ message: "import_class_invalid" });
export const IMPORT_PLAN_INVALID = translateDbError({ message: "import_plan_invalid" });
export const IMPORT_PLAN_FORBIDDEN = translateDbError({ message: "import_plan_forbidden" });

/** Arquivo de 0 bytes (um download cortado, por exemplo). */
export const IMPORT_FILE_EMPTY = "A planilha está vazia. Escolha outro arquivo.";
export const IMPORT_FILE_CHANGED =
  "A planilha mudou ou saiu do lugar depois de escolhida. Escolha o arquivo de novo.";

/** A mensagem de cada erro do leitor de CSV. */
export function csvErrorMessage({ key, place }: Pick<CsvError, "key" | "place">): string {
  switch (key) {
    case "import_quotes_open": {
      const where = place
        ? `Na linha ${place.line}${place.column ? `, ${place.column}` : ""}, as`
        : "As";
      return `${where} aspas abrem e não fecham, e o que vem depois foi parar dentro da mesma célula. Corrija essa célula na planilha e envie de novo. Se for só uma anotação comprida, encurte ou apague o texto.`;
    }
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
  if (file.size === 0) return IMPORT_FILE_EMPTY;
  if (file.size > CSV_MAX_BYTES) return IMPORT_FILE_TOO_LARGE;
  return null;
}

/**
 * O navegador ainda lê o arquivo escolhido? O Chromium não envia o que mudou no disco depois da escolha (quem corrige a
 * planilha salva por cima), e a falha pareceria ser da conexão.
 */
export const canReadFile = (file: Pick<File, "slice">): Promise<boolean> =>
  file
    .slice(0, 1)
    .arrayBuffer()
    .then(
      () => true,
      () => false,
    );

// ---------------------------------------------------------------------------- planilha e linhas
/** Como o leitor corta (parseCsv): a letra a mais diz que a célula passou do limite. */
const cell = z.string().max(CSV_CELL_MAX + 1);

/** A planilha que volta do navegador para religar as colunas. */
export const importTableSchema = z
  .object({
    headers: z.array(z.string().max(CSV_HEADER_MAX)).min(1).max(100),
    rows: z.array(z.array(cell).max(100)).min(1).max(CSV_MAX_ROWS),
    /** A linha da planilha de cada registro (como o Excel numera); opcional. Cada linha ocupa ao menos um byte. */
    lines: z.array(z.number().int().positive().max(CSV_MAX_BYTES)).max(CSV_MAX_ROWS).optional(),
  })
  .refine((t) => t.lines === undefined || t.lines.length === t.rows.length, {
    message: "lines",
  });
export type ImportTable = z.infer<typeof importTableSchema>;

/**
 * O texto que passa do limite numa coluna ligada: qual é ela e em que linhas da planilha. Null quando não há. Numa
 * coluna que não foi ligada a nada, ele não é usado e não impede a importação.
 */
export function longCellsMessage(table: ImportTable, mapping: ColumnMapping): string | null {
  for (const key of IMPORT_FIELD_KEYS) {
    const index = mapping[key];
    if (index === null) continue;
    const lines = table.rows.flatMap((cells, row) =>
      (cells[index] ?? "").length > CSV_CELL_MAX ? [table.lines?.[row] ?? row + 2] : [],
    );
    if (lines.length === 0) continue;
    const where = linesText(lines, (line) => line);
    const max = CSV_CELL_MAX.toLocaleString("pt-BR");
    const what =
      lines.length === 1
        ? `a ${where} passa de ${max} letras. Encurte esse texto`
        : `as ${where} passam de ${max} letras. Encurte esses textos`;
    return `Na ${columnText(table.headers, index)}, ${what} na planilha e envie de novo, ou ligue outra coluna.`;
  }
  return null;
}

const rowValue = z.union([z.string().max(CSV_CELL_MAX), z.number().finite()]);

/** Uma linha normalizada: só as chaves conhecidas (o resto é descartado). */
export const importRowSchema = z
  .object({
    ...(Object.fromEntries(IMPORT_ROW_KEYS.map((key) => [key, rowValue.optional()])) as Record<
      ImportRowKey,
      z.ZodOptional<typeof rowValue>
    >),
    class_ids: z.array(dbUuid).max(IMPORT_MAX_CLASSES).optional(),
    plan_id: dbUuid.optional(),
  })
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
    for (const key of IMPORT_ROW_KEYS) {
      const v = row[key];
      if (v !== undefined && v !== "") clean[key] = v;
    }
    if (row.class_ids?.length) clean.class_ids = row.class_ids;
    if (row.plan_id) clean.plan_id = row.plan_id;
    return clean;
  });
}

const linkAnswer = (ids: number) =>
  z.object({ name: z.string().max(2000), ids: z.array(dbUuid).max(ids) });

/** As respostas da etapa "Turmas e planos": até 5 turmas ou um plano por nome da planilha. */
export const linkAnswersSchema = z.object({
  classes: z.array(linkAnswer(IMPORT_MAX_CLASSES)).max(IMPORT_MAX_NAMES),
  plans: z.array(linkAnswer(1)).max(IMPORT_MAX_NAMES),
});
export type LinkAnswers = z.infer<typeof linkAnswersSchema>;

/** As respostas do campo IMPORT_LINKS_FIELD: vazias quando ele não veio, null se vier torto. */
export function parseLinkAnswers(formData: FormData): LinkAnswers | null {
  const raw = formData.get(IMPORT_LINKS_FIELD);
  return raw === null ? { classes: [], plans: [] } : parseJsonField(raw, linkAnswersSchema);
}

/** O e-mail na linha da criança é do responsável? Só a caixa da prévia diz que sim. */
export function childEmailsMoved(formData: FormData): boolean {
  return formData.get(IMPORT_CHILD_EMAILS_FIELD) === "on";
}

/** A pessoa terminou de escolher as turmas e os planos? */
export function linksDone(formData: FormData): boolean {
  return formData.get(IMPORT_LINKS_DONE_FIELD) === "on";
}

/** De quando se cobra. Sem resposta, vale o mês que vem (D-10d-3). */
export function parseBilling(formData: FormData): ImportBilling {
  const billing = z.enum(IMPORT_BILLING).safeParse(formData.get(IMPORT_BILLING_FIELD));
  return billing.success ? billing.data : "next_month";
}

/** O primeiro dia da cobrança que a prévia mostrou (AAAA-MM-DD), ou null. */
export function parsePlansFrom(formData: FormData): string | null {
  const day = dbDate.safeParse(formData.get(IMPORT_PLANS_FROM_FIELD));
  return day.success ? day.data : null;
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
