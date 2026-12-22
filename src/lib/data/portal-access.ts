import "server-only";

import { isUuid } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { type GuardianRelationship, isMinor, todayIn } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// Sprint 07a — o lado da EQUIPE do portal: a situação do acesso de um aluno ou de um responsável
// (sem acesso, convite pendente com validade, ativo desde) e a lista para o filtro "Acesso ao
// portal" da lista de alunos. Leitura pela sessão da equipe: a RLS de portal_invitations deixa só
// dono, admin e professor (can.seePortalAccess) lerem, e só da própria academia; o token_hash nem
// tem grant. O academyId vem de requireAcademy (a URL), nunca do formulário.

/** A situação do acesso (o mesmo formato de PortalAccessState, em components/portal-access/view). */
export type PortalAccess =
  | { state: "none" }
  | { state: "pending"; invitationId: string; expiresAt: string }
  | { state: "active"; since: string | null };

type InvitationRow = {
  id: string;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
};

/**
 * A situação a partir da conta ligada ao cadastro (profile_id) e dos convites dele, do mais novo ao
 * mais antigo (exportada para o teste):
 * - conta ligada → ativo, desde o aceite do convite que ligou ESTA conta (null se não houver, por
 *   exemplo um vínculo feito antes do convite);
 * - senão, o convite mais novo sem aceite e sem revogação → pendente (inclusive vencido: a tela
 *   mostra "Convite vencido" e oferece um novo);
 * - senão → sem acesso.
 */
export function portalAccessFrom(
  profileId: string | null,
  invitations: readonly InvitationRow[],
): PortalAccess {
  if (profileId) {
    const accepted = invitations.find((i) => i.accepted_at && i.accepted_by === profileId);
    return { state: "active", since: accepted?.accepted_at ?? null };
  }
  const pending = invitations.find((i) => !i.accepted_at && !i.revoked_at);
  return pending
    ? { state: "pending", invitationId: pending.id, expiresAt: pending.expires_at }
    : { state: "none" };
}

const INVITATION_COLUMNS = "id, expires_at, accepted_at, accepted_by, revoked_at";

async function invitationsFor(
  academyId: string,
  column: "student_id" | "guardian_id",
  targetId: string,
): Promise<InvitationRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("portal_invitations")
    .select(INVITATION_COLUMNS)
    .eq("academy_id", academyId)
    .eq(column, targetId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  return data ?? [];
}

const NO_ACCESS: PortalAccess = { state: "none" };

/**
 * Situação do acesso de um aluno ao portal. Aluno que não é desta academia (ou id inválido) dá
 * "sem acesso": a página já confere o aluno antes, e isto não revela nada de outra academia.
 */
export async function getStudentPortalAccess(
  academyId: string,
  studentId: string,
): Promise<PortalAccess> {
  if (!isUuid(studentId)) return NO_ACCESS;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select("profile_id")
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  if (!data) return NO_ACCESS;
  return portalAccessFrom(
    data.profile_id,
    await invitationsFor(academyId, "student_id", studentId),
  );
}

/** Um vínculo do responsável com um aluno, com a conferência (plano, 3.2). */
export type GuardianPortalLink = {
  studentId: string;
  studentName: string;
  relationship: GuardianRelationship;
  isLegal: boolean;
  /** Menor de 18 hoje, no fuso da academia: só assim o responsável vê o aluno no portal. */
  minor: boolean;
  /** Aluno cancelado: sai do portal na hora, e o vínculo continua conferido. */
  inactive: boolean;
  verifiedAt: string | null;
  /** Nome de quem conferiu (profiles, pela RLS: só quem divide academia); null se não visível. */
  verifiedByName: string | null;
};

export type GuardianPortalAccess = { access: PortalAccess; links: GuardianPortalLink[] };

/**
 * Situação do acesso de um responsável e os vínculos dele com a conferência. Responsável que não é
 * desta academia (ou id inválido) dá "sem acesso" e nenhum vínculo.
 */
export async function getGuardianPortalAccess(
  academyId: string,
  guardianId: string,
): Promise<GuardianPortalAccess> {
  if (!isUuid(guardianId)) return { access: NO_ACCESS, links: [] };
  const supabase = await createClient();
  const { data: guardian, error } = await supabase
    .from("guardians")
    .select("profile_id")
    .eq("academy_id", academyId)
    .eq("id", guardianId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  if (!guardian) return { access: NO_ACCESS, links: [] };

  const [invitations, settings, linksResult] = await Promise.all([
    invitationsFor(academyId, "guardian_id", guardianId),
    getAcademySettings(academyId),
    supabase
      .from("student_guardians")
      .select(
        "student_id, relationship, is_legal_guardian, verified_at, verified_by, students!inner(full_name, birth_date, status, archived_at)",
      )
      .eq("academy_id", academyId)
      .eq("guardian_id", guardianId),
  ]);
  if (linksResult.error) throw new Error("Falha ao carregar os vínculos.");
  const rows = linksResult.data ?? [];

  const verifierIds = [
    ...new Set(rows.map((r) => r.verified_by).filter((id): id is string => id !== null)),
  ];
  const names = new Map<string, string>();
  if (verifierIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", verifierIds);
    for (const p of profiles ?? []) if (p.full_name) names.set(p.id, p.full_name);
  }

  const today = todayIn(settings.timezone);
  const links = rows
    .filter((r) => r.students.archived_at === null)
    .map((r) => ({
      studentId: r.student_id,
      studentName: r.students.full_name,
      relationship: r.relationship,
      isLegal: r.is_legal_guardian,
      minor: isMinor(r.students.birth_date, today),
      inactive: r.students.status === "cancelled",
      verifiedAt: r.verified_at,
      verifiedByName: r.verified_by ? (names.get(r.verified_by) ?? null) : null,
    }))
    .sort((a, b) => a.studentName.localeCompare(b.studentName, "pt-BR"));

  return { access: portalAccessFrom(guardian.profile_id, invitations), links };
}

/**
 * O aluno (menor) é acompanhado no portal por algum responsável? Responsável legal, com o vínculo
 * conferido e com a conta ligada (acesso ativo). O aluno cancelado ou arquivado não é: ele sai do
 * portal na hora. Só para a frase da ficha da equipe: quem decide o que o responsável vê é o banco
 * (private.portal_can_see_student, que também confere a idade).
 */
export async function isFollowedByGuardian(academyId: string, studentId: string): Promise<boolean> {
  if (!isUuid(studentId)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_guardians")
    .select("guardian_id, guardians!inner(profile_id), students!inner(status, archived_at)")
    .eq("academy_id", academyId)
    .eq("student_id", studentId)
    .eq("is_legal_guardian", true)
    .not("verified_at", "is", null)
    .not("guardians.profile_id", "is", null)
    .neq("students.status", "cancelled")
    .is("students.archived_at", null)
    .limit(1);
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  return (data ?? []).length > 0;
}

/**
 * Ids dos alunos desta academia com convite do portal pendente e ainda válido (sem aceite, sem
 * revogação e sem vencer), para o filtro "Acesso ao portal" da lista de alunos. O convite vencido
 * não conta como pendente (na lista, o aluno fica em "Sem acesso"; a ficha mostra "Convite
 * vencido"). Vazio para quem não vê a situação (a RLS devolve zero linhas).
 */
export async function listPendingPortalStudentIds(
  academyId: string,
  now: Date = new Date(),
): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("portal_invitations")
    .select("student_id")
    .eq("academy_id", academyId)
    .eq("kind", "student")
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", now.toISOString());
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  return [
    ...new Set(
      (data ?? []).map((r) => r.student_id).filter((id): id is string => id !== null && isUuid(id)),
    ),
  ];
}
