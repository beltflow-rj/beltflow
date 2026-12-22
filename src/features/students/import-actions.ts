"use server";

import { revalidatePath } from "next/cache";

import {
  csvErrorMessage,
  IMPORT_FILE_AND_NOTICE_REQUIRED,
  IMPORT_FILE_FIELD,
  IMPORT_FILE_NAME_FIELD,
  IMPORT_FILE_REQUIRED,
  IMPORT_FILE_TOO_LARGE,
  IMPORT_FILE_TYPE,
  IMPORT_FORBIDDEN,
  IMPORT_INVALID,
  IMPORT_MAPPING_DUPLICATED,
  IMPORT_MAPPING_REQUIRED,
  IMPORT_NOTICE_REQUIRED,
  IMPORT_ROWS_FIELD,
  IMPORT_TABLE_FIELD,
  type ImportTable,
  importTableSchema,
  isCsvFile,
  noticeConfirmed,
  parseImportRows,
  parseJsonField,
  parseMapping,
} from "@/features/students/import-schemas";
import { requireAcademy } from "@/lib/data/academies";
import { getBeltSystems } from "@/lib/data/graduation";
import { commitStudentImport, previewStudentImport } from "@/lib/data/student-import";
import { getAcademySettings } from "@/lib/data/students";
import { type ActionState } from "@/lib/forms";
import { CSV_MAX_BYTES, CsvError, decodeCsvBytes, parseCsv } from "@/lib/import/csv";
import {
  annotateDuplicates,
  autoMapColumns,
  type BeltMaxDegrees,
  type ColumnMapping,
  duplicatedColumns,
  type ImportCounts,
  importCounts,
  type ImportFieldKey,
  type ImportPreviewRow,
  type ImportRow,
  missingRequiredFields,
  prepareImportRows,
} from "@/lib/import/students";
import { can } from "@/lib/permissions/roles";
import { DATA_NOTICE_VERSION, todayIn } from "@/lib/students/domain";

// Sprint 10a — Server Actions da importação de alunos (plano, seção 3; contrato 10a, seção 2).
// Regra de todas: a academia vem de requireAcademy(slug) (o slug da URL, pelo bind); NENHUM campo
// do formulário ou do arquivo escolhe a academia. Só dono e admin (can.importStudents, e o banco
// confere de novo, inclusive a academia suspensa e o limite de tentativas). O arquivo é lido aqui
// (tipo e tamanho no servidor) e não é guardado em lugar nenhum. A ciência dos dados é a mesma
// versão do cadastro (DATA_NOTICE_VERSION), mandada pelo servidor.
//
// API para a frente TELAS (useActionState, depois do bind do slug):
//   previewStudentImportAction(slug)  1ª vez: IMPORT_FILE_FIELD + IMPORT_NOTICE_FIELD. Colunas
//                                     reconhecidas → data.step = "preview". Faltou nome ou data de
//                                     nascimento → data.step = "mapping" (a tela mostra os seletores
//                                     mappingFieldName(k) com data.table.headers e manda de novo com
//                                     IMPORT_TABLE_FIELD = JSON.stringify(data.table), sem o arquivo).
//   commitStudentImportAction(slug)   IMPORT_ROWS_FIELD = JSON.stringify(data.rows) da prévia +
//                                     IMPORT_NOTICE_FIELD. data.preview traz o resultado gravado.
// Estado inicial: initialActionState (src/lib/forms.ts).

export type ImportStep = "mapping" | "preview";

export type ImportPreviewData = {
  step: ImportStep;
  /** O nome do arquivo enviado (só para mostrar). */
  fileName: string;
  /** A planilha lida, para religar as colunas sem mandar o arquivo de novo. */
  table: ImportTable;
  /** A ligação usada (automática ou a escolhida). */
  mapping: ColumnMapping;
  /** Campos obrigatórios sem coluna (na etapa "mapping"). */
  missing: ImportFieldKey[];
  /** As linhas normalizadas que vão para a confirmação (vazio na etapa "mapping"). */
  rows: ImportRow[];
  /** A linha da planilha de cada uma (como o Excel numera; UX-M2). */
  lines: number[];
  /** A linha de exemplo do modelo, ignorada (UX-A2); null quando não havia. */
  exampleLine: number | null;
  /** O grau máximo de cada faixa na regra da academia, para o aviso da prévia (UX-A3). */
  maxDegrees: BeltMaxDegrees;
  /** O dia de hoje na academia (AAAA-MM-DD), para as mensagens de cada linha; null se não deu para ler. */
  today: string | null;
  preview: ImportPreviewRow[];
  counts: ImportCounts;
};
export type ImportPreviewState = ActionState<ImportPreviewData>;

export type ImportCommitData = {
  rows: ImportRow[];
  preview: ImportPreviewRow[];
  counts: ImportCounts;
};
export type ImportCommitState = ActionState<ImportCommitData>;

function studentsPath(slug: string) {
  return `/app/${slug}/students`;
}

type TableRead =
  | { ok: true; table: ImportTable; fileName: string; fromFile: boolean }
  | { ok: false; message: string };

/** A planilha: do arquivo (1ª prévia) ou do JSON que voltou da tela (religar colunas). */
async function readTable(formData: FormData): Promise<TableRead> {
  const file = formData.get(IMPORT_FILE_FIELD);
  if (file instanceof File && file.size > 0) {
    if (!isCsvFile(file)) return { ok: false, message: IMPORT_FILE_TYPE };
    if (file.size > CSV_MAX_BYTES) return { ok: false, message: IMPORT_FILE_TOO_LARGE };
    try {
      const parsed = parseCsv(decodeCsvBytes(new Uint8Array(await file.arrayBuffer())));
      const table = importTableSchema.safeParse({
        headers: parsed.headers,
        rows: parsed.rows,
        lines: parsed.lines,
      });
      if (!table.success) return { ok: false, message: IMPORT_FILE_TYPE };
      return { ok: true, table: table.data, fileName: file.name.slice(0, 200), fromFile: true };
    } catch (error) {
      if (error instanceof CsvError) return { ok: false, message: csvErrorMessage(error.key) };
      throw error;
    }
  }
  const table = parseJsonField(formData.get(IMPORT_TABLE_FIELD), importTableSchema);
  if (table) {
    const name = formData.get(IMPORT_FILE_NAME_FIELD);
    return {
      ok: true,
      table,
      fileName: typeof name === "string" ? name.slice(0, 200) : "",
      fromFile: false,
    };
  }
  return {
    ok: false,
    message: formData.has(IMPORT_TABLE_FIELD) ? IMPORT_INVALID : IMPORT_FILE_REQUIRED,
  };
}

export async function previewStudentImportAction(
  slug: string,
  _prev: ImportPreviewState,
  formData: FormData,
): Promise<ImportPreviewState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.importStudents(membership.role)) return { status: "error", message: IMPORT_FORBIDDEN };
  if (!noticeConfirmed(formData)) {
    // Os dois avisos juntos quando faltam o arquivo e a ciência (UX-B3).
    const file = formData.get(IMPORT_FILE_FIELD);
    const noFile = !(file instanceof File && file.size > 0) && !formData.has(IMPORT_TABLE_FIELD);
    return {
      status: "error",
      message: noFile ? IMPORT_FILE_AND_NOTICE_REQUIRED : IMPORT_NOTICE_REQUIRED,
    };
  }

  const read = await readTable(formData);
  if (!read.ok) return { status: "error", message: read.message };
  const { table, fileName } = read;

  const mapping = read.fromFile
    ? autoMapColumns(table.headers)
    : parseMapping(formData, table.headers.length);
  if (!mapping) return { status: "error", message: IMPORT_INVALID };

  const base = {
    fileName,
    table,
    mapping,
    rows: [] as ImportRow[],
    lines: [] as number[],
    exampleLine: null as number | null,
    maxDegrees: {} as BeltMaxDegrees,
    today: null as string | null,
    preview: [] as ImportPreviewRow[],
    counts: importCounts([]),
  };
  const missing = missingRequiredFields(mapping);
  if (missing.length > 0) {
    // Da 1ª vez (o arquivo), é só a próxima etapa; depois da ligação manual, é um erro dela.
    const data = { ...base, step: "mapping" as const, missing };
    return read.fromFile
      ? { status: "success", data }
      : { status: "error", message: IMPORT_MAPPING_REQUIRED, data };
  }
  if (duplicatedColumns(mapping).length > 0)
    return {
      status: "error",
      message: IMPORT_MAPPING_DUPLICATED,
      data: { ...base, step: "mapping", missing: [] },
    };

  const { rows, lines, exampleLine } = prepareImportRows(table, mapping);
  const [maxDegrees, today] = await Promise.all([
    academyMaxDegrees(academy.id),
    academyToday(academy.id),
  ]);
  if (rows.length === 0) {
    // Só a linha de exemplo do modelo: nada para o banco conferir (UX-A2).
    return {
      status: "success",
      data: { ...base, step: "preview", missing: [], exampleLine, maxDegrees, today },
    };
  }
  const result = await previewStudentImport(academy.id, rows, DATA_NOTICE_VERSION);
  if (!result.ok) return { status: "error", message: result.message };
  const preview = annotateDuplicates(rows, result.rows);
  return {
    status: "success",
    data: {
      ...base,
      step: "preview",
      missing: [],
      rows,
      lines,
      exampleLine,
      maxDegrees,
      today,
      preview,
      counts: importCounts(preview),
    },
  };
}

/**
 * O grau máximo de cada faixa na regra de graduação da academia (o maior entre as trilhas). Só
 * para o aviso da prévia: sem a regra (falha ao ler), a prévia mostra o grau sem aviso.
 */
async function academyMaxDegrees(academyId: string): Promise<BeltMaxDegrees> {
  try {
    const out: BeltMaxDegrees = {};
    for (const system of await getBeltSystems(academyId))
      for (const level of system.levels)
        if (level.active) out[level.belt] = Math.max(out[level.belt] ?? 0, level.maxDegrees);
    return out;
  } catch {
    return {};
  }
}

/**
 * O dia de hoje no fuso da academia, para a prévia acusar a matrícula no futuro junto com os outros
 * problemas da linha. Quem recusa é o banco: sem o fuso (falha ao ler), fica só a mensagem dele.
 */
async function academyToday(academyId: string): Promise<string | null> {
  try {
    return todayIn((await getAcademySettings(academyId)).timezone);
  } catch {
    return null;
  }
}

export async function commitStudentImportAction(
  slug: string,
  _prev: ImportCommitState,
  formData: FormData,
): Promise<ImportCommitState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.importStudents(membership.role)) return { status: "error", message: IMPORT_FORBIDDEN };
  if (!noticeConfirmed(formData)) return { status: "error", message: IMPORT_NOTICE_REQUIRED };
  const rows = parseImportRows(formData.get(IMPORT_ROWS_FIELD));
  if (!rows) return { status: "error", message: IMPORT_INVALID };

  const result = await commitStudentImport(academy.id, rows, DATA_NOTICE_VERSION);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath(studentsPath(slug));
  const preview = annotateDuplicates(rows, result.rows);
  const counts = importCounts(preview);
  return {
    status: "success",
    message: counts.toCreate === 1 ? "1 aluno importado." : `${counts.toCreate} alunos importados.`,
    data: { rows, preview, counts },
  };
}
