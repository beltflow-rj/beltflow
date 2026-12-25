import "server-only";

import {
  type ClassOption,
  ELIGIBLE_STUDENT_STATUSES,
  isUuid,
  listClassOptions,
} from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { fetchAllRows } from "@/lib/paging";
import {
  adultBornUntil,
  type GuardianRelationship,
  isMinor,
  nameKey,
  type StudentStatus,
  todayIn,
} from "@/lib/students/domain";
import {
  type InviteContact,
  inviteHour,
  type PortalInvitationSource,
  portalPeople,
  type PortalPerson,
  type PortalStudentSource,
  type PortalViewer,
  type VerifiedLink,
} from "@/lib/students/portal-people";
import { createClient } from "@/lib/supabase/server";

// Sprint 07a — o lado da EQUIPE do portal: a situação do acesso de um aluno ou de um responsável
// (sem acesso, convite pendente com validade, ativo desde) e a lista para o filtro "Acesso ao
// portal" da lista de alunos. Leitura pela sessão da equipe: a RLS de portal_invitations deixa só
// dono, admin e professor (can.seePortalAccess) lerem, e só da própria academia; o token_hash nem
// tem grant. O academyId vem de requireAcademy (a URL), nunca do formulário.

/** A situação do acesso (o mesmo formato de PortalAccessState, em components/portal-access/view). */
export type PortalAccess = (
  | { state: "none" }
  | { state: "pending"; invitationId: string; expiresAt: string }
  | { state: "active"; since: string | null }
) & {
  /** O outro cadastro da mesma pessoa na academia, com este e-mail: a mesma conta abre os dois. */
  twin?: "student" | "guardian";
};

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
 * A mesma pessoa no outro cadastro (o aluno adulto que também é responsável), com o mesmo nome e o mesmo
 * e-mail. Só para a frase embaixo do e-mail, nos formulários (emailChangeNote): se a leitura falhar, a frase
 * sai sem isso, e a ficha continua.
 */
async function twinOf(
  academyId: string,
  kind: "student" | "guardian",
  person: { full_name: string; email: string | null },
): Promise<PortalAccess["twin"]> {
  if (!person.email) return undefined;
  const supabase = await createClient();
  const guardians = () =>
    supabase
      .from("guardians")
      .select("full_name")
      .eq("academy_id", academyId)
      .eq("email", person.email!);
  const students = async () => {
    const { timezone } = await getAcademySettings(academyId);
    return supabase
      .from("students")
      .select("full_name")
      .eq("academy_id", academyId)
      .eq("email", person.email!)
      .is("archived_at", null)
      .neq("status", "cancelled")
      .lte("birth_date", adultBornUntil(todayIn(timezone)));
  };
  const { data } = await (kind === "student" ? guardians() : students());
  const same = data?.some((other) => nameKey(other.full_name) === nameKey(person.full_name));
  return same ? (kind === "student" ? "guardian" : "student") : undefined;
}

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
    .select("profile_id, full_name, email")
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  if (!data) return NO_ACCESS;
  const [invitations, twin] = await Promise.all([
    invitationsFor(academyId, "student_id", studentId),
    twinOf(academyId, "student", data),
  ]);
  return { ...portalAccessFrom(data.profile_id, invitations), twin };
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

export type GuardianPortalAccess = {
  access: PortalAccess;
  links: GuardianPortalLink[];
  /** O que "Desfazer" volta atrás (revoke_portal_access): também o vínculo com o aluno arquivado. */
  verified: VerifiedLink[];
};

/**
 * Situação do acesso de um responsável e os vínculos dele com a conferência. Responsável que não é
 * desta academia (ou id inválido) dá "sem acesso" e nenhum vínculo.
 */
export async function getGuardianPortalAccess(
  academyId: string,
  guardianId: string,
): Promise<GuardianPortalAccess> {
  if (!isUuid(guardianId)) return { access: NO_ACCESS, links: [], verified: [] };
  const supabase = await createClient();
  const { data: guardian, error } = await supabase
    .from("guardians")
    .select("profile_id, full_name, email")
    .eq("academy_id", academyId)
    .eq("id", guardianId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar o acesso ao portal.");
  if (!guardian) return { access: NO_ACCESS, links: [], verified: [] };

  const [invitations, twin, settings, linksResult] = await Promise.all([
    invitationsFor(academyId, "guardian_id", guardianId),
    twinOf(academyId, "guardian", guardian),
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
  const verified = rows
    .filter((r) => r.verified_at !== null)
    .map((r) => ({ id: r.student_id, name: r.students.full_name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  return {
    access: { ...portalAccessFrom(guardian.profile_id, invitations), twin },
    links,
    verified,
  };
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

// ---------------------------------------------------------------------------------------------
// Sprint 16 — Alunos → Convidar para o portal. Quem chama já conferiu o papel (dono e administrador);
// a RLS só entrega a própria academia.
// ---------------------------------------------------------------------------------------------

const PEOPLE_ERROR = "Falha ao carregar quem entra no portal.";

function stageOf(status: StudentStatus, changed: boolean): PortalStudentSource["stage"] {
  if ((ELIGIBLE_STUDENT_STATUSES as readonly StudentStatus[]).includes(status)) return "training";
  return changed ? "away" : "new";
}

/**
 * Quem entra no portal, com a situação de cada um, e as turmas de agora. O telefone só serve para achar a
 * mesma pessoa em duas fichas: portalPeople não o devolve, e para o navegador ele só vai no link do WhatsApp,
 * depois de criar o convite (getInviteContact). `openInvitations`: os convites que ainda dá para aceitar, por
 * onde a tela sabe se um link que ela criou continua valendo.
 */
export async function listPortalPeople(
  academyId: string,
  viewer: PortalViewer,
  now: Date = new Date(),
): Promise<{ people: PortalPerson[]; classes: ClassOption[]; openInvitations: string[] }> {
  const supabase = await createClient();
  const [students, former, invitations, verified, classes, { timezone }] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("students")
          .select(
            "id, full_name, birth_date, status, email, phone, profile_id, class_enrollments(class_id), student_status_events(id), student_guardians(relationship, verified_at, guardians!inner(id, full_name, email, phone, profile_id))",
            { count: "exact" },
          )
          .eq("academy_id", academyId)
          // O cancelado e o arquivado saem do portal na hora (private.portal_can_see_student).
          .is("archived_at", null)
          .neq("status", "cancelled")
          .is("class_enrollments.ends_on", null)
          .eq("student_guardians.is_legal_guardian", true)
          // Uma mudança de situação basta: separa quem parou de quem entrou inativo pela planilha.
          .not("student_status_events.from_status", "is", null)
          .limit(1, { referencedTable: "student_status_events" })
          .order("id")
          .range(from, to),
      PEOPLE_ERROR,
    ),
    // Quem saiu com a conta ainda ligada: o banco não deixa a mesma conta entrar em outra ficha da academia.
    fetchAllRows(
      (from, to) =>
        supabase
          .from("students")
          .select("id, full_name, email, archived_at", { count: "exact" })
          .eq("academy_id", academyId)
          .not("profile_id", "is", null)
          .or("status.eq.cancelled,archived_at.not.is.null")
          .order("id")
          .range(from, to),
      PEOPLE_ERROR,
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from("portal_invitations")
          .select("id, kind, student_id, guardian_id, created_by, created_at, expires_at", {
            count: "exact",
          })
          .eq("academy_id", academyId)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .order("id")
          .range(from, to),
      PEOPLE_ERROR,
    ),
    // O que "Desfazer" volta atrás: sem os filtros dos alunos, porque a função do banco também não os tem.
    fetchAllRows(
      (from, to) =>
        supabase
          .from("student_guardians")
          .select("guardian_id, student_id, students!inner(full_name)", { count: "exact" })
          .eq("academy_id", academyId)
          .not("verified_at", "is", null)
          .order("guardian_id")
          .order("student_id")
          .range(from, to),
      PEOPLE_ERROR,
    ),
    listClassOptions(academyId),
    getAcademySettings(academyId),
  ]);
  const today = todayIn(timezone, now);
  // A matrícula numa turma arquivada não conta: a turma não tem pílula, e a pessoa ficaria sem lugar.
  const current = new Set(classes.map((c) => c.id));
  const people = portalPeople(
    {
      students: students.map((s) => ({
        id: s.id,
        name: s.full_name,
        minor: isMinor(s.birth_date, today),
        stage: stageOf(s.status, s.student_status_events.length > 0),
        email: s.email,
        phone: s.phone,
        profileId: s.profile_id,
        classIds: s.class_enrollments.map((e) => e.class_id).filter((id) => current.has(id)),
        guardians: s.student_guardians.map((link) => ({
          id: link.guardians.id,
          name: link.guardians.full_name,
          email: link.guardians.email,
          phone: link.guardians.phone,
          profileId: link.guardians.profile_id,
          relationship: link.relationship,
          verified: link.verified_at !== null,
        })),
      })),
      former: former.map((s) => ({
        id: s.id,
        name: s.full_name,
        email: s.email,
        archived: s.archived_at !== null,
      })),
      invitations: invitations.flatMap((i): PortalInvitationSource[] => {
        const invitation = {
          id: i.id,
          createdAt: i.created_at,
          expiresAt: i.expires_at,
          createdBy: i.created_by,
        };
        if (i.student_id) return [{ ...invitation, kind: "student", targetId: i.student_id }];
        return i.guardian_id ? [{ ...invitation, kind: "guardian", targetId: i.guardian_id }] : [];
      }),
      verified: verified.map((link) => ({
        guardianId: link.guardian_id,
        id: link.student_id,
        name: link.students.full_name,
      })),
    },
    viewer,
    now,
  );
  // O banco recusa o aceite do aluno cancelado ou arquivado (que não está em `students`), mesmo com o convite aberto.
  const here = new Set(students.map((s) => s.id));
  const openInvitations = invitations
    .filter((i) => Date.parse(i.expires_at) > now.getTime())
    .filter((i) => !i.student_id || here.has(i.student_id))
    .map((i) => i.id);
  return { people, classes, openInvitations };
}

/**
 * Quantos convites a academia criou na hora cheia de agora, os do portal e os da equipe: é a conta do
 * banco (private.consume_rate_limit, balde "invitation"), que o app não lê. O de dono fica de fora:
 * quem o cria é a BeltFlow, sem gastar o limite. Revogado também gastou.
 */
export async function countInvitesThisHour(
  academyId: string,
  now: Date = new Date(),
): Promise<number> {
  const supabase = await createClient();
  const since = inviteHour(now).start.toISOString();
  const created = { count: "exact", head: true } as const;
  const [portal, team] = await Promise.all([
    supabase
      .from("portal_invitations")
      .select("id", created)
      .eq("academy_id", academyId)
      .gte("created_at", since),
    supabase
      .from("academy_invitations")
      .select("id", created)
      .eq("academy_id", academyId)
      .neq("role", "owner")
      .gte("created_at", since),
  ]);
  if (portal.error || team.error || portal.count === null || team.count === null)
    throw new Error("Falha ao contar os convites da hora.");
  return portal.count + team.count;
}

/**
 * A academia está suspensa (a regra de private.require_writable_academy)? Trocar um link precisa saber
 * antes: nela o banco deixa revogar, que é pedido de titular da LGPD, e recusa criar. Por isso a falha
 * ao ler sobe, ao contrário de isAcademyReadOnly, que na dúvida deixa o banco decidir.
 */
export async function isAcademySuspended(academyId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academies")
    .select("status")
    .eq("id", academyId)
    .maybeSingle();
  if (error || !data) throw new Error("Falha ao conferir a situação da academia.");
  return data.status === "suspended";
}

/**
 * Quantos responsáveis já entraram e esperam a conferência do vínculo: os mesmos do grupo "Entraram e
 * esperam você" (situação "waiting"), sem ler a academia inteira. Quem está usando não conta: ninguém
 * confere o próprio vínculo.
 */
export async function countGuardiansWaiting(
  academyId: string,
  viewer: PortalViewer,
): Promise<number> {
  const supabase = await createClient();
  const { timezone } = await getAcademySettings(academyId);
  const links = await fetchAllRows(
    (from, to) =>
      supabase
        .from("student_guardians")
        .select("guardian_id, guardians!inner(profile_id, email), students!inner(birth_date)", {
          count: "exact",
        })
        .eq("academy_id", academyId)
        .eq("is_legal_guardian", true)
        .is("verified_at", null)
        .not("guardians.profile_id", "is", null)
        .is("students.archived_at", null)
        .neq("students.status", "cancelled")
        .gt("students.birth_date", adultBornUntil(todayIn(timezone)))
        .order("guardian_id")
        .order("student_id")
        .range(from, to),
    PEOPLE_ERROR,
  );
  const email = viewer.email.trim().toLowerCase();
  return new Set(
    links
      .filter(({ guardians: g }) => g.profile_id !== viewer.id && g.email !== email)
      .map((link) => link.guardian_id),
  ).size;
}

/**
 * O telefone do convite e se dá para usá-lo. "Não quer mensagens" vale no aluno e no responsável, como
 * nas Ações: basta um dos filhos do cartão. Aluno ou responsável de outra academia: null.
 */
export async function getInviteContact(
  academyId: string,
  person: Pick<PortalPerson, "kind" | "id"> & { children: readonly { id: string }[] },
): Promise<InviteContact | null> {
  const supabase = await createClient();
  const [own, children] = await Promise.all([
    supabase
      .from(person.kind === "guardian" ? "guardians" : "students")
      .select("phone, contact_opt_out")
      .eq("academy_id", academyId)
      .eq("id", person.id)
      .maybeSingle(),
    person.children.length > 0
      ? supabase
          .from("students")
          .select("id")
          .eq("academy_id", academyId)
          .eq("contact_opt_out", true)
          .in(
            "id",
            person.children.map((c) => c.id),
          )
          .limit(1)
      : { data: [], error: null },
  ]);
  if (own.error || children.error) throw new Error("Falha ao carregar o contato.");
  if (!own.data) return null;
  return {
    phone: own.data.phone,
    optedOut: own.data.contact_opt_out || (children.data ?? []).length > 0,
  };
}
