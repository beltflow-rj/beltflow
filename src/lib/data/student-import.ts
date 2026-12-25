import "server-only";

import { z } from "zod";

import { dbUuid, untyped } from "@/lib/actions/db";
import { dbErrorKey, translateDbError } from "@/lib/errors";
import type { KnownGuardian, KnownStudent, TeamEmail } from "@/lib/import/guardians";
import { IMPORT_OUTCOMES, type ImportPreviewRow, type ImportRow } from "@/lib/import/students";
import { fetchAllRows } from "@/lib/paging";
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
//   previewStudentImport(academyId, rows, noticeVersion, plansFrom) → ImportResult (nada é gravado)
//   commitStudentImport(academyId, rows, noticeVersion, plansFrom)  → ImportResult (grava numa
//                                                                     transação só)
//   plansFrom (Sprint 10d): o primeiro dia da cobrança, quando alguma linha traz plano.
//   listKnownGuardians(academyId, emails) → as fichas que a academia já tem com e-mails da planilha
//                                           (Sprint 16): o banco não diz de quem é a que ele reaproveita
//   listKnownStudents(academyId, emails)  → os alunos que já usam um deles
//   listTeamEmails(academyId, emails)     → quem é da equipe e usa um deles

const RESULT_ERROR = "Falha ao conferir a planilha.";

/**
 * O banco corta a consulta que passa do limite (statement_timeout, 8 s para quem está logado) e desfaz
 * tudo o que ela fez. Reenviar em partes não duplica ninguém: quem já está cadastrado é pulado.
 */
export const IMPORT_TIMEOUT =
  "A planilha demorou demais, e nada foi gravado. Divida o arquivo em partes de até 300 alunos e importe uma de cada vez.";

const resultRowSchema = z.object({
  row_number: z.number().int().positive(),
  outcome: z.enum(IMPORT_OUTCOMES),
  error_key: z.string().nullable(),
  student_id: dbUuid.nullable(),
  classes_added: z.number().int().nonnegative().nullable(),
  plan_linked: z.boolean().nullable(),
  belt_filled: z.boolean().nullable(),
});

/** Ou as linhas, ou o erro da chamada inteira (papel, academia suspensa, limite, arquivo vazio). */
export type ImportResult =
  { ok: true; rows: ImportPreviewRow[] } | { ok: false; errorKey: string | null; message: string };

async function callImport(
  academyId: string,
  rows: readonly ImportRow[],
  noticeVersion: string,
  commit: boolean,
  plansFrom: string | null,
): Promise<ImportResult> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("import_students", {
    p_academy_id: academyId,
    p_rows: rows,
    p_notice_version: noticeVersion,
    p_commit: commit,
    ...(plansFrom ? { p_plans_from: plansFrom } : {}),
  });
  if (error?.code === "57014")
    return { ok: false, errorKey: "import_timeout", message: IMPORT_TIMEOUT };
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
        classesAdded: row.classes_added ?? 0,
        planLinked: row.plan_linked ?? false,
        beltFilled: row.belt_filled ?? false,
      }))
      .sort((a, b) => a.rowNumber - b.rowNumber),
  };
}

/** A prévia: o que aconteceria com cada linha. Nada é gravado (p_commit = false). */
export function previewStudentImport(
  academyId: string,
  rows: readonly ImportRow[],
  noticeVersion: string,
  plansFrom: string | null = null,
): Promise<ImportResult> {
  return callImport(academyId, rows, noticeVersion, false, plansFrom);
}

/**
 * A gravação: as linhas `create`, `create_inactive_minor` e `completed` numa transação só, com o
 * `studentId` de cada uma, as turmas e os planos. As linhas são conferidas de novo pelo banco (a
 * prévia não vale como garantia: entre uma e outra alguém pode ter cadastrado o mesmo aluno ou
 * arquivado a turma).
 */
export function commitStudentImport(
  academyId: string,
  rows: readonly ImportRow[],
  noticeVersion: string,
  plansFrom: string | null = null,
): Promise<ImportResult> {
  return callImport(academyId, rows, noticeVersion, true, plansFrom);
}

/**
 * O responsável que a academia já tem com cada um destes e-mails: a ficha mais antiga, com o desempate de
 * public.import_students (data de criação e depois id), porque é a que o banco reaproveita. Lê em páginas todos
 * os que têm e-mail: mil endereços não cabem no filtro de uma consulta. Só os da planilha saem daqui.
 */
export async function listKnownGuardians(
  academyId: string,
  emails: ReadonlySet<string>,
): Promise<KnownGuardian[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("guardians")
        .select("email, full_name, phone", { count: "exact" })
        .eq("academy_id", academyId)
        .not("email", "is", null)
        .order("created_at")
        .order("id")
        .range(from, to),
    "Falha ao conferir os responsáveis já cadastrados.",
  );
  const known = new Map<string, KnownGuardian>();
  for (const { email, full_name, phone } of rows)
    if (email !== null && emails.has(email) && !known.has(email))
      known.set(email, { email, fullName: full_name, phone });
  return [...known.values()];
}

/**
 * Os alunos da academia que já usam um destes e-mails, menos os cancelados e os arquivados: os mesmos que a tela de
 * convites compara (listPortalPeople). Lê em páginas, pelo mesmo motivo de listKnownGuardians.
 */
export async function listKnownStudents(
  academyId: string,
  emails: ReadonlySet<string>,
): Promise<(KnownStudent & { birthDate: string })[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("students")
        .select("email, full_name, birth_date", { count: "exact" })
        .eq("academy_id", academyId)
        .is("archived_at", null)
        .neq("status", "cancelled")
        .not("email", "is", null)
        .order("id")
        .range(from, to),
    "Falha ao conferir os alunos já cadastrados.",
  );
  return rows.flatMap(({ email, full_name, birth_date }) =>
    email !== null && emails.has(email)
      ? [{ email, fullName: full_name, birthDate: birth_date }]
      : [],
  );
}

/**
 * Destes e-mails, os de quem é da equipe agora. O perfil não guarda o e-mail: ele vem do convite que a pessoa aceitou, e
 * os convites só dono e administrador leem (RLS), que são quem importa. Quem entrou sem convite fica de fora.
 */
export async function listTeamEmails(
  academyId: string,
  emails: ReadonlySet<string>,
): Promise<Omit<TeamEmail, "you">[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_memberships")
    .select(
      "id, profiles!academy_memberships_user_id_fkey(full_name, academy_invitations!academy_invitations_accepted_by_fkey(email))",
    )
    .eq("academy_id", academyId)
    .neq("status", "removed")
    .eq("profiles.academy_invitations.academy_id", academyId)
    .order("created_at");
  if (error) throw new Error("Falha ao conferir os e-mails da equipe.");
  const team = new Map<string, Omit<TeamEmail, "you">>();
  for (const { profiles } of data)
    for (const { email } of profiles.academy_invitations)
      if (emails.has(email)) team.set(email, { email, name: profiles.full_name });
  return [...team.values()];
}
