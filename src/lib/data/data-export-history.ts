import "server-only";

import { z } from "zod";

import { dbTimestamp, parseRows, untyped } from "@/lib/actions/db";
import { createClient } from "@/lib/supabase/server";

// Sprint 10a — a última exportação dos dados da academia, para a tela Configurações → Exportar dados
// (contrato, seção 3: "a última exportação, data e quem fez"). Lê `data_exports` (só o dono, pela
// RLS) e o nome de quem exportou em `profiles` (a RLS só mostra quem divide academia com o usuário;
// quem saiu aparece como "Alguém que saiu da equipe"). A academia vem de requireAcademy(slug).
// Cliente sem tipo (`untyped`) até src/types/database.ts ter `data_exports`; todo retorno passa por
// Zod.

const rowSchema = z.object({ exported_at: dbTimestamp, exported_by: z.string().nullable() });
const profileSchema = z.object({ id: z.string(), full_name: z.string().nullable() });

export type LastDataExport = { exportedAt: string; exportedByName: string };

const LOAD_ERROR = "Falha ao carregar a última exportação.";

/** A exportação mais recente da academia, ou null se nunca houve (ou se não é o dono). */
export async function lastDataExport(academyId: string): Promise<LastDataExport | null> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase
    .from("data_exports")
    .select("exported_at, exported_by")
    .eq("academy_id", academyId)
    .order("exported_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(LOAD_ERROR);
  const [row] = parseRows(rowSchema, data, LOAD_ERROR);
  if (!row) return null;
  let name = "Alguém que saiu da equipe";
  if (row.exported_by) {
    const profiles = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", row.exported_by)
      .limit(1);
    if (!profiles.error) {
      const [p] = parseRows(profileSchema, profiles.data, LOAD_ERROR);
      if (p?.full_name) name = p.full_name;
    }
  }
  return { exportedAt: row.exported_at, exportedByName: name };
}
