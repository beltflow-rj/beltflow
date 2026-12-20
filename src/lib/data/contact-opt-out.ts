import "server-only";

import { z } from "zod";

import { untyped } from "@/lib/actions/db";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 08a — leitura do "Não quer mensagens" (students.contact_opt_out e
// guardians.contact_opt_out) para o interruptor da ficha do aluno e do responsável. Adaptação
// mínima da frente TELAS: o DAL da frente APP (src/lib/data/actions.ts) não lê essas colunas. Só
// leitura, pela RLS de sempre das tabelas; quem muda é set_contact_opt_out (dono e admin).
// `untyped` até a frente BANCO regenerar src/types/database.ts com as colunas novas.

const row = z.object({ contact_opt_out: z.boolean().nullish() });

/**
 * O cadastro pediu para não receber mensagens? null: não achou (outra academia, apagado) ou a
 * coluna ainda não existe no banco; a tela então não mostra o interruptor.
 */
export async function getContactOptOut(
  academyId: string,
  subjectType: "student" | "guardian",
  subjectId: string,
): Promise<boolean | null> {
  if (!uuidSchema.safeParse(academyId).success || !uuidSchema.safeParse(subjectId).success)
    return null;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase
    .from(subjectType === "student" ? "students" : "guardians")
    .select("contact_opt_out")
    .eq("academy_id", academyId)
    .eq("id", subjectId)
    .maybeSingle();
  if (error || !data) return null;
  const parsed = row.safeParse(data);
  return parsed.success ? parsed.data.contact_opt_out === true : null;
}
