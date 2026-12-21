import "server-only";

import { z } from "zod";

import { dbUuid, untyped } from "@/lib/actions/db";
import { dbErrorKey, translateDbError } from "@/lib/errors";
import { IMPORT_OUTCOMES, type ImportPreviewRow, type ImportRow } from "@/lib/import/students";
import { createClient } from "@/lib/supabase/server";

// Sprint 10a — o DAL da importação de alunos (contrato 10a, seções 1.2 e 2). As duas funções chamam
// public.import_students; o banco confere o papel (dono e admin), o guarda da academia suspensa, o
// limite de tentativas e valida cada linha de novo. O academy_id vem SEMPRE de requireAcademy(slug)
// em quem chama, nunca do formulário nem do arquivo.
//
// Tipos provisórios: enquanto src/types/database.ts não tiver import_students, o cliente vai sem
// tipo (`untyped`) e o retorno passa por Zod (formato inesperado vira erro genérico).
//
// API para a frente TELAS (via src/features/students/import-actions.ts):
//   previewStudentImport(academyId, rows, noticeVersion) → ImportResult (nada é gravado)
//   commitStudentImport(academyId, rows, noticeVersion)  → ImportResult (grava numa transação só)

const RESULT_ERROR = "Falha ao conferir a planilha.";

const resultRowSchema = z.object({
  row_number: z.number().int().positive(),
  outcome: z.enum(IMPORT_OUTCOMES),
  error_key: z.string().nullable(),
  student_id: dbUuid.nullable(),
});

/** Ou as linhas, ou o erro da chamada inteira (papel, academia suspensa, limite, arquivo vazio). */
export type ImportResult =
  { ok: true; rows: ImportPreviewRow[] } | { ok: false; errorKey: string | null; message: string };

async function callImport(
  academyId: string,
  rows: readonly ImportRow[],
  noticeVersion: string,
  commit: boolean,
): Promise<ImportResult> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("import_students", {
    p_academy_id: academyId,
    p_rows: rows,
    p_notice_version: noticeVersion,
    p_commit: commit,
  });
  if (error) {
    // Só a chave nossa (dbErrorKey) sai daqui: a mensagem bruta do banco nunca.
    return { ok: false, errorKey: dbErrorKey(error) ?? null, message: translateDbError(error) };
  }
  const parsed = z.array(resultRowSchema).safeParse(data ?? []);
  if (!parsed.success) return { ok: false, errorKey: null, message: RESULT_ERROR };
  return {
    ok: true,
    rows: parsed.data
      .map((row) => ({
        rowNumber: row.row_number,
        outcome: row.outcome,
        // No `duplicate`, a chave diz se a repetição é no arquivo ou na academia (UX-M1). Nas linhas
        // que entram, ela explica o caso (responsável que não é legal, responsável já cadastrado).
        errorKey: row.error_key ? (dbErrorKey({ message: row.error_key }) ?? null) : null,
        errorMessage:
          row.outcome === "error" ? translateDbError({ message: row.error_key ?? "" }) : null,
        studentId: row.student_id,
      }))
      .sort((a, b) => a.rowNumber - b.rowNumber),
  };
}

/** A prévia: o que aconteceria com cada linha. Nada é gravado (p_commit = false). */
export function previewStudentImport(
  academyId: string,
  rows: readonly ImportRow[],
  noticeVersion: string,
): Promise<ImportResult> {
  return callImport(academyId, rows, noticeVersion, false);
}

/**
 * A gravação: todas as linhas `create` e `create_inactive_minor` numa transação só, com o
 * `studentId` de cada uma. As linhas são conferidas de novo pelo banco (a prévia não vale como
 * garantia: entre uma e outra alguém pode ter cadastrado o mesmo aluno).
 */
export function commitStudentImport(
  academyId: string,
  rows: readonly ImportRow[],
  noticeVersion: string,
): Promise<ImportResult> {
  return callImport(academyId, rows, noticeVersion, true);
}
