import { ageOn, todayIn } from "@/lib/students/domain";

// Regras de domínio de turmas, grade semanal, aulas (sessões) e chamada. Sem dependência de
// servidor: usado também no cliente. Espelho da migration
// supabase/migrations/20261220000100_classes_attendance.sql: o banco é a fonte de verdade e
// confere tudo de novo; estas funções só decidem o que a interface mostra e oferece.

// Mesmas regras do domínio de alunos, reexportadas (um lugar só, sem duplicar).
export { ageOn, todayIn };

/** Valores dos enums do banco, na mesma ordem do SQL (class_audience, session_status, attendance_status). */
export const CLASS_AUDIENCES = ["kids", "adults", "all"] as const;
export const SESSION_STATUSES = ["open", "closed", "cancelled"] as const;
export const ATTENDANCE_STATUSES = ["present", "absent", "excused"] as const;

export type ClassAudience = (typeof CLASS_AUDIENCES)[number];
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const AUDIENCE_LABELS: Record<ClassAudience, string> = {
  kids: "Kids",
  adults: "Adultos",
  all: "Todas as idades",
};

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  open: "Aberta",
  closed: "Fechada",
  cancelled: "Cancelada",
};

/** Rótulos completos (histórico da turma e ficha do aluno). */
export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: "Presente",
  absent: "Falta",
  excused: "Falta justificada",
};

/** Rótulos curtos dos botões da chamada. */
export const ATTENDANCE_STATUS_SHORT_LABELS: Record<AttendanceStatus, string> = {
  present: "Presente",
  absent: "Falta",
  excused: "Justificada",
};

/** Dia da semana como no Postgres (extract(dow ...)) e no JavaScript (getUTCDay): 0 = domingo. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

export const WEEKDAY_SHORT_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export function isWeekday(value: unknown): value is Weekday {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6;
}

/** Prazo do professor para mexer na chamada, contado do FIM da aula (D-S3-4). */
export const CORRECTION_WINDOW_HOURS = 48;

/**
 * Frequência da ficha do aluno: os últimos 30 dias até hoje (plano da Sprint 03, seção 6), ou
 * seja, lastNDaysRange(hoje, ATTENDANCE_RATE_DAYS). É também o ÚNICO período que o financeiro
 * pode pedir a student_attendance_summary (D-S3-10; ver canChooseAttendancePeriod).
 */
export const ATTENDANCE_RATE_DAYS = 30;

// ---------------------------------------------------------------- datas sem fuso (AAAA-MM-DD)

/**
 * AAAA-MM-DD que existe no calendário e que o Postgres aceita. Mesma regra de
 * src/lib/validations/students.ts: o `Date` do JavaScript "rola" datas impossíveis
 * (2026-02-30 vira 2026-03-02), então a volta para texto precisa bater com a entrada.
 * O Postgres não tem ano 0000.
 */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Meia-noite UTC da data: só para aritmética de calendário, nunca para exibir um instante. */
function calendarDate(isoDate: string): Date {
  if (!isCalendarDate(isoDate)) {
    throw new RangeError(`Data inválida: ${JSON.stringify(isoDate)}. Use AAAA-MM-DD.`);
  }
  return new Date(`${isoDate}T00:00:00Z`);
}

function assertInteger(value: number, what: string): void {
  if (!Number.isInteger(value)) throw new RangeError(`${what} precisa ser um número inteiro.`);
}

/**
 * Dia da semana (0 = domingo) de uma data AAAA-MM-DD. A data já é a local da academia
 * (session_date, "hoje" de todayIn), então não há fuso a aplicar aqui.
 */
export function weekdayOf(isoDate: string): Weekday {
  return calendarDate(isoDate).getUTCDay() as Weekday;
}

/** Soma (ou subtrai, com `days` negativo) dias de calendário a uma data AAAA-MM-DD. */
export function addDaysIso(isoDate: string, days: number): string {
  assertInteger(days, "A quantidade de dias");
  const date = calendarDate(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  const result = date.toISOString().slice(0, 10);
  if (!isCalendarDate(result)) {
    throw new RangeError(
      `A conta ${isoDate} ${days >= 0 ? "+" : "−"} ${Math.abs(days)} dias sai do calendário.`,
    );
  }
  return result;
}

/**
 * Período dos últimos N dias com hoje incluído, nos dois extremos: N = 30 → de hoje − 29
 * até hoje (os p_from e p_to de student_attendance_summary).
 */
export function lastNDaysRange(todayIso: string, days: number): { from: string; to: string } {
  assertInteger(days, "A quantidade de dias");
  if (days < 1) throw new RangeError("O período precisa ter pelo menos 1 dia.");
  return { from: addDaysIso(todayIso, -(days - 1)), to: addDaysIso(todayIso, 0) };
}

// ---------------------------------------------------------------- horário local (time do Postgres)

const MINUTES_PER_DAY = 24 * 60;

/** "HH:MM", "HH:MM:SS" ou "HH:MM:SS.ffffff" (como o Postgres devolve `time`), de 00:00 a 23:59. */
const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d{1,6})?)?$/;

/** Minutos desde a meia-noite: "19:00:00" → 1140. */
export function minutesOfDay(time: string): number {
  const found = TIME_OF_DAY.exec(time);
  if (!found) throw new RangeError(`Horário inválido: ${JSON.stringify(time)}. Use HH:MM.`);
  return Number(found[1]) * 60 + Number(found[2]);
}

function assertMinutes(durationMinutes: number): void {
  assertInteger(durationMinutes, "A duração");
  if (durationMinutes < 0) throw new RangeError("A duração não pode ser negativa.");
}

function toHHMM(totalMinutes: number): string {
  const minutes = totalMinutes % MINUTES_PER_DAY;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** "19:00:00" (time do Postgres) → "19:00". */
export function formatTimeHHMM(time: string): string {
  return toHHMM(minutesOfDay(time));
}

/**
 * Fim da aula no relógio da academia: "19:00" + 90 → "20:30". Passa da meia-noite como um
 * relógio: "23:30" + 60 → "00:30".
 */
export function endTimeHHMM(start: string, durationMinutes: number): string {
  assertMinutes(durationMinutes);
  return toHHMM(minutesOfDay(start) + durationMinutes);
}

// ---------------------------------------------------------------- instantes (timestamptz)

/** Data, hora e fuso explícito: "2026-12-18T22:00:00+00:00" (Supabase), "...Z", "2026-12-18 22:00:00+00". */
const INSTANT =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}(?::?\d{2})?)$/i;

/**
 * Instante (Date) de um timestamptz. Texto sem fuso é recusado de propósito: o JavaScript o
 * leria no fuso do servidor (UTC na Vercel, -03 no computador de quem desenvolve) e a mesma
 * aula apareceria em horários diferentes. Data sem hora também é recusada: para session_date,
 * use formatDateBR e weekdayOf.
 */
function toInstant(value: string | Date): Date {
  let date: Date;
  if (value instanceof Date) {
    date = new Date(value.getTime());
  } else {
    const found = INSTANT.exec(value.trim());
    if (!found) {
      throw new RangeError(
        `Instante sem data, hora e fuso: ${JSON.stringify(value)}. Use, por exemplo, 2026-12-18T22:00:00Z.`,
      );
    }
    const [, day, time, zone = "Z"] = found;
    const offset =
      zone.toUpperCase() === "Z"
        ? "Z"
        : zone.length === 3
          ? `${zone}:00`
          : `${zone.slice(0, 3)}:${zone.slice(-2)}`;
    date = new Date(`${day}T${time}${offset}`);
  }
  if (Number.isNaN(date.getTime())) throw new RangeError(`Instante inválido: ${String(value)}.`);
  return date;
}

/** Montar um formatador custa dezenas de vezes mais que usar: um por fuso e opções, e as telas têm muitas horas. */
const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Formata um instante no fuso da academia, em pt-BR. Ex.: formatInTimeZone(aula.starts_at,
 * fuso, { weekday: "long", day: "2-digit", month: "2-digit" }) → "sexta-feira, 18/12".
 */
export function formatInTimeZone(
  value: string | Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const key = JSON.stringify([timeZone, options]);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("pt-BR", { ...options, timeZone });
    formatters.set(key, formatter);
  }
  return formatter.format(toInstant(value));
}

/** Hora de um instante no fuso da academia, em 24 h: "19:00" (meia-noite é "00:00"). */
export function formatTimeInZone(value: string | Date, timeZone: string): string {
  return formatInTimeZone(value, timeZone, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

/** Fim da aula: início + duração. */
export function sessionEndsAt(startsAt: string | Date, durationMinutes: number): Date {
  assertMinutes(durationMinutes);
  return new Date(toInstant(startsAt).getTime() + durationMinutes * 60_000);
}

/**
 * Até quando o professor mexe na chamada: fim da aula + 48 h (private.session_window_open,
 * D-S3-4). Até esse instante, inclusive, vale; depois, só o dono ou o admin.
 */
export function sessionWindowEndsAt(startsAt: string | Date, durationMinutes: number): Date {
  const end = sessionEndsAt(startsAt, durationMinutes).getTime();
  return new Date(end + CORRECTION_WINDOW_HOURS * 3_600_000);
}

/**
 * Quanto falta, em milissegundos, de `now` até um instante: positivo antes dele, zero ou
 * negativo quando ele já chegou. Ex.: msUntil(aula.starts_at) > 0 → a aula ainda não começou.
 */
export function msUntil(instant: string | Date, now: Date = new Date()): number {
  return toInstant(instant).getTime() - now.getTime();
}

// ---------------------------------------------------------------- frequência e faixa etária

/**
 * Contagens devolvidas por student_attendance_summary: só aulas com a chamada fechada (na aberta,
 * a falta de quem ficou sem marcação ainda não existe). O percentual (D-S3-3: presenças ÷
 * (presenças + faltas), arredondado para o inteiro mais próximo) vem pronto do banco, em `rate`,
 * calculado por private.attendance_rate: uma regra só para todos os papéis, inclusive o
 * financeiro, que recebe só ele (D-S3-10).
 */
export type AttendanceCounts = { present: number; absent: number; excused: number };

/**
 * A idade do aluno em `today` está fora da faixa da turma? Só gera aviso, nunca bloqueia a
 * matrícula (D-S3-6). Quem faz aniversário no dia já conta a idade nova.
 */
export function isOutsideAgeRange(
  birthDate: string,
  today: string,
  minAge: number | null,
  maxAge: number | null,
): boolean {
  if (minAge === null && maxAge === null) return false;
  const age = ageOn(birthDate, today);
  return (minAge !== null && age < minAge) || (maxAge !== null && age > maxAge);
}

/** Faixa etária da turma para exibição: "6 a 11 anos", "A partir de 16 anos", "Até 5 anos". */
export function formatAgeRange(minAge: number | null, maxAge: number | null): string | null {
  const years = (n: number) => (n === 1 ? "1 ano" : `${n} anos`);
  if (minAge !== null && maxAge !== null) {
    return minAge === maxAge ? years(minAge) : `${minAge} a ${years(maxAge)}`;
  }
  if (minAge !== null) return `A partir de ${years(minAge)}`;
  if (maxAge !== null) return `Até ${years(maxAge)}`;
  return null;
}

/**
 * Matrícula na turma com data retroativa (Sprint 10c, D-10c-1): dono e admin escolhem o início
 * até este número de dias antes de hoje, no fuso da academia. O banco confere o mesmo prazo.
 */
export const ENROLLMENT_BACKDATE_DAYS = 30;

/**
 * Intervalo do campo "A partir de": de hoje menos ENROLLMENT_BACKDATE_DAYS até hoje, nunca antes
 * da matrícula do aluno na academia (quando a tela sabe qual é o aluno).
 */
export function enrollmentStartRange(
  today: string,
  studentEnrolledOn?: string | null,
): { min: string; max: string } {
  const earliest = addDaysIso(today, -ENROLLMENT_BACKDATE_DAYS);
  const min =
    studentEnrolledOn && studentEnrolledOn > earliest
      ? studentEnrolledOn > today
        ? today
        : studentEnrolledOn
      : earliest;
  return { min, max: today };
}
