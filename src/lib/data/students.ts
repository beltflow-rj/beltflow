import "server-only";

import { cache } from "react";

import { payerMatcher } from "@/lib/finance/batch-payments";
import { competenceOf, type DiscountKind, planCountsIn } from "@/lib/finance/domain";
import { fetchAllRows } from "@/lib/paging";
import type { BeltColor, GuardianRelationship, StudentStatus } from "@/lib/students/domain";
import {
  adultBornUntil,
  nameKey,
  phoneDigits,
  todayIn,
  withBrazilCode,
} from "@/lib/students/domain";
import { photoNeedsGuardian, type PhotoTarget } from "@/lib/students/photo-batch";
import { createClient } from "@/lib/supabase/server";

// DAL de alunos, responsáveis e configurações. Todas as consultas rodam com a sessão do
// usuário: o RLS decide o que cada papel enxerga.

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
  /** O que falta em quem está em "Para completar". Só com o filtro toComplete. */
  missing?: { class: boolean; plan: boolean; guardian: boolean };
  /** Só quando a busca achou pelo responsável, e não pelo aluno: o nome de cada um que ela achou. */
  foundByGuardians?: string[];
};

export type StudentListQuery = {
  /** Nome do aluno ou do responsável (sem acento), telefone do responsável ou matrícula (studentMatcher). */
  q?: string;
  status?: StudentStatus;
  page?: number;
  archived?: boolean;
  /**
   * Filtro "Acesso ao portal" (Sprint 07a): ativo é a conta ligada (students.profile_id); pendente é
   * quem tem convite aberto em `now` (sem aceite, sem revogação e sem vencer: o vencido volta a "Sem
   * acesso"). "Sem acesso" é só de adulto (`adultBornUntil`, a data de adultBornUntil): criança não tem
   * conta, quem entra é o responsável. Quem não vê os convites pela RLS lê todos como sem convite.
   */
  portal?: { state: "none" | "pending" | "active"; now: string; adultBornUntil: string };
  /**
   * "Para completar" (Sprint 18): os Ativos não arquivados sem matrícula aberta em turma não arquivada ou, com
   * `planMonth` (AAAA-MM-01), sem plano nesse mês, pela regra de "Ativos sem plano" (listWithoutPlan); e os menores
   * (nascidos depois de `minorsBornAfter`) sem responsável legal, em qualquer status menos cancelado. Vale no lugar de
   * `status` e `archived`. `planMonth` null: quem vê não fica sabendo de dinheiro, e os planos nem são pedidos. Montado
   * por toCompleteOn.
   */
  toComplete?: { planMonth: string | null; minorsBornAfter: string };
};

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
/** Com o convite do portal junto, para filtrar por ele. A coluna não é lida: o tipo segue o da lista. */
const INVITE_COLUMN = "invite:portal_invitations(id)";
/** O que falta em "Para completar": sem linha, falta. O tipo segue o da lista, e quem lê é missingOf. */
const CLASS_COLUMN = "open_class:class_enrollments(id, classes!inner(id))";
const PLAN_COLUMN = "open_plan:student_subscriptions(id)";

const LEGAL_COLUMN = "legal:student_guardians(guardian_id)";

/** O filtro "Para completar" em `today` (o dia da academia). `plan`: quem vê fica sabendo de plano. */
export const toCompleteOn = (
  today: string,
  { plan }: { plan: boolean },
): NonNullable<StudentListQuery["toComplete"]> => ({
  planMonth: plan ? competenceOf(today) : null,
  minorsBornAfter: adultBornUntil(today),
});

/** Os responsáveis, só para a busca: sem ela, a lista não os lê. */
const GUARDIANS_COLUMN = "student_guardians(guardians(full_name, phone))";
type SearchedRow = {
  student_guardians: { guardians: { full_name: string; phone: string | null } }[];
};

/** Quantos dígitos fazem um telefone (um fixo sem o DDD). Menos que isso pode ser a matrícula. */
const PHONE_DIGITS = 8;

/**
 * Quem a busca de Alunos acha: a regra da busca do Financeiro (payerMatcher), mais o telefone do responsável, com ou sem
 * DDD e +55. Devolve os responsáveis que ela achou, vazio quando foi pelo aluno, ou null. Quem vê a lista já vê os
 * responsáveis na ficha: a RLS deixa os quatro papéis.
 */
function studentMatcher(q: string) {
  const match = payerMatcher(q);
  const digits = /[^\d\s()+.-]/.test(q) ? "" : phoneDigits(q);
  const isPhone = (phone: string | null) =>
    digits.length >= PHONE_DIGITS && withBrazilCode(phone).endsWith(digits);
  return (s: { full_name: string; registration_number: number } & SearchedRow): string[] | null => {
    const student = { registrationNumber: s.registration_number, student: nameKey(s.full_name) };
    if (!match || match({ ...student, guardians: [] })) return [];
    const guardians = s.student_guardians
      .map((link) => link.guardians)
      .filter(
        ({ full_name, phone }) =>
          isPhone(phone) ||
          match({ registrationNumber: -1, student: "", guardians: [nameKey(full_name)] }),
      );
    return guardians.length > 0 ? guardians.map((g) => g.full_name) : null;
  };
}

/** Alunos da academia com os filtros da lista (arquivados e status, sem a busca), com contagem exata. */
function filteredStudents(
  supabase: Awaited<ReturnType<typeof createClient>>,
  academyId: string,
  { q, status, archived = false, portal, toComplete }: StudentListQuery,
  head: boolean,
) {
  const search = Boolean(q?.trim());
  const byInvite = portal !== undefined && portal.state !== "active";
  const columns = [
    LIST_COLUMNS,
    ...(search ? [GUARDIANS_COLUMN] : []),
    ...(byInvite ? [INVITE_COLUMN] : []),
    ...(toComplete ? [CLASS_COLUMN, LEGAL_COLUMN] : []),
    ...(toComplete?.planMonth ? [PLAN_COLUMN] : []),
  ].join(", ") as typeof LIST_COLUMNS;
  let query = supabase
    .from("students")
    .select(columns, { count: "exact", head })
    .eq("academy_id", academyId);
  query =
    archived && !toComplete ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (toComplete) {
    query = query
      .is("open_class.ends_on", null)
      .is("open_class.classes.archived_at", null)
      .eq("legal.is_legal_guardian", true);
    if (toComplete.planMonth)
      query = query
        .is("open_plan.voided_at", null)
        .or(planCountsIn(toComplete.planMonth), { referencedTable: "open_plan" });
    query = query.or(
      [
        "and(status.eq.active,open_class.is.null)",
        ...(toComplete.planMonth ? ["and(status.eq.active,open_plan.is.null)"] : []),
        `and(status.neq.cancelled,birth_date.gt.${toComplete.minorsBornAfter},legal.is.null)`,
      ].join(","),
    );
  } else if (status) query = query.eq("status", status);
  if (portal && !byInvite) query = query.not("profile_id", "is", null);
  if (portal && byInvite) {
    // Quem cruza aluno e convite é o banco. Com os ids no endereço, uns 200 convites abertos já passavam do
    // tamanho que o servidor aceita, e a lista não abria.
    query = query
      .is("profile_id", null)
      .is("invite.accepted_at", null)
      .is("invite.revoked_at", null)
      .gt("invite.expires_at", portal.now);
    query =
      portal.state === "pending"
        ? query.not("invite", "is", null)
        : query.is("invite", null).lte("birth_date", portal.adultBornUntil);
  }
  // Matrícula desempata nomes iguais: a mesma pessoa não aparece em duas páginas.
  return query.order("full_name").order("registration_number");
}

function lastPage(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

/** Uma linha da lista → o item da tela. */
function toListItem(
  s: StudentListRow,
  toComplete: StudentListQuery["toComplete"],
): StudentListItem {
  return {
    id: s.id,
    fullName: s.full_name,
    registrationNumber: s.registration_number,
    status: s.status,
    birthDate: s.birth_date,
    declaredBelt: s.declared_belt,
    declaredDegree: s.declared_degree,
    archived: s.archived_at !== null,
    ...(toComplete ? { missing: missingOf(s, toComplete) } : {}),
  };
}

type StudentListRow = NonNullable<Awaited<ReturnType<typeof filteredStudents>>["data"]>[number];

/**
 * Os alunos da tela, em páginas. Com busca, lê todos os do filtro e procura aqui, como o Financeiro (listInvoices): cruzar
 * aluno e responsável no banco pediria uma função nova, e o que foi digitado não vai no endereço da consulta.
 */
export async function listStudents(
  academyId: string,
  filters: StudentListQuery,
): Promise<StudentListPage> {
  const supabase = await createClient();
  const page = filters.page ?? 1;
  const from = (page - 1) * PAGE_SIZE;
  if (filters.q?.trim()) {
    const match = studentMatcher(filters.q);
    const rows = await fetchAllRows(
      (first, last) => filteredStudents(supabase, academyId, filters, false).range(first, last),
      "Falha ao carregar alunos.",
    );
    const items = rows.flatMap((row): StudentListItem[] => {
      const guardians = match(row as typeof row & SearchedRow);
      if (!guardians) return [];
      const item = toListItem(row, filters.toComplete);
      return [guardians.length > 0 ? { ...item, foundByGuardians: guardians } : item];
    });
    const total = items.length;
    return { items: items.slice(from, from + PAGE_SIZE), total, page, pages: lastPage(total) };
  }
  const { data, count, error } = await filteredStudents(supabase, academyId, filters, false).range(
    from,
    from + PAGE_SIZE - 1,
  );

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
    items: (data ?? []).map((row) => toListItem(row, filters.toComplete)),
    total,
    page,
    pages: lastPage(total),
  };
}

function missingOf(
  row: StudentListRow,
  { planMonth, minorsBornAfter }: NonNullable<StudentListQuery["toComplete"]>,
): NonNullable<StudentListItem["missing"]> {
  const { open_class, open_plan, legal } = row as {
    open_class?: unknown[];
    open_plan?: unknown[];
    legal?: unknown[];
  };
  const active = row.status === "active";
  return {
    class: active && !open_class?.length,
    plan: active && planMonth !== null && !open_plan?.length,
    guardian: row.birth_date > minorsBornAfter && !legal?.length,
  };
}

/** Quantos estão em "Para completar" (o filtro toComplete), no mês de hoje da academia. Falha é erro, nunca zero. */
export async function countToComplete(
  academyId: string,
  { plan }: { plan: boolean },
): Promise<number> {
  const { timezone } = await getAcademySettings(academyId);
  const supabase = await createClient();
  const { count, error } = await filteredStudents(
    supabase,
    academyId,
    { toComplete: toCompleteOn(todayIn(timezone), { plan }) },
    true,
  );
  if (error || count === null) throw new Error("Falha ao contar os alunos para completar.");
  return count;
}

export type StudentDetail = StudentListItem & {
  email: string | null;
  phone: string | null;
  enrolledOn: string;
  /** Endereço da foto no próprio app (photo/route.ts). Muda quando a foto é trocada. */
  photoUrl: string | null;
  createdAt: string;
  /** Última mudança, no texto que o banco devolve (sem Date): a edição compara com a de agora. */
  updatedAt: string;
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
const PHOTO_BUCKET = "student-photos";

/**
 * Ficha do aluno. `withNotes` traz o que é só de dono, admin e professor: as observações
 * privadas e os motivos das mudanças de status (o financeiro vê o histórico sem os motivos).
 * `withPhoto` (o slug da academia) traz o endereço da foto.
 */
export async function getStudent(
  academyId: string,
  studentId: string,
  opts: { withNotes: boolean; withPhoto: false | { slug: string } },
): Promise<StudentDetail | null> {
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("students")
    .select(
      "id, full_name, registration_number, status, birth_date, declared_belt, declared_degree, archived_at, email, phone, enrolled_on, photo_path, created_at, updated_at, data_notice_version, data_notice_confirmed_at",
    )
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  // Falha ao ler não é "aluno não encontrado".
  if (error) throw new Error(STUDENT_LOAD_ERROR);
  if (!s) return null;

  const [links, events, notes] = await Promise.all([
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
    photoUrl:
      opts.withPhoto && s.photo_path
        ? studentPhotoUrl(opts.withPhoto.slug, s.id, s.photo_path)
        : null,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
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

const PHOTO_TARGETS_PAGE = 1000;

/**
 * Os alunos que podem receber foto em lote (Sprint 11a): todos os não arquivados, por nome. Para o
 * navegador vai só nome, matrícula, se já tem foto e se falta o responsável legal: a data de nascimento e o
 * caminho do arquivo ficam aqui. A API devolve no máximo uma página por chamada: pede até acabar.
 */
export async function listPhotoTargets(academyId: string, today: string): Promise<PhotoTarget[]> {
  const supabase = await createClient();
  const targets: PhotoTarget[] = [];
  for (let from = 0; ; from += PHOTO_TARGETS_PAGE) {
    const { data, error } = await supabase
      .from("students")
      .select(
        "id, full_name, registration_number, birth_date, photo_path, student_guardians(is_legal_guardian)",
      )
      .eq("academy_id", academyId)
      .is("archived_at", null)
      .order("full_name")
      .order("registration_number")
      .range(from, from + PHOTO_TARGETS_PAGE - 1);
    if (error) throw new Error("Falha ao carregar alunos.");
    for (const s of data) {
      targets.push({
        id: s.id,
        fullName: s.full_name,
        registrationNumber: s.registration_number,
        hasPhoto: s.photo_path !== null,
        needsGuardian: photoNeedsGuardian(
          {
            birthDate: s.birth_date,
            hasLegalGuardian: s.student_guardians.some((g) => g.is_legal_guardian),
          },
          today,
        ),
      });
    }
    if (data.length < PHOTO_TARGETS_PAGE) return targets;
  }
}

/**
 * O endereço da foto, com o nome do arquivo no `v`: cada envio grava um arquivo novo, e a foto
 * trocada precisa de outro endereço para o navegador buscar de novo.
 */
function studentPhotoUrl(slug: string, studentId: string, photoPath: string): string {
  const file = photoPath.slice(photoPath.lastIndexOf("/") + 1).replace(/\.[^.]*$/, "");
  return `/app/${slug}/students/${studentId}/photo?v=${encodeURIComponent(file)}`;
}

/**
 * A foto do aluno, baixada com a sessão de quem pede (as policies do bucket decidem). null sem foto,
 * para aluno de outra academia, ou se o arquivo não está mais lá (a foto foi trocada agora há pouco).
 */
export async function getStudentPhoto(academyId: string, studentId: string): Promise<Blob | null> {
  const supabase = await createClient();
  const { data: student, error } = await supabase
    .from("students")
    .select("photo_path")
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error(STUDENT_LOAD_ERROR);
  if (!student?.photo_path) return null;
  const photo = await supabase.storage.from(PHOTO_BUCKET).download(student.photo_path);
  if (photo.error?.statusCode === "404") return null;
  if (photo.error || !photo.data) throw new Error("Falha ao ler a foto do aluno.");
  return photo.data;
}

/** A ficha como está agora: a edição recusa a tela velha e aceita a faixa que já estava gravada. */
export async function getStudentVersion(
  academyId: string,
  studentId: string,
): Promise<{
  updatedAt: string;
  belt: BeltColor | null;
  degree: number | null;
  phone: string | null;
} | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select("updated_at, declared_belt, declared_degree, phone")
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error(STUDENT_LOAD_ERROR);
  return data
    ? {
        updatedAt: data.updated_at,
        belt: data.declared_belt,
        degree: data.declared_degree,
        phone: data.phone,
      }
    : null;
}

export type SameStudent = {
  id: string;
  fullName: string;
  registrationNumber: number;
  status: StudentStatus;
  archived: boolean;
  /** Outro nome, com o mesmo nascimento e o mesmo responsável: o nome corrigido, ou um irmão gêmeo. */
  sameGuardian: boolean;
  /** Outro nome e outro responsável, com o mesmo nascimento e o mesmo telefone ou e-mail do próprio aluno. */
  sameContact: boolean;
};

/** O responsável do cadastro: um que já tem ficha, ou o contato do novo. */
export type GuardianContact = { id: string } | { id?: null; email: string; phone: string };

/**
 * Fichas da academia com o mesmo nascimento, inclusive arquivadas, e o mesmo nome (nameKey) ou o mesmo responsável: a
 * ficha escolhida, ou o mesmo e-mail ou telefone. Com `contact`, também as que têm o e-mail ou o telefone digitados para o
 * próprio aluno: o adulto não tem responsável, e "Carlos E." entrava de novo.
 */
export async function findSameStudents(
  academyId: string,
  fullName: string,
  birthDate: string,
  guardian: GuardianContact | null = null,
  contact: { email: string; phone: string } | null = null,
): Promise<SameStudent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select(
      "id, full_name, registration_number, status, archived_at, email, phone, student_guardians(guardians!inner(id, email, phone))",
    )
    .eq("academy_id", academyId)
    .eq("birth_date", birthDate)
    .order("registration_number");
  if (error) throw new Error("Falha ao procurar aluno repetido.");
  const key = nameKey(fullName);
  type Contact = { email: string | null; phone: string | null };
  const sameContact = (typed: { email: string; phone: string }, record: Contact) => {
    const same = (a: string, b: string | null) => a !== "" && a === b;
    // O 55 vem em uns telefones, e em outros não.
    return (
      same(typed.email, record.email) ||
      same(withBrazilCode(typed.phone), withBrazilCode(record.phone))
    );
  };
  const isGuardian = (g: { id: string } & Contact) =>
    guardian !== null && (guardian.id != null ? g.id === guardian.id : sameContact(guardian, g));
  return (data ?? []).flatMap((s): SameStudent[] => {
    const sameName = nameKey(s.full_name) === key;
    const sameGuardian = !sameName && s.student_guardians.some((l) => isGuardian(l.guardians));
    const byContact = !sameName && !sameGuardian && contact !== null && sameContact(contact, s);
    if (!sameName && !sameGuardian && !byContact) return [];
    return [
      {
        id: s.id,
        fullName: s.full_name,
        registrationNumber: s.registration_number,
        status: s.status,
        archived: s.archived_at !== null,
        sameGuardian,
        sameContact: byContact,
      },
    ];
  });
}

/** Por quanto tempo um cadastro igual, da mesma pessoa, é o mesmo envio de novo (Sprint 17). */
const RESEND_MINUTES = 30;

/**
 * A ficha que esta pessoa da equipe acabou de criar com os mesmos dados: a resposta do primeiro envio se perdeu, e ela
 * tocou de novo. null: é outro aluno, ou um dado mudou. `confirmed`: as fichas que ela já viu e disse que são de outra
 * pessoa. Em branco, a data de matrícula é a do dia em que a ficha nasceu.
 */
export async function findOwnRecentStudent(
  academyId: string,
  userId: string,
  student: {
    fullName: string;
    birthDate: string;
    email: string;
    phone: string;
    enrolledOn: string;
    declaredBelt: string;
    declaredDegree: number | null;
  },
  { timeZone, confirmed }: { timeZone: string; confirmed: readonly string[] },
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select("id, full_name, email, phone, enrolled_on, declared_belt, declared_degree, created_at")
    .eq("academy_id", academyId)
    .eq("created_by", userId)
    .eq("birth_date", student.birthDate)
    .is("archived_at", null)
    .gt("created_at", new Date(Date.now() - RESEND_MINUTES * 60_000).toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error("Falha ao procurar o cadastro que acabou de ser feito.");
  const same = (data ?? []).find(
    (s) =>
      !confirmed.includes(s.id) &&
      s.full_name === student.fullName &&
      (s.email ?? "") === student.email &&
      (s.phone ?? "") === student.phone &&
      s.enrolled_on === (student.enrolledOn || todayIn(timeZone, new Date(s.created_at))) &&
      (s.declared_belt ?? "") === student.declaredBelt &&
      s.declared_degree === student.declaredDegree,
  );
  return same?.id ?? null;
}

/** O que um cadastro já tem, para o reenvio gravar só o que falta. */
export type EnrollmentProgress = {
  status: StudentStatus;
  hasGuardian: boolean;
  hasLegalGuardian: boolean;
  /** As turmas em que ele está agora. */
  classIds: string[];
  /** Alguma ligação não anulada com um plano. Só dono, administrador e financeiro a leem. */
  hasPlan: boolean;
};

/** O que está gravado, para comparar com o que o reenvio pediu. */
export type RecordedEnrollment = EnrollmentProgress & {
  guardians: (GuardianRecord & { relationship: GuardianRelationship; isLegal: boolean })[];
  /** A ligação não anulada que começou por último. */
  plan: {
    planId: string;
    startsOn: string;
    discountKind: DiscountKind;
    discountValue: number | null;
    dueDay: number | null;
  } | null;
};

export async function getEnrollmentProgress(
  academyId: string,
  studentId: string,
): Promise<RecordedEnrollment | null> {
  const supabase = await createClient();
  const [student, classes, plans] = await Promise.all([
    supabase
      .from("students")
      .select(
        "status, student_guardians(relationship, is_legal_guardian, guardians!inner(id, full_name, phone, email))",
      )
      .eq("academy_id", academyId)
      .eq("id", studentId)
      .maybeSingle(),
    supabase
      .from("class_enrollments")
      .select("class_id")
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .is("ends_on", null),
    supabase
      .from("student_subscriptions")
      .select("plan_id, starts_on, discount_kind, discount_value, due_day")
      .eq("academy_id", academyId)
      .eq("student_id", studentId)
      .is("voided_at", null)
      .order("starts_on", { ascending: false })
      .limit(1),
  ]);
  if (student.error || classes.error || plans.error) throw new Error(STUDENT_LOAD_ERROR);
  if (!student.data) return null;
  const links = student.data.student_guardians;
  const plan = plans.data[0];
  return {
    status: student.data.status,
    hasGuardian: links.length > 0,
    hasLegalGuardian: links.some((g) => g.is_legal_guardian),
    classIds: classes.data.map((e) => e.class_id),
    hasPlan: plan !== undefined,
    guardians: links.map((l) => ({
      id: l.guardians.id,
      fullName: l.guardians.full_name,
      phone: l.guardians.phone,
      email: l.guardians.email,
      relationship: l.relationship,
      isLegal: l.is_legal_guardian,
    })),
    plan: plan
      ? {
          planId: plan.plan_id,
          startsOn: plan.starts_on,
          discountKind: plan.discount_kind,
          discountValue: plan.discount_value,
          dueDay: plan.due_day,
        }
      : null,
  };
}

/** O aluno e os vínculos dele como estão agora: a resposta de vincular diz quem ficou e o que falta. */
export type GuardianLinks = {
  student: {
    status: StudentStatus;
    birthDate: string;
    archived: boolean;
    statusEvents: number;
    hasLegalGuardian: boolean;
  };
  guardians: {
    id: string;
    fullName: string;
    phone: string | null;
    /** A ficha nasceu com o vínculo; senão, a academia já a tinha. */
    isNew: boolean;
  }[];
};

export async function getGuardianLinks(
  academyId: string,
  studentId: string,
): Promise<GuardianLinks | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select(
      "status, birth_date, archived_at, student_status_events(id), student_guardians(is_legal_guardian, linked_at, guardians!inner(id, full_name, phone, created_at))",
    )
    .eq("academy_id", academyId)
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar os responsáveis do aluno.");
  if (!data) return null;
  return {
    student: {
      status: data.status,
      birthDate: data.birth_date,
      archived: data.archived_at !== null,
      statusEvents: data.student_status_events.length,
      hasLegalGuardian: data.student_guardians.some((l) => l.is_legal_guardian),
    },
    guardians: data.student_guardians.map((l) => ({
      id: l.guardians.id,
      fullName: l.guardians.full_name,
      phone: l.guardians.phone,
      // As duas datas são o now() da mesma transação (create_and_link_guardian).
      isNew: l.guardians.created_at === l.linked_at,
    })),
  };
}

/** Cadastro de um responsável. Fica no servidor: para o navegador vai só GuardianOption. */
export type GuardianRecord = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
};

/** Todos os responsáveis da academia: cortada, a lista esconderia a mãe que já tem ficha. */
export async function listGuardians(academyId: string): Promise<GuardianRecord[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("guardians")
        .select("id, full_name, phone, email", { count: "exact" })
        .eq("academy_id", academyId)
        .order("full_name")
        .order("id")
        .range(from, to),
    "Falha ao carregar responsáveis.",
  );
  return rows.map((g) => ({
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
  const { data, error } = await supabase
    .from("guardians")
    .select("id, full_name, phone, email")
    .eq("academy_id", academyId)
    .eq("id", guardianId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar o responsável.");
  return data
    ? { id: data.id, fullName: data.full_name, phone: data.phone, email: data.email }
    : null;
}

/**
 * A ficha que a academia já tem com este e-mail, de preferência a que tem conta no portal: a mesma
 * que create_and_link_guardian vincula. O banco guarda o e-mail em minúsculas, como o Zod entrega.
 */
export async function findGuardianByEmail(
  academyId: string,
  email: string,
): Promise<GuardianRecord | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("guardians")
    .select("id, full_name, phone, email")
    .eq("academy_id", academyId)
    .eq("email", email)
    .order("profile_id", { nullsFirst: false })
    .order("created_at")
    .order("id")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("Falha ao procurar o e-mail do responsável.");
  return data
    ? { id: data.id, fullName: data.full_name, phone: data.phone, email: data.email }
    : null;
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
