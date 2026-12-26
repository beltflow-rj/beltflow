import "server-only";

import type { AlertContact } from "@/lib/actions/domain";
import { studentContacts } from "@/lib/data/student-contacts";
import { fetchAllRows } from "@/lib/paging";
import { loadSection } from "@/lib/sections";
import { createClient } from "@/lib/supabase/server";

// Sprint 19b — "Sua semana" (contrato docs/sprints/sprint-19/CONTRACT.md, seção 8). Tudo com a sessão de quem vê: a RLS
// e as funções do banco decidem o que cada papel lê. O dinheiro é a leitura do Caixa (getCashTotals), que a página só chama
// para can.seeFinance. `instructorId`: só as aulas dele (o professor).

const WEEK_ERROR = "Falha ao carregar os números da semana.";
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

/** Quantas aulas foram canceladas uma a uma no período: explicam a queda tanto quanto os dias sem aula. */
export async function countCancelledLessons(
  academyId: string,
  { from, to }: WeekRange,
  { instructorId = null }: Scope = {},
): Promise<number> {
  const supabase = await createClient();
  const query = supabase
    .from("class_sessions")
    .select("id", { count: "exact", head: true })
    .eq("academy_id", academyId)
    .eq("status", "cancelled")
    .gte("session_date", from)
    .lte("session_date", to);
  const { count, error } = await (instructorId ? query.eq("instructor_id", instructorId) : query);
  if (error) throw new Error(WEEK_ERROR);
  return count ?? 0;
}

export type AbsentStudent = {
  id: string;
  fullName: string;
  classes: string[];
  absences: number;
  /** Até quando ele está fora por ausência combinada; null: nada combinado. */
  awayUntil: string | null;
};

/** Quem faltou a mais de uma aula, quem só teve uma, em que uma falta diz pouco, e quem avisou que ia ficar fora. */
const weight = (s: AbsentStudent) => (s.awayUntil !== null ? 2 : s.absences === 1 ? 1 : 0);

/**
 * Quem levou falta em todas as aulas que teve no período e não treinou em nenhuma turma. Para o professor, só quem levou
 * falta numa aula dele. Quem só teve uma aula vem depois, e quem avisou que ia ficar fora, por último.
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
    .toSorted((a, b) => weight(a) - weight(b));
}

/** Os ids vão no endereço da leitura: em blocos, ele não passa do tamanho aceito. */
const BLOCK = 100;

/** Em quantas aulas do período cada aluno foi marcado, com a justificada, que não é falta. */
async function markedLessons(academyId: string, { from, to }: WeekRange, ids: readonly string[]) {
  const supabase = await createClient();
  const blocks = Array.from({ length: Math.ceil(ids.length / BLOCK) }, (_, i) =>
    ids.slice(i * BLOCK, (i + 1) * BLOCK),
  );
  const pages = await Promise.all(
    blocks.map((block) =>
      fetchAllRows(
        (first, last) =>
          supabase
            .from("attendance")
            .select("id, student_id, class_sessions!inner(id)", { count: "exact" })
            .eq("academy_id", academyId)
            .in("student_id", block)
            .in("class_sessions.status", ["open", "closed"])
            .gte("class_sessions.session_date", from)
            .lte("class_sessions.session_date", to)
            .order("id")
            .range(first, last),
        ABSENT_ERROR,
      ),
    ),
  );
  const total = new Map<string, number>();
  for (const row of pages.flat()) total.set(row.student_id, (total.get(row.student_id) ?? 0) + 1);
  return total;
}

export type AbsentRow = AbsentStudent & {
  contact: AlertContact | null;
  /** A falta foi em todas as aulas dele, sem nenhuma justificada no meio; false também se não deu para conferir. */
  everyLesson: boolean;
};

/** A mesma lista com o contato de quem não avisou e as aulas de cada um. O que não carregar fica de fora, e ela continua. */
export async function withContacts(
  academyId: string,
  students: readonly AbsentStudent[],
  range: WeekRange,
  today: string,
): Promise<AbsentRow[]> {
  const ids = students.flatMap((s) => (s.awayUntil === null ? [s.id] : []));
  const [contacts, lessons] = await Promise.all([
    loadSection(studentContacts(academyId, ids, today)),
    loadSection(
      markedLessons(
        academyId,
        range,
        students.map((s) => s.id),
      ),
    ),
  ]);
  return students.map((s) => ({
    ...s,
    contact: (contacts.ok && contacts.value.get(s.id)) || null,
    everyLesson: lessons.ok && lessons.value.get(s.id) === s.absences,
  }));
}
