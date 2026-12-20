import "server-only";

import { cache } from "react";

import type { BeltColor, GuardianRelationship, StudentStatus } from "@/lib/students/domain";
import { normalizeSearch } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// DAL de alunos, responsáveis, professores e configurações. Todas as consultas
// rodam com a sessão do usuário: o RLS decide o que cada papel enxerga.

export const PAGE_SIZE = 20;

/** Quantas observações e quantos eventos de status a ficha do aluno traz (os mais recentes). */
export const STUDENT_HISTORY_LIMIT = 50;

export type AcademySettings = {
  timezone: string;
  phone: string | null;
  city: string | null;
  state: string | null;
};

/**
 * Configurações da academia. Sem linha (academia antiga), vale o padrão de São Paulo. Falha ao
 * consultar NÃO vira o padrão: com outro fuso (Manaus, Rio Branco), "hoje", a janela da
 * frequência e o dia da chamada sairiam errados sem ninguém perceber.
 */
export const getAcademySettings = cache(async (academyId: string): Promise<AcademySettings> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_settings")
    .select("timezone, phone, city, state")
    .eq("academy_id", academyId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar as configurações da academia.");
  return data ?? { timezone: "America/Sao_Paulo", phone: null, city: null, state: null };
});

export type StudentListItem = {
  id: string;
  fullName: string;
  registrationNumber: number;
  status: StudentStatus;
  birthDate: string;
  declaredBelt: BeltColor | null;
  declaredDegree: number | null;
  archived: boolean;
};

export type StudentListQuery = {
  q?: string;
  status?: StudentStatus;
  page?: number;
  archived?: boolean;
  /**
   * Filtro "Acesso ao portal" (Sprint 07a): ativo é a conta ligada (students.profile_id);
   * pendente e sem acesso dependem dos convites pendentes, que o DAL do portal entrega
   * (`pendingIds`, ids de alunos desta academia; só uuids).
   */
  portal?: { state: "none" | "pending" | "active"; pendingIds: string[] };
};

/** Nenhum aluno tem este id: filtro vazio sem mandar `in.()` para o PostgREST. */
const NO_STUDENT_ID = "00000000-0000-0000-0000-000000000000";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StudentListPage = {
  items: StudentListItem[];
  total: number;
  /** Página pedida. Pode passar de `pages` (link antigo ou digitado): a página redireciona. */
  page: number;
  /** Última página válida (1 quando não há alunos). */
  pages: number;
};

const LIST_COLUMNS =
  "id, full_name, registration_number, status, birth_date, declared_belt, declared_degree, archived_at";

/** Alunos da academia com os filtros da lista (arquivados, status e busca), com contagem exata. */
function filteredStudents(
  supabase: Awaited<ReturnType<typeof createClient>>,
  academyId: string,
  { q, status, archived = false, portal }: StudentListQuery,
  head: boolean,
) {
  let query = supabase
    .from("students")
    .select(LIST_COLUMNS, { count: "exact", head })
    .eq("academy_id", academyId);
  query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (status) query = query.eq("status", status);
  if (portal) {
    const pending = portal.pendingIds.filter((id) => UUID_RE.test(id));
    if (portal.state === "active") {
      query = query.not("profile_id", "is", null);
    } else if (portal.state === "pending") {
      query = query.is("profile_id", null).in("id", pending.length ? pending : [NO_STUDENT_ID]);
    } else {
      query = query.is("profile_id", null);
      if (pending.length) query = query.not("id", "in", `(${pending.join(",")})`);
    }
  }
  const term = q
    ? normalizeSearch(q)
        .replace(/[%_,()]/g, " ")
        .trim()
    : "";
  if (term) {
    const asNumber = /^\d{1,6}$/.test(term) ? Number(term) : null;
    query = asNumber
      ? query.or(`search_name.ilike.%${term}%,registration_number.eq.${asNumber}`)
      : query.ilike("search_name", `%${term}%`);
  }
  return query;
}

function lastPage(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

export async function listStudents(
  academyId: string,
  filters: StudentListQuery,
): Promise<StudentListPage> {
  const supabase = await createClient();
  const page = filters.page ?? 1;
  const from = (page - 1) * PAGE_SIZE;
  const { data, count, error } = await filteredStudents(supabase, academyId, filters, false)
    // Matrícula desempata nomes iguais: a mesma pessoa não aparece em duas páginas.
    .order("full_name")
    .order("registration_number")
    .range(from, from + PAGE_SIZE - 1);

  if (error?.code === "PGRST103") {
    // Página além da última: o PostgREST responde 416 e não manda a contagem. Conta de novo
    // (só a contagem) para a página saber qual é a última e redirecionar para lá.
    const counted = await filteredStudents(supabase, academyId, filters, true);
    if (counted.error) throw new Error("Falha ao carregar alunos.");
    const total = counted.count ?? 0;
    return { items: [], total, page, pages: lastPage(total) };
  }
  if (error) throw new Error("Falha ao carregar alunos.");
  const total = count ?? 0;
  return {
    items: (data ?? []).map((s) => ({
      id: s.id,
      fullName: s.full_name,
      registrationNumber: s.registration_number,
      status: s.status,
      birthDate: s.birth_date,
      declaredBelt: s.declared_belt,
      declaredDegree: s.declared_degree,
      archived: s.archived_at !== null,
    })),
    total,
    page,
    pages: lastPage(total),
  };
}

export type StudentDetail = StudentListItem & {
  email: string | null;
  phone: string | null;
  enrolledOn: string;
  photoUrl: string | null;
  createdAt: string;
  dataNoticeVersion: string;
  dataNoticeConfirmedAt: string;
  guardians: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    relationship: GuardianRelationship;
    isLegal: boolean;
  }[];
  events: {
    id: number;
    from: StudentStatus | null;
    to: StudentStatus;
    /** Só para quem vê os motivos (withNotes); null também quando não houve motivo. */
    reason: string | null;
    at: string;
    by: string;
  }[];
  notes: { id: string; body: string; at: string; by: string }[] | null;
};

const STUDENT_LOAD_ERROR = "Falha ao carregar a ficha do aluno.";

/**
 * Ficha do aluno. `withNotes` traz o que é só de dono, admin e professor: as observações
 * privadas e os motivos das mudanças de status (o financeiro vê o histórico sem os motivos).
 * `withPhoto` gera a URL assinada da foto.
 */
export async function getStudent(
  academyId: string,
  studentId: string,
  opts: { withNotes: boolean; withPhoto: boolean },
): Promise<StudentDetail | null> {
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("students")
    .select(
      "id, full_name, registration_number, status, birth_date, declared_belt, declared_degree, archived_at, email, phone, enrolled_on, photo_path, created_at, data_notice_version, data_notice_confirmed_at",
    )
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (!s) return null;

  const [links, events, notes, photo] = await Promise.all([
    supabase
      .from("student_guardians")
      .select("relationship, is_legal_guardian, guardians!inner(id, full_name, email, phone)")
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .order("linked_at"),
    // Sem "reason": ninguém tem SELECT nessa coluna (pedir a coluna, ou "*", dá 42501 para
    // todos os papéis). Os motivos vêm da RPC student_status_reasons, logo abaixo.
    supabase
      .from("student_status_events")
      .select("id, from_status, to_status, changed_at, profiles:changed_by(full_name)")
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .order("changed_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(STUDENT_HISTORY_LIMIT),
    opts.withNotes
      ? supabase
          .from("student_notes")
          .select("id, body, created_at, profiles:author_id(full_name)")
          .eq("academy_id", academyId)
          .eq("student_id", studentId)
          .order("created_at", { ascending: false })
          .limit(STUDENT_HISTORY_LIMIT)
      : Promise.resolve({ data: null, error: null }),
    opts.withPhoto && s.photo_path
      ? supabase.storage.from("student-photos").createSignedUrl(s.photo_path, 300)
      : Promise.resolve({ data: null }),
  ]);
  // Falhar alto: um histórico ou uma lista de responsáveis vazia por erro pareceria dado real.
  if (links.error || events.error || notes.error) throw new Error(STUDENT_LOAD_ERROR);

  // Motivos só dos eventos mostrados. O financeiro nunca chama a RPC (ela responde "forbidden").
  const reasons = new Map<number, string>();
  const eventIds = (events.data ?? []).map((e) => e.id);
  if (opts.withNotes && eventIds.length > 0) {
    const { data, error } = await supabase
      .rpc("student_status_reasons", { p_student_id: studentId })
      .in("event_id", eventIds);
    if (error) throw new Error(STUDENT_LOAD_ERROR);
    for (const r of data ?? []) reasons.set(r.event_id, r.reason);
  }

  return {
    id: s.id,
    fullName: s.full_name,
    registrationNumber: s.registration_number,
    status: s.status,
    birthDate: s.birth_date,
    declaredBelt: s.declared_belt,
    declaredDegree: s.declared_degree,
    archived: s.archived_at !== null,
    email: s.email,
    phone: s.phone,
    enrolledOn: s.enrolled_on,
    photoUrl: photo.data?.signedUrl ?? null,
    createdAt: s.created_at,
    dataNoticeVersion: s.data_notice_version,
    dataNoticeConfirmedAt: s.data_notice_confirmed_at,
    guardians: (links.data ?? []).map((l) => ({
      id: l.guardians.id,
      fullName: l.guardians.full_name,
      email: l.guardians.email,
      phone: l.guardians.phone,
      relationship: l.relationship,
      isLegal: l.is_legal_guardian,
    })),
    events: (events.data ?? []).map((e) => ({
      id: e.id,
      from: e.from_status,
      to: e.to_status,
      reason: reasons.get(e.id) ?? null,
      at: e.changed_at,
      by: e.profiles?.full_name || "—",
    })),
    notes: notes.data
      ? notes.data.map((n) => ({
          id: n.id,
          body: n.body,
          at: n.created_at,
          by: n.profiles?.full_name || "—",
        }))
      : null,
  };
}

/** Cadastro de um responsável. Fica no servidor: para o navegador vai só GuardianOption. */
export type GuardianRecord = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
};

export async function listGuardians(academyId: string): Promise<GuardianRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("guardians")
    .select("id, full_name, phone, email")
    .eq("academy_id", academyId)
    .order("full_name")
    .limit(500);
  if (error) throw new Error("Falha ao carregar responsáveis.");
  return (data ?? []).map((g) => ({
    id: g.id,
    fullName: g.full_name,
    phone: g.phone,
    email: g.email,
  }));
}

export async function getGuardian(
  academyId: string,
  guardianId: string,
): Promise<GuardianRecord | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("guardians")
    .select("id, full_name, phone, email")
    .eq("academy_id", academyId)
    .eq("id", guardianId)
    .maybeSingle();
  return data
    ? { id: data.id, fullName: data.full_name, phone: data.phone, email: data.email }
    : null;
}

export type Instructor = {
  id: string;
  fullName: string;
  belt: BeltColor | null;
  degree: number | null;
  active: boolean;
  membershipId: string | null;
};

export async function listInstructors(academyId: string): Promise<Instructor[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("instructors")
    .select("id, full_name, belt, degree, active, membership_id")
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
  }));
}

export async function listLinkableMembers(
  academyId: string,
): Promise<{ id: string; label: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_memberships")
    .select("id, role, profiles!academy_memberships_user_id_fkey(full_name)")
    .eq("academy_id", academyId)
    .eq("status", "active")
    .in("role", ["owner", "admin", "instructor"]);
  // Falhar alto: uma lista vazia por erro faria vínculos válidos parecerem vencidos,
  // e um "Salvar professor" desfaria a ligação com o acesso ao painel.
  if (error) throw new Error("Falha ao carregar a equipe.");
  return (data ?? []).map((m) => ({ id: m.id, label: m.profiles?.full_name || "Sem nome" }));
}

/** Quantos alunos não arquivados a academia tem, com filtro opcional por status (só conta). */
export async function countStudents(academyId: string, status?: StudentStatus): Promise<number> {
  const supabase = await createClient();
  let query = supabase
    .from("students")
    .select("id", { count: "exact", head: true })
    .eq("academy_id", academyId)
    .is("archived_at", null);
  if (status) query = query.eq("status", status);

  const { count, error } = await query;
  if (error) throw new Error("Falha ao contar alunos.");
  return count ?? 0;
}
