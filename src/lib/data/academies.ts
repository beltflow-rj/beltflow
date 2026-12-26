import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { requireUser } from "@/lib/auth/session";
import { UNNAMED } from "@/lib/people";
import { type AcademyRole, type MembershipStatus, seesReceive } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { slugSchema } from "@/lib/validations/schemas";

export type AcademyContext = {
  academy: { id: string; name: string; slug: string };
  membership: { id: string; role: AcademyRole; permissions: string[] };
  user: { id: string; email: string; fullName: string };
};

export type MyAcademy = { id: string; name: string; slug: string; role: AcademyRole };

/** Academias em que o usuário tem vínculo ativo. O RLS garante o escopo. */
export const getMyAcademies = cache(async (): Promise<MyAcademy[]> => {
  const user = await requireUser("/app");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_memberships")
    .select("role, academies!inner(id, name, slug)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at");

  if (error) throw new Error("Falha ao carregar academias.");
  return (data ?? []).map((m) => ({
    id: m.academies.id,
    name: m.academies.name,
    slug: m.academies.slug,
    role: m.role,
  }));
});

/**
 * Resolve o tenant a partir do slug da URL e exige vínculo ativo do usuário.
 * Sem vínculo → 404 (não revelamos se a academia existe). Falha ao ler não é falta de vínculo:
 * lança, e quem é da academia não lê que ela não existe.
 * O academy_id usado pelas ações vem DAQUI, nunca do cliente.
 */
export const requireAcademy = cache(async (slug: string): Promise<AcademyContext> => {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) notFound();

  const user = await requireUser(`/app/${parsed.data}`);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("academy_memberships")
    .select("id, role, permissions, academies!inner(id, name, slug)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .eq("academies.slug", parsed.data)
    .maybeSingle();

  if (error) throw new Error("Falha ao carregar a academia.");
  if (!data) notFound();

  return {
    academy: { id: data.academies.id, name: data.academies.name, slug: data.academies.slug },
    membership: { id: data.id, role: data.role, permissions: data.permissions },
    user,
  };
});

export type TeamMember = {
  id: string;
  userId: string;
  fullName: string;
  role: AcademyRole;
  status: MembershipStatus;
  createdAt: string;
  /** Professor ativo com a marca "Registra pagamentos" (dono e financeiro registram sem ela). */
  recordsPayments: boolean;
};

export async function getTeam(academyId: string): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_memberships")
    .select(
      "id, user_id, role, status, created_at, permissions, profiles!academy_memberships_user_id_fkey(full_name)",
    )
    .eq("academy_id", academyId)
    .neq("status", "removed")
    .order("created_at");

  if (error) throw new Error("Falha ao carregar a equipe.");
  return (data ?? []).map((m) => ({
    id: m.id,
    userId: m.user_id,
    fullName: m.profiles?.full_name || UNNAMED,
    role: m.role,
    status: m.status,
    createdAt: m.created_at,
    recordsPayments: m.status === "active" && seesReceive(m.role, m.permissions),
  }));
}
