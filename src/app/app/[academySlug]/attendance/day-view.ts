import { addDaysIso, formatInTimeZone } from "@/lib/classes/domain";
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
