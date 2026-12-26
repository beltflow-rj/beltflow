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

const WEEKDAY_DATE = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});

/** "2026-12-26" → "sábado, 26/12" (data sem fuso, como formatDateLong). */
export function formatWeekdayDate(isoDate: string): string {
  return WEEKDAY_DATE.format(calendarDate(isoDate));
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

/**
 * A turma e o dia de uma aula, para quando a chamada dela não está na tela (aviso de marcação não
 * salva): "Treino livre, 18/12". A data é a local da academia, sem o ano. O aviso põe o horário
 * logo depois, inteiro numa linha (TimeRange).
 */
export function formatRollName(className: string, sessionDate: string): string {
  const date = calendarDate(sessionDate);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${className}, ${day}/${month}`;
}

/** Uma aula numa linha só: "Treino livre, 18/12, 07:00–08:00" (formatRollName e o horário). */
export function formatRollTitle(
  className: string,
  sessionDate: string,
  startTime: string,
  endTime: string,
): string {
  return `${formatRollName(className, sessionDate)}, ${formatTimeRange(startTime, endTime)}`;
}

/** Aula aberta que ainda não começou (só aviso, nunca bloqueia): "Esta aula começa às 19:00." */
export function sessionStartsText(startTime: string): string {
  return `Esta aula começa às ${startTime}.`;
}

/**
 * "Fechar chamada" antes do fim da aula (só aviso, nunca bloqueia):
 * "Esta aula ainda não terminou: vai até 20:30."
 */
export function sessionNotEndedText(endTime: string): string {
  return `Esta aula ainda não terminou: vai até ${endTime}.`;
}

/** A aula que o professor não abre mais (48 horas depois do fim) e a quem pedir: na aula, na lista e no destaque. */
export const WINDOW_EXPIRED_TEXT = "Prazo do professor encerrado.";
export const WINDOW_EXPIRED_ASK = "Peça ao dono ou a um administrador para abrir.";
/** O mesmo, para a chamada que ficou aberta. */
export const WINDOW_EXPIRED_ASK_CLOSE = "Peça ao dono ou a um administrador para fechar.";

/** O que os destaques mandam conferir na aula que pode ser a mesma de uma chamada já feita. */
const SAME_CLASS_CHECK = " se não é a mesma aula";
const doneInSome = (count: number) => `Em ${count} delas, a turma já tem chamada neste dia.`;

/**
 * Das aulas sem chamada do dia, a dúvida que os destaques contam antes de pedir: a turma já tem chamada, e pode ser a
 * mesma aula (maybeDoneAt); ou o horário saiu da grade, e pode não ter havido aula (offGrid). `check` completa o
 * "Confira". null sem nenhuma dúvida.
 */
export function missedDoubt(
  missed: readonly {
    className: string;
    startTime: string;
    maybeDoneAt: string | null;
    offGrid: boolean;
  }[],
): { text: string; check: string } | null {
  const done = missed.filter((slot) => slot.maybeDoneAt !== null);
  const gone = missed.filter((slot) => slot.maybeDoneAt === null && slot.offGrid);
  const [first] = [...done, ...gone];
  if (!first) return null;
  const check = gone.length === 0 ? SAME_CLASS_CHECK : done.length === 0 ? " se houve aula" : "";
  if (missed.length === 1) {
    const why = first.maybeDoneAt
      ? `a turma já tem a das ${first.maybeDoneAt}`
      : "o horário saiu da grade";
    const text = `A aula de ${first.className} das ${first.startTime} ficou sem chamada, mas ${why}.`;
    return { text, check };
  }
  const text = [
    done.length > 0 ? doneInSome(done.length) : "",
    gone.length > 0 ? `Em ${gone.length} delas, o horário saiu da grade.` : "",
  ];
  return { text: text.filter(Boolean).join(" "), check };
}

/**
 * A mesma dúvida na aula de agora, ou na próxima, que ainda não ficou sem chamada. `what` diz qual é, sem o ponto:
 * "Adulto está acontecendo agora, até as 20:30".
 */
export function doubtAhead(
  what: string,
  ahead: readonly { maybeDoneAt: string | null }[],
): { text: string; check: string } | null {
  const done = ahead.flatMap((slot) => slot.maybeDoneAt ?? []);
  if (done.length === 0) return null;
  const text =
    ahead.length === 1
      ? `${what}, mas a turma já tem a chamada das ${done[0]}.`
      : `${what}. ${doneInSome(done.length)}`;
  return { text, check: SAME_CLASS_CHECK };
}

const WEEKDAY_LIST = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/** Segunda primeiro, domingo por último (como a semana de treino é lida). */
const weekOrder = (weekday: number) => (weekday + 6) % 7;

/** Texto do resumo da grade sem nenhum horário. */
export const NO_SCHEDULE_TEXT = "Sem horários na grade";

/**
 * Partes do resumo da grade semanal, um horário por parte, na ordem do dia: os dias ("Seg, Qua e
 * Sex"; "Todos os dias") e o horário ("19:00–20:30"). A tela não deixa o horário quebrar no
 * travessão (ScheduleSummary); formatScheduleSummary junta as partes num texto só.
 */
export function scheduleSummaryParts(
  schedules: readonly { weekday: number; startTime: string; endTime: string }[],
): { days: string; range: string }[] {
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
  return [...groups.values()].map(({ range, days }) => ({
    days:
      days.size === 7
        ? "Todos os dias"
        : WEEKDAY_LIST.format(
            [...days]
              .sort((a, b) => weekOrder(a) - weekOrder(b))
              .map((d) => WEEKDAY_SHORT_LABELS[d] ?? String(d)),
          ),
    range,
  }));
}

/**
 * Resumo da grade semanal: "Seg, Qua e Sex, 19:00–20:30"; "Todos os dias, 07:00–08:00";
 * horários diferentes separados por ponto e vírgula. Sem horário: "Sem horários na grade".
 */
export function formatScheduleSummary(
  schedules: readonly { weekday: number; startTime: string; endTime: string }[],
): string {
  if (schedules.length === 0) return NO_SCHEDULE_TEXT;
  return scheduleSummaryParts(schedules)
    .map(({ days, range }) => `${days}, ${range}`)
    .join("; ");
}

/**
 * Arquivar a turma: os horários dela saem da Frequência (nenhuma aula nova aparece como "Não
 * aberta"), mas as aulas que já existem continuam lá (contrato 5.4: a aula de uma data aparece
 * sempre, e a chamada aberta pode ser fechada). Confirmação do arquivamento e aviso da turma
 * arquivada.
 */
export const ARCHIVE_CONFIRM_TEXT =
  "A turma sai da lista de turmas e os horários dela saem da Frequência. Aulas já abertas continuam na Frequência até serem fechadas. O histórico fica guardado e dá para desarquivar depois.";
export const ARCHIVED_CLASS_TEXT =
  "Turma arquivada. Os horários dela saem da Frequência e ela não recebe matrículas. Aulas já abertas continuam na Frequência até serem fechadas. O histórico continua aqui.";

/** "Kids, 6 a 11 anos"; "Adultos, a partir de 16 anos"; "Todas as idades". */
export function formatClassAudience(
  audience: ClassAudience,
  minAge: number | null,
  maxAge: number | null,
): string {
  const ages = formatAgeRange(minAge, maxAge);
  const label = AUDIENCE_LABELS[audience];
  // "Todas as idades, 5 a 12 anos" se contradiz: com idade marcada, é ela que vale.
  if (audience === "all" && ages) return ages;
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
