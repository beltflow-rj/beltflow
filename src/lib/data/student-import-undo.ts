import "server-only";

import { z } from "zod";

import { dbUuid } from "@/lib/actions/db";
import { dbErrorKey, translateDbError } from "@/lib/errors";
import { IMPORT_UNDO_DAYS, UNDO_KEEP_REASONS, type UndoRow } from "@/lib/import/undo";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 11b — desfazer uma importação de planilha. O academy_id vem SEMPRE de requireAcademy(slug); o banco
// (public.undo_student_import) confere de novo o papel, a academia da importação, o prazo e o uso de cada aluno.

const LOAD_ERROR = "Falha ao carregar as importações.";

export type RecentImport = {
  id: string;
  createdAt: string;
  by: string | null;
  /** Alunos que ela criou, inclusive os menores que entraram inativos. */
  created: number;
  undone: number;
};

/** As importações que ainda dá para desfazer, da mais nova para a mais antiga. Só as que criaram alguém. */
export async function listRecentImports(academyId: string): Promise<RecentImport[]> {
  const since = new Date(Date.now() - IMPORT_UNDO_DAYS * 86_400_000).toISOString();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_imports")
    .select(
      "id, created_at, created_count, inactive_minor_count, undone_count, profiles:created_by(full_name)",
    )
    .eq("academy_id", academyId)
    .gt("created_at", since)
    .order("created_at", { ascending: false });
  if (error) throw new Error(LOAD_ERROR);
  return data
    .map((i) => ({
      id: i.id,
      createdAt: i.created_at,
      by: i.profiles?.full_name || null,
      created: i.created_count + i.inactive_minor_count,
      undone: i.undone_count,
    }))
    .filter((i) => i.created > i.undone);
}

const rowSchema = z.object({
  student_id: dbUuid,
  full_name: z.string(),
  registration_number: z.number().int(),
  outcome: z.enum(["remove", "keep"]),
  reason: z.enum(UNDO_KEEP_REASONS).nullable(),
});

export type UndoResult =
  { ok: true; rows: UndoRow[] } | { ok: false; errorKey: string | null; message: string };

/** Sem `confirmed`, a prévia: quem sai e quem fica. Com ele, o que foi apagado de fato. */
export async function undoStudentImport(
  academyId: string,
  importId: string,
  /** null: só a prévia. Senão, os alunos que a pessoa viu sair. */
  confirmed: readonly string[] | null,
): Promise<UndoResult> {
  const id = uuidSchema.safeParse(importId);
  if (!id.success)
    return {
      ok: false,
      errorKey: "not_found",
      message: translateDbError({ message: "not_found" }),
    };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("undo_student_import", {
    p_academy_id: academyId,
    p_import_id: id.data,
    p_commit: confirmed !== null,
    ...(confirmed ? { p_confirmed: [...confirmed] } : {}),
  });
  if (error)
    return { ok: false, errorKey: dbErrorKey(error) ?? null, message: translateDbError(error) };
  const parsed = z.array(rowSchema).safeParse(data);
  if (!parsed.success) return { ok: false, errorKey: null, message: LOAD_ERROR };
  return {
    ok: true,
    rows: parsed.data.map((r) => ({
      studentId: r.student_id,
      fullName: r.full_name,
      registrationNumber: r.registration_number,
      reason: r.outcome === "remove" ? null : (r.reason ?? "edited"),
    })),
  };
}
