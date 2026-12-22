import "server-only";

import { z } from "zod";

import { dbTimestamp, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import type { AcademyRole } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

// Os convites que ninguém aceitou ainda (revisão antes do piloto, frente "acesso"). Os da equipe vêm
// da tabela, pela RLS (só dono e admin da academia leem). Os de dono vêm de uma função só da
// plataforma: ela não é da equipe de nenhuma academia, e a RLS não a deixa ler convites. O link nunca
// aparece aqui: o banco guarda só o hash.

/** Um convite da equipe esperando o aceite. */
export type TeamInvitation = {
  id: string;
  email: string;
  role: AcademyRole;
  expiresAt: string;
  /** Nome de quem convidou; null quando a pessoa não divide mais a academia com quem lê. */
  invitedByName: string | null;
};

/** Os convites da equipe que ainda valem, do mais novo ao mais antigo. */
export async function getTeamInvitations(academyId: string): Promise<TeamInvitation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_invitations")
    .select("id, email, role, expires_at, profiles!academy_invitations_invited_by_fkey(full_name)")
    .eq("academy_id", academyId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  // Sem permissão (RLS) o resultado é vazio, não erro.
  if (error) throw new Error("Falha ao carregar os convites.");
  return (data ?? []).map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    expiresAt: i.expires_at,
    invitedByName: i.profiles?.full_name || null,
  }));
}

/** O convite de dono de uma academia que ainda está sem dono. */
export type OwnerInvitation = { academyId: string } & (
  { state: "none" } | { state: "pending" | "expired"; email: string; expiresAt: string }
);

const ownerInvitationSchema = z
  .discriminatedUnion("state", [
    z.object({ academy_id: dbUuid, state: z.literal("none") }),
    z.object({
      academy_id: dbUuid,
      state: z.enum(["pending", "expired"]),
      email: z.string().min(1),
      expires_at: dbTimestamp,
    }),
  ])
  .transform((r): OwnerInvitation =>
    r.state === "none"
      ? { academyId: r.academy_id, state: r.state }
      : { academyId: r.academy_id, state: r.state, email: r.email, expiresAt: r.expires_at },
  );

const OWNERS_ERROR = "Falha ao carregar os convites de dono.";

/**
 * As academias sem dono ativo e o convite de dono de cada uma, da mais nova para a mais antiga. Só a
 * equipe BeltFlow: a página confere antes, e a função do banco confere platform_admins de novo.
 */
export async function platformOwnerInvitations(): Promise<OwnerInvitation[]> {
  const { data, error } = await untyped(await createClient()).rpc("platform_owner_invitations");
  if (error) throw new Error(OWNERS_ERROR);
  return parseRows(ownerInvitationSchema, data, OWNERS_ERROR);
}
