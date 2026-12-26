import "server-only";

import type { AlertContact } from "@/lib/actions/domain";
import { studentContacts } from "@/lib/data/student-contacts";
import { fetchAllRows } from "@/lib/paging";
import { loadSection } from "@/lib/sections";
import { createClient } from "@/lib/supabase/server";

// Sprint 19b — "Sua semana" (contrato docs/sprints/sprint-19/CONTRACT.md, seção 8). Tudo com a sessão de quem vê: a RLS
// e as funções do banco decidem o que cada papel lê. O dinheiro é uma leitura à parte (receivedBetween), que a página só
// chama para can.seeFinance. `instructorId`: só as aulas dele (o professor).

const WEEK_ERROR = "Falha ao carregar os números da semana.";
const RECEIVED_ERROR = "Falha ao carregar o que entrou na semana.";
const ABSENT_ERROR = "Falha ao carregar quem faltou a todas.";

export type WeekRange = { from: string; to: string };
type Scope = { instructorId?: string | null };

export type WeekNumbers = {
  /** Aulas com a chamada fechada. */
  lessons: number;
  /** Presenças ÷ (presenças + faltas) nessas aulas, em % inteiro; null sem nenhuma das duas. */
  rate: number | null;
};

export async function getWeekNumbers(
  academyId: string,
  { from, to }: WeekRange,
  { instructorId = null }: Scope = {},
): Promise<WeekNumbers> {
  const supabase = await createClient();
  const sessions = supabase
    .from("class_sessions")
    .select("id", { count: "exact", head: true })
    .eq("academy_id", academyId)
    .eq("status", "closed")
    .gte("session_date", from)
    .lte("session_date", to);
  const marks = (status: "present" | "absent") => {
    const query = supabase
      .from("attendance")
      .select("student_id, class_sessions!inner(id)", { count: "exact", head: true })
      .eq("academy_id", academyId)
      .eq("status", status)
      .eq("class_sessions.status", "closed")
      .gte("class_sessions.session_date", from)
      .lte("class_sessions.session_date", to);
    return instructorId ? query.eq("class_sessions.instructor_id", instructorId) : query;
  };
  const [lessons, present, absent] = await Promise.all([
    instructorId ? sessions.eq("instructor_id", instructorId) : sessions,
    marks("present"),
    marks("absent"),
  ]);
  if (lessons.error || present.error || absent.error) throw new Error(WEEK_ERROR);
  const came = present.count ?? 0;
  const total = came + (absent.count ?? 0);
  return {
    lessons: lessons.count ?? 0,
    rate: total === 0 ? null : Math.round((came / total) * 100),
  };
}

/**
 * Quanto entrou, em centavos: os pagamentos do período pelo dia do pagamento, sem os estornados, como no Caixa (19a). Só
 * para quem vê o Financeiro (can.seeFinance): para os outros, a RLS devolveria zero, e a tela mostraria um zero falso.
 */
export async function receivedBetween(academyId: string, { from, to }: WeekRange): Promise<number> {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (first, last) =>
      supabase
        .from("payments")
        .select("id, amount_cents", { count: "exact" })
        .eq("academy_id", academyId)
        .is("reversed_at", null)
        .gte("paid_on", from)
        .lte("paid_on", to)
        .order("id")
        .range(first, last),
    RECEIVED_ERROR,
  );
  return rows.reduce((sum, row) => sum + row.amount_cents, 0);
}

export type AbsentStudent = {
  id: string;
  fullName: string;
  classes: string[];
  absences: number;
  /** Até quando ele está fora por ausência combinada; null: nada combinado. */
  awayUntil: string | null;
};

/**
 * Quem levou falta em todas as aulas que teve no período e não treinou em nenhuma turma. Para o professor, só quem levou
 * falta numa aula dele. Quem avisou que ia ficar fora vem por último.
 */
export async function listAbsentAll(
  academyId: string,
  { from, to }: WeekRange,
  { instructorId = null }: Scope = {},
): Promise<AbsentStudent[]> {
  const supabase = await createClient();
  const [all, own] = await Promise.all([
    supabase.rpc("absent_all_sessions", { p_academy_id: academyId, p_from: from, p_to: to }),
    instructorId
      ? fetchAllRows(
          (first, last) =>
            supabase
              .from("attendance")
              .select("id, student_id, class_sessions!inner(id)", { count: "exact" })
              .eq("academy_id", academyId)
              .eq("status", "absent")
              .eq("class_sessions.status", "closed")
              .eq("class_sessions.instructor_id", instructorId)
              .gte("class_sessions.session_date", from)
              .lte("class_sessions.session_date", to)
              .order("id")
              .range(first, last),
          ABSENT_ERROR,
        )
      : null,
  ]);
  if (all.error) throw new Error(ABSENT_ERROR);
  const mine = own && new Set(own.map((row) => row.student_id));
  return all.data
    .filter((s) => !mine || mine.has(s.student_id))
    .map((s) => ({
      id: s.student_id,
      fullName: s.full_name,
      classes: s.class_names,
      absences: s.absences,
      awayUntil: s.away_until ?? null,
    }))
    .toSorted((a, b) => Number(a.awayUntil !== null) - Number(b.awayUntil !== null));
}

/** A mesma lista com o contato de quem não avisou; sem os contatos, ela continua, sem o botão. */
export async function withContacts(
  academyId: string,
  students: readonly AbsentStudent[],
  today: string,
): Promise<(AbsentStudent & { contact: AlertContact | null })[]> {
  const ids = students.flatMap((s) => (s.awayUntil === null ? [s.id] : []));
  const contacts = await loadSection(studentContacts(academyId, ids, today));
  return students.map((s) => ({
    ...s,
    contact: (contacts.ok && contacts.value.get(s.id)) || null,
  }));
}
