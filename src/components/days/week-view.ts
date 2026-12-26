import { addDaysIso, lastNDaysRange } from "@/lib/classes/domain";
import type { WeekRange } from "@/lib/data/week";
import { rangeText } from "@/lib/days/domain";

// "Sua semana" (Sprint 19b): os 7 dias até hoje e os 7 antes deles. Sem dependência de servidor.

export function weekRanges(today: string): { current: WeekRange; previous: WeekRange } {
  return {
    current: lastNDaysRange(today, 7),
    previous: lastNDaysRange(addDaysIso(today, -7), 7),
  };
}

/** "71%", ou "Sem dados" quando nenhuma chamada fechada diz quem veio. */
export const rateText = (rate: number | null): string => (rate === null ? "Sem dados" : `${rate}%`);

/** Por que a semana teve menos aulas: os dias sem aula e as aulas canceladas uma a uma; null sem nenhum dos dois. */
export function fewerLessonsText(
  offDays: readonly { startsOn: string; endsOn: string }[],
  cancelled: number,
): string | null {
  const text = [
    offDays.length > 0
      ? `Houve dias sem aula: ${offDays.map((p) => rangeText(p.startsOn, p.endsOn)).join("; ")}.`
      : null,
    cancelled === 0
      ? null
      : cancelled === 1
        ? "1 aula foi cancelada."
        : `${cancelled} aulas foram canceladas.`,
  ].filter(Boolean);
  return text.length > 0 ? text.join(" ") : null;
}

/** "Faltou à única aula da semana", "Faltou às 3 aulas da semana"; com uma justificada no meio, só quantas faltas. */
export function absencesText({
  absences,
  everyLesson,
}: {
  absences: number;
  everyLesson: boolean;
}): string {
  if (absences === 1) return everyLesson ? "Faltou à única aula da semana" : "Faltou a 1 aula";
  return everyLesson ? `Faltou às ${absences} aulas da semana` : `Faltou a ${absences} aulas`;
}

/** "Ninguém faltou a todas as aulas.", "1 aluno faltou a todas as aulas.", e quantos avisaram antes. */
export function absentAllText(students: readonly { awayUntil: string | null }[]): string {
  const total = students.length;
  if (total === 0) return "Ninguém faltou a todas as aulas.";
  const away = students.filter((s) => s.awayUntil !== null).length;
  const base =
    total === 1 ? "1 aluno faltou a todas as aulas" : `${total} alunos faltaram a todas as aulas`;
  if (away === 0) return `${base}.`;
  if (away === total) return `${base}, com ausência combinada.`;
  return `${base}, ${away === 1 ? "1 deles" : `${away} deles`} com ausência combinada.`;
}
