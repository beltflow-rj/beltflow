import { endTimeHHMM, WEEKDAY_LABELS } from "@/lib/classes/domain";
import type { ClassFormValues } from "@/lib/classes/form-data";
import type { ActionState } from "@/lib/forms";
import { CLASS_LIMITS } from "@/lib/validations/classes";

// Lógica pura do formulário de turma (grade semanal e erros vindos do servidor), sem React.
// Testada em tests/unit/classes-ui-class-form.test.ts. A regra continua sendo o classSchema
// (src/lib/validations/classes.ts), que o React Hook Form e a Server Action usam: aqui fica só o
// que a tela precisa enquanto a pessoa digita e depois de uma resposta do servidor.

/** Uma linha da grade no formulário: tudo texto, como os campos devolvem. */
export type ScheduleRow = ClassFormValues["schedules"][number];

/** Dias no select da grade: segunda primeiro e domingo por último, como a semana de treino é lida. */
export const WEEKDAY_OPTIONS: readonly { value: string; label: string }[] = [
  1, 2, 3, 4, 5, 6, 0,
].map((weekday) => ({ value: String(weekday), label: WEEKDAY_LABELS[weekday] ?? String(weekday) }));

/** Duração sugerida no primeiro horário da grade, em minutos. */
export const DEFAULT_DURATION_MINUTES = "60";

/** Mesmo formato de horário do schema: HH:MM de 00:00 a 23:59, com segundos zerados opcionais. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;

/** Fim da mensagem de horário repetido, igual à do classSchema (o teste confere). */
export const DUPLICATE_SCHEDULE_SUFFIX = "aparece duas vezes na grade. Remova a repetição.";

/** Dia e início de uma linha completa ("HH:MM"); null enquanto a linha está incompleta. */
function rowSlot(row: ScheduleRow): { weekday: number; time: string } | null {
  const weekday = row.weekday.trim();
  const time = row.startsAt.trim();
  if (!/^[0-6]$/.test(weekday) || !TIME_PATTERN.test(time)) return null;
  return { weekday: Number(weekday), time: time.slice(0, 5) };
}

const slotKey = (slot: { weekday: number; time: string }) => `${slot.weekday} ${slot.time}`;

/** "Segunda-feira às 19:00 aparece duas vezes na grade. Remova a repetição." */
export function duplicateScheduleMessage(weekday: number, time: string): string {
  return `${WEEKDAY_LABELS[weekday] ?? String(weekday)} às ${time} ${DUPLICATE_SCHEDULE_SUFFIX}`;
}

/** A mensagem é a de horário repetido? (o formulário mostra a versão ao vivo dela, nunca a antiga). */
export function isDuplicateScheduleMessage(message: string): boolean {
  return message.endsWith(DUPLICATE_SCHEDULE_SUFFIX);
}

/**
 * Horários repetidos (mesmo dia e mesmo início) enquanto a pessoa digita: índice da linha →
 * mensagem. Como no schema, a primeira ocorrência vale e as seguintes são marcadas, com o mesmo
 * texto. Linhas incompletas não entram na conta.
 */
export function duplicateScheduleRows(rows: readonly ScheduleRow[]): Map<number, string> {
  const seen = new Set<string>();
  const duplicates = new Map<number, string>();
  rows.forEach((row, index) => {
    const slot = rowSlot(row);
    if (!slot) return;
    const key = slotKey(slot);
    if (!seen.has(key)) {
      seen.add(key);
      return;
    }
    duplicates.set(index, duplicateScheduleMessage(slot.weekday, slot.time));
  });
  return duplicates;
}

/**
 * Linha nova de "Adicionar horário". A primeira começa na segunda, sem hora (a pessoa escolhe) e
 * com 60 minutos. As seguintes repetem a hora e a duração da última linha no dia seguinte que
 * ainda não tem esse horário: montar "Seg, Qua e Sex, 19:00" pede só trocar o dia.
 */
export function nextScheduleRow(rows: readonly ScheduleRow[]): ScheduleRow {
  const last = rows.at(-1);
  if (!last) return { weekday: "1", startsAt: "", durationMinutes: DEFAULT_DURATION_MINUTES };

  const lastDay = /^[0-6]$/.test(last.weekday.trim()) ? Number(last.weekday.trim()) : 0;
  const durationMinutes = last.durationMinutes.trim() || DEFAULT_DURATION_MINUTES;
  const time = last.startsAt.trim();
  if (!TIME_PATTERN.test(time)) {
    return { weekday: String((lastDay + 1) % 7), startsAt: "", durationMinutes };
  }

  const used = new Set(
    rows.flatMap((row) => {
      const slot = rowSlot(row);
      return slot ? [slotKey(slot)] : [];
    }),
  );
  for (let step = 1; step <= 7; step += 1) {
    const weekday = (lastDay + step) % 7;
    if (!used.has(slotKey({ weekday, time: time.slice(0, 5) }))) {
      return { weekday: String(weekday), startsAt: time.slice(0, 5), durationMinutes };
    }
  }
  // O horário já existe nos 7 dias: a linha nova vem sem hora.
  return { weekday: String((lastDay + 1) % 7), startsAt: "", durationMinutes };
}

/**
 * A grade no campo `schedules` do FormData (JSON), só com as três chaves do schema e os textos
 * como foram digitados: o servidor valida e converte. Grade vazia vira "[]", nunca campo vazio.
 */
export function serializeScheduleRows(rows: readonly ScheduleRow[]): string {
  return JSON.stringify(
    rows.map((row) => ({
      weekday: row.weekday,
      startsAt: row.startsAt,
      durationMinutes: row.durationMinutes,
    })),
  );
}

/**
 * Prévia do resumo da grade (formatScheduleSummary) com as linhas já completas e válidas; as
 * outras ficam de fora até serem corrigidas.
 */
export function previewSchedules(
  rows: readonly ScheduleRow[],
): { weekday: number; startTime: string; endTime: string }[] {
  return rows.flatMap((row) => {
    const slot = rowSlot(row);
    const duration = row.durationMinutes.trim();
    if (!slot || !/^\d+$/.test(duration)) return [];
    const minutes = Number(duration);
    if (minutes < CLASS_LIMITS.durationMin || minutes > CLASS_LIMITS.durationMax) return [];
    return [
      { weekday: slot.weekday, startTime: slot.time, endTime: endTimeHHMM(slot.time, minutes) },
    ];
  });
}

/**
 * Erros do servidor que ainda valem para o que está na tela. Um erro vale para o valor que foi
 * enviado: se a pessoa mudou o campo, ele some (o novo valor ainda não passou pelo servidor). Os
 * erros da grade ("schedules" e "schedules.<linha>.<campo>") valem só enquanto a grade inteira
 * é a mesma do envio: depois de tirar uma linha, a linha 2 do envio já não é a linha 2 da tela.
 * `current` traz os campos de CLASS_FORM_FIELDS, com a grade já em JSON (serializeScheduleRows).
 */
export function currentServerErrors(
  state: ActionState,
  current: Readonly<Record<string, string>>,
): Record<string, string[]> {
  if (state.status !== "error" || !state.fieldErrors || !state.values) return {};
  const sent = state.values;
  const errors: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(state.fieldErrors)) {
    if (!messages?.length) continue;
    const field = key.split(".")[0] ?? key;
    if (!(field in sent) || current[field] !== sent[field]) continue;
    errors[key] = messages;
  }
  return errors;
}
