import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { type CurrentUser, getCurrentUser, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { slugSchema, uuidSchema } from "@/lib/validations/schemas";

// Porta do portal do aluno e do responsável (Sprint 07a; plano, seções 3 e 7). Separada da porta da
// equipe (requireAcademy): a conta do portal não tem membership, e nada aqui devolve uma. Quem
// decide o que a conta vê é o banco (portal_contexts e private.portal_can_see_student em toda RPC
// portal_*); esta função só escolhe, entre o que o banco devolveu, a academia do slug da URL e o
// aluno do `?aluno=`. Qualquer recusa vira 404 (notFound), sem dizer se a academia ou o aluno
// existem.

/** "self": a própria conta é o aluno (18 anos ou mais). "guardian": responsável legal conferido. */
export type PortalRelation = "self" | "guardian";

/** Um aluno que a conta vê no portal, numa academia (uma linha de portal_contexts()). */
export type PortalStudentContext = {
  academySlug: string;
  academyName: string;
  studentId: string;
  studentName: string;
  relation: PortalRelation;
};

/** O que a página do portal recebe: a conta, a academia do slug e o aluno escolhido. */
export type PortalSession = {
  user: CurrentUser;
  academy: { slug: string; name: string };
  student: PortalStudentContext;
  /** Todos os alunos que a conta vê NESTA academia (o seletor de filhos do responsável). */
  students: PortalStudentContext[];
};

type ContextRow = {
  academy_slug: string;
  academy_name: string;
  student_id: string | null;
  student_name: string | null;
  relation: string;
};

function isRelation(value: string): value is PortalRelation {
  return value === "self" || value === "guardian";
}

/** Ordem estável: academia pelo nome, "eu" antes dos filhos, depois o nome do aluno. */
function compareContexts(a: PortalStudentContext, b: PortalStudentContext): number {
  return (
    a.academyName.localeCompare(b.academyName, "pt-BR") ||
    a.academySlug.localeCompare(b.academySlug) ||
    (a.relation === b.relation ? 0 : a.relation === "self" ? -1 : 1) ||
    a.studentName.localeCompare(b.studentName, "pt-BR") ||
    a.studentId.localeCompare(b.studentId)
  );
}

/** Academia em que a conta é responsável, mas ainda sem nenhum filho visível. */
export type PortalPendingAcademy = { slug: string; name: string };

/** Tudo o que portal_contexts() diz da conta, separado em visível e à espera da conferência. */
export type PortalAccount = {
  /** Os alunos que a conta vê (o próprio aluno adulto e os filhos menores conferidos). */
  contexts: PortalStudentContext[];
  /**
   * Academias em que a conta está ligada a um responsável sem nenhum filho visível: a tela explica
   * que "a academia ainda precisa confirmar o seu vínculo". Não dá acesso a nada.
   */
  pendingAcademies: PortalPendingAcademy[];
};

/**
 * Separa as linhas de portal_contexts() (exportada para o teste): "self" e "guardian" com aluno são
 * os alunos visíveis; "pending_guardian" (só a academia, sem nada do aluno) é a academia em que o
 * vínculo de responsável legal ainda espera a conferência (20261226000200).
 */
export function readPortalContexts(rows: readonly ContextRow[]): PortalAccount {
  const contexts: PortalStudentContext[] = [];
  const pendingAcademies: PortalPendingAcademy[] = [];
  for (const row of rows) {
    if (!row.academy_slug) continue;
    if (isRelation(row.relation) && row.student_id && row.student_name !== null) {
      contexts.push({
        academySlug: row.academy_slug,
        academyName: row.academy_name,
        studentId: row.student_id,
        studentName: row.student_name,
        relation: row.relation,
      });
    } else if (
      row.relation === "pending_guardian" &&
      !pendingAcademies.some((a) => a.slug === row.academy_slug)
    ) {
      pendingAcademies.push({ slug: row.academy_slug, name: row.academy_name });
    }
  }
  return { contexts: contexts.sort(compareContexts), pendingAcademies };
}

/**
 * O que a conta da sessão vê no portal, em todas as academias (portal_contexts()). Sem sessão,
 * nada (não redireciona: a página /app usa isto para decidir o destino depois do login).
 * Deduplicado por requisição.
 */
export const getPortalAccount = cache(async (): Promise<PortalAccount> => {
  const user = await getCurrentUser();
  if (!user) return { contexts: [], pendingAcademies: [] };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_contexts");
  if (error) throw new Error("Falha ao carregar o portal.");
  return readPortalContexts(data ?? []);
});

/** Os alunos que a conta vê no portal, em todas as academias. */
export async function listPortalContexts(): Promise<PortalStudentContext[]> {
  return (await getPortalAccount()).contexts;
}

/** Academias do portal da conta, uma vez cada (a tela /portal). */
export type PortalAcademy = { slug: string; name: string; students: PortalStudentContext[] };

export function groupByAcademy(contexts: readonly PortalStudentContext[]): PortalAcademy[] {
  const out: PortalAcademy[] = [];
  for (const c of contexts) {
    const last = out.find((a) => a.slug === c.academySlug);
    if (last) last.students.push(c);
    else out.push({ slug: c.academySlug, name: c.academyName, students: [c] });
  }
  return out;
}

/**
 * Exige a conta (anônimo vai ao login e volta para o portal) e resolve o contexto do portal pelo
 * slug da URL e, para o responsável com mais de um filho, pelo `?aluno=<id>`:
 * - slug inválido, academia em que a conta não vê ninguém, ou id que não é de um aluno que a conta
 *   vê nesta academia → 404;
 * - sem `?aluno=`, o primeiro aluno da academia (a própria conta antes dos filhos).
 * O banco confere de novo em toda RPC portal_* (o slug e o aluno juntos). Nunca devolve membership
 * da equipe nem o academy_id: as RPCs do portal recebem o slug.
 */
export const requirePortal = cache(
  async (slug: string, studentId?: string | null): Promise<PortalSession> => {
    const parsed = slugSchema.safeParse(slug);
    if (!parsed.success) notFound();
    const user = await requireUser(`/portal/${parsed.data}`);

    const students = (await listPortalContexts()).filter((c) => c.academySlug === parsed.data);
    if (students.length === 0) notFound();

    let student: PortalStudentContext | undefined;
    if (studentId === undefined || studentId === null || studentId === "") {
      student = students[0];
    } else {
      const id = uuidSchema.safeParse(studentId);
      student = id.success ? students.find((s) => s.studentId === id.data) : undefined;
    }
    if (!student) notFound();

    return {
      user,
      academy: { slug: student.academySlug, name: student.academyName },
      student,
      students,
    };
  },
);

/**
 * A conta tem portal? (vê algum aluno, ou é responsável à espera da conferência). Decide o destino
 * depois do login, na página /app.
 */
export async function hasPortalAccess(): Promise<boolean> {
  const account = await getPortalAccount();
  return account.contexts.length > 0 || account.pendingAcademies.length > 0;
}
