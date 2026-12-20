import {
  addDaysIso,
  formatInTimeZone,
  WEEKDAY_SHORT_LABELS,
  weekdayOf,
} from "@/lib/classes/domain";
import { formatDateLong } from "@/lib/classes/format";
import { attendancePath } from "@/lib/classes/paths";
import { attendanceDateBounds, resolveAttendanceDate } from "@/lib/classes/slots";

// Dia mostrado pela tela "Chamada" (?date=) e os atalhos "Ontem" e "Hoje". Sem dependência de
// servidor; testado em tests/unit/attendance-day-view.test.ts.

export type AttendanceDayView = {
  /** Dia mostrado (AAAA-MM-DD, data local da academia). */
  date: string;
  today: string;
  yesterday: string;
  /** Veio um ?date= que não vale (data impossível, futura ou de mais de 30 dias): mostra hoje. */
  rejected: boolean;
  /** min e max do campo de data (de hoje − 30 até hoje). */
  bounds: { min: string; max: string };
  /** Atalho que corresponde ao dia mostrado (aria-current). */
  current: "today" | "yesterday" | null;
};

/**
 * Lê o ?date= da tela "Chamada": a data pedida quando é válida no calendário e está entre
 * hoje − 30 e hoje; senão, hoje (resolveAttendanceDate), avisando que o pedido foi recusado.
 */
export function attendanceDayView(param: unknown, today: string): AttendanceDayView {
  const date = resolveAttendanceDate(param, today);
  const raw = Array.isArray(param) ? param[0] : param;
  const yesterday = addDaysIso(today, -1);
  return {
    date,
    today,
    yesterday,
    rejected: typeof raw === "string" && raw.trim() !== "" && raw !== date,
    bounds: attendanceDateBounds(today),
    current: date === today ? "today" : date === yesterday ? "yesterday" : null,
  };
}

/** Endereço de um dia na tela "Chamada": hoje fica sem ?date= (o endereço do menu). */
export function attendanceDayHref(slug: string, date: string, today: string): string {
  return attendancePath(slug, date === today ? undefined : date);
}

/** Um dia da faixa da semana na tela Frequência. */
export type WeekStripDay = {
  date: string;
  /** "Hoje", "Ontem" ou o dia da semana curto ("Qua"). */
  label: string;
  /** Dia do mês ("16"). */
  day: string;
  /** Nome para leitor de tela quando o rótulo não é "Hoje" nem "Ontem": "quarta-feira, 16 de dezembro". */
  longLabel: string | null;
  current: boolean;
};

/**
 * Os últimos 7 dias até hoje (do mais antigo ao de hoje), para a faixa da semana. Nunca dias
 * futuros: a chamada só vale de hoje para trás (attendanceDateBounds). `current` marca o dia
 * mostrado; um dia mais antigo que a faixa fica só no campo "Outro dia".
 */
export function weekStripDays(view: Pick<AttendanceDayView, "date" | "today">): WeekStripDay[] {
  const yesterday = addDaysIso(view.today, -1);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDaysIso(view.today, index - 6);
    const named = date === view.today ? "Hoje" : date === yesterday ? "Ontem" : null;
    return {
      date,
      label: named ?? WEEKDAY_SHORT_LABELS[weekdayOf(date)],
      day: String(Number(date.slice(8, 10))),
      longLabel: named ? null : formatDateLong(date),
      current: date === view.date,
    };
  });
}

/** "2026-12-18" → "Sexta-feira, 18 de dezembro" (data local da academia, sem fuso a aplicar). */
export function formatWeekdayDate(isoDate: string): string {
  const text = formatDateLong(isoDate);
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/**
 * Até quando o professor mexe na chamada, no fuso da academia:
 * "domingo, 20 de dezembro às 08:00".
 */
export function formatWindowDeadline(iso: string, timeZone: string): string {
  return formatInTimeZone(iso, timeZone, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
