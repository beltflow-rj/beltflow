import "server-only";

import { addDaysIso, isCalendarDate, todayIn } from "@/lib/classes/domain";
import { isUuid } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import {
  type DayTrial,
  type GridHour,
  NO_CLASS_PAST_DAYS,
  type NoClassPeriod,
  periodFor,
} from "@/lib/days/domain";
import { fetchAllRows } from "@/lib/paging";
import { createClient } from "@/lib/supabase/server";

// Sprint 19b — leitura dos dias sem aula e da ausência combinada (contrato docs/sprints/sprint-19/CONTRACT.md, seções 1
// e 2). A RLS mostra os dias sem aula à equipe inteira, e a ausência combinada a dono, administrador e professor: o
// financeiro nem chama listPlannedAbsences (can.managePlannedAbsence). Quem escreve são as funções do banco
// (src/features/days/actions.ts).

const PERIODS_ERROR = "Falha ao carregar os dias sem aula.";
const ABSENCES_ERROR = "Falha ao carregar as ausências combinadas.";
const TRIALS_ERROR = "Falha ao carregar as aulas experimentais do dia.";

/** Os registros que tocam em algum dia de `from` a `to` (inclusive), do que começa antes para o que começa depois. */
export async function listNoClassPeriods(
  academyId: string,
  { from, to }: { from: string; to?: string },
): Promise<NoClassPeriod[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows((first, last) => {
    const query = supabase
      .from("no_class_periods")
      .select("id, starts_on, ends_on, audience, reason, no_class_period_classes(class_id)", {
        count: "exact",
      })
      .eq("academy_id", academyId)
      .gte("ends_on", from);
    return (to ? query.lte("starts_on", to) : query)
      .order("starts_on")
      .order("id")
      .range(first, last);
  }, PERIODS_ERROR);
  return rows.map((r) => ({
    id: r.id,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    classIds: r.audience === "all" ? null : r.no_class_period_classes.map((c) => c.class_id),
    reason: r.reason,
  }));
}

/**
 * O registro que deixa a turma sem aula no dia, para avisar antes de abrir a chamada; null também quando já existe aula
 * dela nesse dia, porque a chamada vale mais.
 */
export async function noClassPeriodOn(
  academyId: string,
  classId: string,
  date: string,
): Promise<NoClassPeriod | null> {
  if (!isUuid(classId) || !isCalendarDate(date)) return null;
  const period = periodFor(
    await listNoClassPeriods(academyId, { from: date, to: date }),
    classId,
    date,
  );
  if (!period) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("class_sessions")
    .select("id")
    .eq("academy_id", academyId)
    .eq("class_id", classId)
    .eq("session_date", date)
    .neq("status", "cancelled")
    .limit(1);
  if (error) throw new Error(PERIODS_ERROR);
  return data.length > 0 ? null : period;
}

/** A grade das turmas em uso e as chamadas dos últimos dias, só com o que a prévia do registro conta. */
export async function noClassGrid(
  academyId: string,
  today: string,
): Promise<{ grid: GridHour[]; held: { classId: string; date: string }[] }> {
  const [supabase, { timezone }] = await Promise.all([
    createClient(),
    getAcademySettings(academyId),
  ]);
  const [hours, sessions] = await Promise.all([
    fetchAllRows(
      (first, last) =>
        supabase
          .from("class_schedules")
          .select("id, class_id, weekday, created_at, classes!inner(archived_at)", {
            count: "exact",
          })
          .eq("academy_id", academyId)
          .eq("active", true)
          .is("classes.archived_at", null)
          .order("id")
          .range(first, last),
      PERIODS_ERROR,
    ),
    fetchAllRows(
      (first, last) =>
        supabase
          .from("class_sessions")
          .select("id, class_id, session_date", { count: "exact" })
          .eq("academy_id", academyId)
          .neq("status", "cancelled")
          .gte("session_date", addDaysIso(today, -NO_CLASS_PAST_DAYS))
          .order("id")
          .range(first, last),
      PERIODS_ERROR,
    ),
  ]);
  return {
    grid: hours.map((h) => ({
      classId: h.class_id,
      weekday: h.weekday,
      since: todayIn(timezone, new Date(h.created_at)),
    })),
    held: sessions.map((s) => ({ classId: s.class_id, date: s.session_date })),
  };
}

/**
 * Até quando cada aluno está fora por ausência combinada, valendo em `on` (o hoje da academia, ou o dia da aula).
 * `studentIds`: só esses. Quem chama confere can.managePlannedAbsence.
 */
export async function listPlannedAbsences(
  academyId: string,
  on: string,
  studentIds?: readonly string[],
): Promise<Map<string, string>> {
  if (studentIds?.length === 0) return new Map();
  const supabase = await createClient();
  const rows = await fetchAllRows((first, last) => {
    const query = supabase
      .from("student_planned_absences")
      .select("student_id, away_until", { count: "exact" })
      .eq("academy_id", academyId)
      .gte("away_until", on);
    return (studentIds?.length === 1 ? query.eq("student_id", studentIds[0]!) : query)
      .order("student_id")
      .range(first, last);
  }, ABSENCES_ERROR);
  const wanted = studentIds && new Set(studentIds);
  return new Map(
    rows.flatMap((r) =>
      !wanted || wanted.has(r.student_id) ? [[r.student_id, r.away_until] as const] : [],
    ),
  );
}

/**
 * Quem vem para a aula experimental da turma no dia, de hoje a 3 dias atrás: o nome e a idade, sem contato
 * (class_day_trials confere o papel). Fora desse prazo, ninguém.
 */
export async function listDayTrials(classId: string, on: string): Promise<DayTrial[]> {
  if (!isUuid(classId) || !isCalendarDate(on)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("class_day_trials", {
    p_class_id: classId,
    p_on: on,
  });
  if (error) throw new Error(TRIALS_ERROR);
  return data.map((t) => ({ name: t.visitor_name, age: t.age ?? null }));
}
