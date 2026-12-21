import "server-only";

import { z } from "zod";

import { dbTimestamp, dbUuid, untyped } from "@/lib/actions/db";
import { getTeam } from "@/lib/data/academies";
import { createClient } from "@/lib/supabase/server";

// Sprint 10a — a última exportação dos dados da academia, para a página de exportação ("data e quem
// fez"). Lê public.data_exports pela RLS (só o dono lê; contrato 10a, seção 1.3). Enquanto os tipos
// gerados não tiverem a tabela, o cliente vai sem tipo e o retorno passa por Zod.
//
// API para a frente TELAS: lastAcademyExport(academyId) → LastAcademyExport | null

export type LastAcademyExport = { exportedAt: string; exportedByName: string };

const rowSchema = z.object({ exported_at: dbTimestamp, exported_by: dbUuid.nullable() });

export async function lastAcademyExport(academyId: string): Promise<LastAcademyExport | null> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase
    .from("data_exports")
    .select("exported_at, exported_by")
    .eq("academy_id", academyId)
    .order("exported_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const row = rowSchema.safeParse(data);
  if (!row.success) return null;
  const team = await getTeam(academyId).catch(() => []);
  const person = team.find((member) => member.userId === row.data.exported_by);
  return {
    exportedAt: row.data.exported_at,
    exportedByName: person?.fullName ?? "Pessoa que saiu da equipe",
  };
}
