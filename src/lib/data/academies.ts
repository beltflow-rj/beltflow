import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { requireUser } from "@/lib/auth/session";
import type { AcademyRole, MembershipStatus } from "@/lib/permissions/roles";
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
 * Sem vínculo → 404 (não revelamos se a academia existe).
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

  if (error || !data) notFound();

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
};

export async function getTeam(academyId: string): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_memberships")
    .select(
      "id, user_id, role, status, created_at, profiles!academy_memberships_user_id_fkey(full_name)",
    )
    .eq("academy_id", academyId)
    .neq("status", "removed")
    .order("created_at");

  if (error) throw new Error("Falha ao carregar a equipe.");
  return (data ?? []).map((m) => ({
    id: m.id,
    userId: m.user_id,
    fullName: m.profiles?.full_name || "Sem nome",
    role: m.role,
    status: m.status,
    createdAt: m.created_at,
  }));
}

export type PendingInvitation = {
  id: string;
  email: string;
  role: AcademyRole;
  expiresAt: string;
};

export async function getPendingInvitations(academyId: string): Promise<PendingInvitation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_invitations")
    .select("id, email, role, expires_at")
    .eq("academy_id", academyId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  // Sem permissão (RLS) o resultado é vazio, não erro.
  if (error) throw new Error("Falha ao carregar convites.");
  return (data ?? []).map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    expiresAt: i.expires_at,
  }));
}
