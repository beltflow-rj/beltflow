import "server-only";

import type { BeltColor } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// DAL da ficha de professor. Roda com a sessão do usuário (a RLS de instructors mostra só a academia
// de que ele faz parte) e filtra a academia que requireAcademy resolveu da URL, nunca a do cliente.

export type Instructor = {
  id: string;
  fullName: string;
  belt: BeltColor | null;
  degree: number | null;
  active: boolean;
  membershipId: string | null;
  /** Última mudança, no texto que o banco devolve (sem Date): a edição compara com a de agora. */
  updatedAt: string;
};

export async function listInstructors(academyId: string): Promise<Instructor[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("instructors")
    .select("id, full_name, belt, degree, active, membership_id, updated_at")
    .eq("academy_id", academyId)
    .order("active", { ascending: false })
    .order("full_name");
  if (error) throw new Error("Falha ao carregar professores.");
  return (data ?? []).map((i) => ({
    id: i.id,
    fullName: i.full_name,
    belt: i.belt,
    degree: i.degree,
    active: i.active,
    membershipId: i.membership_id,
    updatedAt: i.updated_at,
  }));
}

/** O `updatedAt` de agora de uma ficha desta academia; null se ela não é daqui ou não existe. */
export async function instructorUpdatedAt(
  academyId: string,
  instructorId: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("instructors")
    .select("updated_at")
    .eq("academy_id", academyId)
    .eq("id", instructorId)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o professor.");
  return data?.updated_at ?? null;
}
