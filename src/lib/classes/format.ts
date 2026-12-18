import {
  addDaysIso,
  AUDIENCE_LABELS,
  type ClassAudience,
  formatAgeRange,
  isCalendarDate,
  type SessionStatus,
  WEEKDAY_SHORT_LABELS,
} from "@/lib/classes/domain";

// Textos de exibição de turmas e chamada, iguais em todas as telas (Chamada, chamada da aula,
// Turmas, turma, ficha do aluno e início). Sem dependência de servidor; testado em
// tests/unit/classes-format.test.ts. Sem ponto médio como separador (regra da marca).

const LONG_DATE = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const LONG_DATE_WITH_YEAR = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function calendarDate(isoDate: string): Date {
  if (!isCalendarDate(isoDate)) {
    throw new RangeError(`Data inválida: ${JSON.stringify(isoDate)}. Use AAAA-MM-DD.`);
  }
  return new Date(`${isoDate}T00:00:00Z`);
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);

/** "2026-12-18" → "sexta-feira, 18 de dezembro" (data sem fuso: é a data local da academia). */
export function formatDateLong(isoDate: string): string {
  return LONG_DATE.format(calendarDate(isoDate));
}

/**
 * Título do dia na tela "Chamada": "Hoje, sexta-feira, 18 de dezembro",
 * "Ontem, quinta-feira, 17 de dezembro" ou "Quarta-feira, 16 de dezembro". Com o ano quando
 * não é o ano de hoje ("Sábado, 20 de dezembro de 2025").
 */
export function formatDayHeading(isoDate: string, today: string): string {
  const sameYear = isoDate.slice(0, 4) === today.slice(0, 4);
  const label = (sameYear ? LONG_DATE : LONG_DATE_WITH_YEAR).format(calendarDate(isoDate));
  if (isoDate === today) return `Hoje, ${label}`;
  if (isoDate === addDaysIso(today, -1)) return `Ontem, ${label}`;
  return capitalize(label);
}

/** "19:00" e "20:30" → "19:00–20:30". */
export function formatTimeRange(startTime: string, endTime: string): string {
  return `${startTime}–${endTime}`;
}

const WEEKDAY_LIST = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/** Segunda primeiro, domingo por último (como a semana de treino é lida). */
const weekOrder = (weekday: number) => (weekday + 6) % 7;

/**
 * Resumo da grade semanal: "Seg, Qua e Sex, 19:00–20:30"; "Todos os dias, 07:00–08:00";
 * horários diferentes separados por ponto e vírgula. Sem horário: "Sem horários na grade".
 */
export function formatScheduleSummary(
  schedules: readonly { weekday: number; startTime: string; endTime: string }[],
): string {
  if (schedules.length === 0) return "Sem horários na grade";
  const groups = new Map<string, { range: string; days: Set<number> }>();
  const sorted = [...schedules].sort(
    (a, b) => a.startTime.localeCompare(b.startTime) || weekOrder(a.weekday) - weekOrder(b.weekday),
  );
  for (const s of sorted) {
    const range = formatTimeRange(s.startTime, s.endTime);
    const group = groups.get(range) ?? { range, days: new Set<number>() };
    group.days.add(s.weekday);
    groups.set(range, group);
  }
  return [...groups.values()]
    .map(({ range, days }) => {
      const label =
        days.size === 7
          ? "Todos os dias"
          : WEEKDAY_LIST.format(
              [...days]
                .sort((a, b) => weekOrder(a) - weekOrder(b))
                .map((d) => WEEKDAY_SHORT_LABELS[d] ?? String(d)),
            );
      return `${label}, ${range}`;
    })
    .join("; ");
}

/** "Kids, 6 a 11 anos"; "Adultos, a partir de 16 anos"; "Todas as idades". */
export function formatClassAudience(
  audience: ClassAudience,
  minAge: number | null,
  maxAge: number | null,
): string {
  const ages = formatAgeRange(minAge, maxAge);
  const label = AUDIENCE_LABELS[audience];
  return ages ? `${label}, ${ages.charAt(0).toLocaleLowerCase("pt-BR")}${ages.slice(1)}` : label;
}

/** 0 → "Nenhum aluno"; 1 → "1 aluno"; 12 → "12 alunos". */
export function formatStudentCount(count: number): string {
  if (count === 0) return "Nenhum aluno";
  return count === 1 ? "1 aluno" : `${count} alunos`;
}

/**
 * Lista principal da chamada naquela data (experimental e ativo; afastados e avulsos fora), no
 * card da tela "Chamada": 0 → "Nenhum aluno na chamada"; 1 → "1 aluno na chamada"; 16 → "16
 * alunos na chamada". Não é o "N alunos" das Turmas, que conta todas as matrículas abertas de
 * quem pode treinar.
 */
export function formatRollCount(count: number): string {
  if (count === 0) return "Nenhum aluno na chamada";
  return count === 1 ? "1 aluno na chamada" : `${count} alunos na chamada`;
}

/** "8 de 12 marcados" (lista principal da chamada). */
export function formatMarkedDetail(marked: number, total: number): string {
  return `${marked} de ${total} ${total === 1 ? "marcado" : "marcados"}`;
}

/** 0 → "Nenhum presente"; 1 → "1 presente"; 10 → "10 presentes". */
export function formatPresentDetail(present: number): string {
  if (present === 0) return "Nenhum presente";
  return present === 1 ? "1 presente" : `${present} presentes`;
}

/**
 * Complemento do selo de uma aula do dia (SessionStatusBadge `detail`): aberta → "8 de 12
 * marcados"; fechada → "10 presentes"; cancelada → o motivo; não aberta → null. Sem contagens
 * (papel que não vê o detalhe das presenças), só o motivo do cancelamento.
 */
export function slotStatusDetail(slot: {
  session: { status: SessionStatus; cancelReason: string | null } | null;
  enrolledCount: number;
  counts: { markedOfRoll: number; present: number } | null;
}): string | null {
  const { session, counts } = slot;
  if (!session) return null;
  if (session.status === "cancelled") return session.cancelReason;
  if (!counts) return null;
  return session.status === "open"
    ? formatMarkedDetail(counts.markedOfRoll, slot.enrolledCount)
    : formatPresentDetail(counts.present);
}
