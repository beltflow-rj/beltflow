import "server-only";

import type { AlertItem } from "@/lib/actions/domain";
import { addDaysIso } from "@/lib/classes/domain";
import { ATTENDANCE_LOOKBACK_DAYS } from "@/lib/classes/slots";
import { listMissedRolls, type MissedRoll } from "@/lib/data/attendance";
import { fetchAllRows } from "@/lib/paging";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

const ERROR = "Falha ao conferir as aulas sem chamada dos avisos.";

/** O primeiro dia do período do aviso: a volta do aluno ou o dia seguinte ao da última presença. */
function periodStart(alert: Pick<AlertItem, "kind" | "details">): string | null {
  if (alert.kind !== "absence_short" && alert.kind !== "absence_long") return null;
  const { since, lastPresentOn } = alert.details;
  if (since) return since;
  return lastPresentOn ? addDaysIso(lastPresentOn, 1) : null;
}

/**
 * Para cada aviso de sumiço, as aulas das turmas do aluno que ficaram sem chamada no período dele, da mais recente para
 * a mais antiga: ele pode ter treinado, e a mensagem de "sentimos sua falta" estaria errada. Vai até onde a Frequência
 * ainda deixa abrir (30 dias). A aula que pode ser a mesma de outra hora, já com chamada, fica de fora. Só para quem faz
 * chamada; sem aviso de sumiço, nada é lido.
 */
export async function missedRollsOfAlerts(
  academyId: string,
  alerts: readonly AlertItem[],
  today: string,
  { role }: { role: AcademyRole },
): Promise<Map<string, MissedRoll[]>> {
  const found = new Map<string, MissedRoll[]>();
  const absences = alerts.flatMap((alert) => {
    const from = periodStart(alert);
    return from && alert.studentId ? [{ id: alert.id, studentId: alert.studentId, from }] : [];
  });
  if (absences.length === 0 || !can.takeAttendance(role)) return found;

  const first = absences.reduce((min, { from }) => (from < min ? from : min), today);
  const days = Math.round((Date.parse(today) - Date.parse(first)) / 86_400_000);
  if (days < 1) return found;
  const missed = (
    await listMissedRolls(academyId, today, {
      role,
      days: Math.min(days, ATTENDANCE_LOOKBACK_DAYS),
    })
  ).filter((roll) => roll.maybeDoneAt === null);
  if (missed.length === 0) return found;

  const supabase = await createClient();
  const enrollments = await fetchAllRows(
    (from, to) =>
      supabase
        .from("class_enrollments")
        .select("id, class_id, student_id, starts_on, ends_on", { count: "exact" })
        .eq("academy_id", academyId)
        .in("class_id", [...new Set(missed.map((roll) => roll.classId))])
        .order("id")
        .range(from, to),
    ERROR,
  );
  for (const { id, studentId, from } of absences) {
    const own = enrollments.filter((row) => row.student_id === studentId);
    const rolls = missed.filter(
      ({ classId, sessionDate }) =>
        sessionDate >= from &&
        own.some(
          (row) =>
            row.class_id === classId &&
            row.starts_on <= sessionDate &&
            (row.ends_on === null || row.ends_on >= sessionDate),
        ),
    );
    if (rolls.length > 0) found.set(id, rolls);
  }
  return found;
}
