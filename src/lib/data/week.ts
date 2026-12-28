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

/** Os ids vão no endereço da leitura: em blocos, ele não passa do tamanho aceito. */
const BLOCK = 100;
const inBlocks = <T>(all: readonly T[], size = BLOCK): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, i) =>
    all.slice(i * size, (i + 1) * size),
  );

/**
 * As aulas do período, para depois ler só as presenças delas. Filtrar as presenças pela data da aula numa consulta só fazia
 * o banco cruzar todas as da academia: com um ano de aulas, a Visão geral e Sua semana levavam 2 segundos, sempre
 * (docs/research/YEAR_SPEED_28_12_2026.md).
 */
async function lessonIds(
  academyId: string,
  { from, to }: WeekRange,
  status: ("open" | "closed")[],
  errorMessage: string,
  { instructorId = null }: Scope = {},
): Promise<string[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows((first, last) => {
    const query = supabase
      .from("class_sessions")
      .select("id", { count: "exact" })
      .eq("academy_id", academyId)
      .in("status", status)
      .gte("session_date", from)
      .lte("session_date", to);
    return (instructorId ? query.eq("instructor_id", instructorId) : query)
      .order("id")
      .range(first, last);
  }, errorMessage);
  return rows.map((row) => row.id);
}

export async function getWeekNumbers(
  academyId: string,
  range: WeekRange,
  scope: Scope = {},
): Promise<WeekNumbers> {
  const [supabase, lessons] = await Promise.all([
    createClient(),
    lessonIds(academyId, range, ["closed"], WEEK_ERROR, scope),
  ]);
  const marks = async (status: "present" | "absent") => {
    const counts = await Promise.all(
      inBlocks(lessons).map((block) =>
        supabase
          .from("attendance")
          .select("student_id", { count: "exact", head: true })
          .eq("academy_id", academyId)
          .eq("status", status)
          .in("session_id", block),
      ),
    );
    if (counts.some(({ error }) => error)) throw new Error(WEEK_ERROR);
    return counts.reduce((sum, { count }) => sum + (count ?? 0), 0);
  };
  const [came, missed] = await Promise.all([marks("present"), marks("absent")]);
  const total = came + missed;
  return {
    lessons: lessons.length,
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
  /** Quem levou falta numa aula do professor. */
  const missedHis = async () => {
    const lessons = await lessonIds(academyId, { from, to }, ["closed"], ABSENT_ERROR, {
      instructorId,
    });
    const pages = await Promise.all(
      inBlocks(lessons).map((block) =>
        fetchAllRows(
          (first, last) =>
            supabase
              .from("attendance")
              .select("id, student_id", { count: "exact" })
              .eq("academy_id", academyId)
              .eq("status", "absent")
              .in("session_id", block)
              .order("id")
              .range(first, last),
          ABSENT_ERROR,
        ),
      ),
    );
    return new Set(pages.flat().map((row) => row.student_id));
  };
  const [all, mine] = await Promise.all([
    supabase.rpc("absent_all_sessions", { p_academy_id: academyId, p_from: from, p_to: to }),
    instructorId ? missedHis() : null,
  ]);
  if (all.error) throw new Error(ABSENT_ERROR);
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

/** Em quantas aulas do período cada aluno foi marcado, com a justificada, que não é falta. */
async function markedLessons(academyId: string, range: WeekRange, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const [supabase, lessons] = await Promise.all([
    createClient(),
    lessonIds(academyId, range, ["open", "closed"], ABSENT_ERROR),
  ]);
  // Alunos e aulas no mesmo endereço: metade de cada um.
  const blocks = inBlocks(ids, BLOCK / 2).flatMap((students) =>
    inBlocks(lessons, BLOCK / 2).map((sessions) => ({ students, sessions })),
  );
  const pages = await Promise.all(
    blocks.map(({ students, sessions }) =>
      fetchAllRows(
        (first, last) =>
          supabase
            .from("attendance")
            .select("id, student_id", { count: "exact" })
            .eq("academy_id", academyId)
            .in("student_id", students)
            .in("session_id", sessions)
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
