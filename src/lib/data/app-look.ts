import "server-only";

import type { AppLook, AppLookStatus } from "@/lib/app-look/domain";
import { lookFrom } from "@/lib/public/app";
import { createClient } from "@/lib/supabase/server";
import { slugSchema } from "@/lib/validations/schemas";

// Sprint 20a — a aparência do aplicativo do lado de quem trabalha nela: a equipe BeltFlow (o editor) e a da academia (a
// aprovação). A RLS deixa ler os membros da academia e a equipe BeltFlow. O que o visitante vê é src/lib/public/app.ts.

const APP_ERROR = "Falha ao carregar o aplicativo da academia.";

export type AppLookVersion = {
  id: string;
  shortName: string;
  appName: string;
  color: string;
  iconSet: string | null;
  status: AppLookStatus;
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
  /** null enquanto não há ícone. */
  look: AppLook | null;
};

export type AcademyAppLooks = {
  /** Em preparo ou esperando o dono. */
  open: AppLookVersion | null;
  /** A que vale nos celulares. */
  published: AppLookVersion | null;
};

export async function getAcademyAppLooks(academyId: string): Promise<AcademyAppLooks> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_app_looks")
    .select(
      "id, short_name, app_name, color, icon_set, status, submitted_at, approved_at, updated_at",
    )
    .eq("academy_id", academyId)
    .neq("status", "replaced");
  if (error) throw new Error(APP_ERROR);
  const versions = data.map((row): AppLookVersion => ({
    id: row.id,
    shortName: row.short_name,
    appName: row.app_name,
    color: row.color,
    iconSet: row.icon_set,
    status: row.status as AppLookStatus,
    submittedAt: row.submitted_at,
    approvedAt: row.approved_at,
    updatedAt: row.updated_at,
    look: row.icon_set
      ? lookFrom(row.short_name, row.app_name, row.color, `${academyId}/${row.icon_set}`)
      : null,
  }));
  return {
    open: versions.find((v) => v.status !== "published") ?? null,
    published: versions.find((v) => v.status === "published") ?? null,
  };
}

export type PlatformAcademyApp = AcademyAppLooks & {
  academy: { id: string; name: string; slug: string };
};

/** Para a equipe BeltFlow, pelo slug. null: endereço inválido ou academia que a conta não enxerga. */
export async function getPlatformAcademyApp(slug: string): Promise<PlatformAcademyApp | null> {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data: academy, error } = await supabase
    .from("academies")
    .select("id, name, slug")
    .eq("slug", parsed.data)
    .maybeSingle();
  if (error) throw new Error(APP_ERROR);
  return academy ? { academy, ...(await getAcademyAppLooks(academy.id)) } : null;
}
