import {
  addDaysIso,
  endTimeHHMM,
  formatTimeHHMM,
  formatTimeInZone,
  isCalendarDate,
  minutesOfDay,
  sessionEndsAt,
  type SessionStatus,
  weekdayOf,
} from "@/lib/classes/domain";
import { type AcademyRole, can, canEditSession } from "@/lib/permissions/roles";

// Aulas de um dia (tela "Chamada" e card do início): junta a grade semanal com as aulas já
// abertas. Sem dependência de servidor, testado em tests/unit/classes-slots.test.ts. Só decide o
// que a tela mostra e oferece: o banco confere tudo de novo (open_session e record_attendance).

/** Quantos dias para trás a tela "Chamada" navega e a "Aula extra" aceita: de hoje − 30 até hoje. */
export const ATTENDANCE_LOOKBACK_DAYS = 30;

/** Limites de data da tela "Chamada" e do formulário "Aula extra" (min e max do input date). */
export function attendanceDateBounds(today: string): { min: string; max: string } {
  return { min: addDaysIso(today, -ATTENDANCE_LOOKBACK_DAYS), max: addDaysIso(today, 0) };
}

/** Data AAAA-MM-DD válida no calendário e dentro de attendanceDateBounds(today). */
export function isAttendanceDateAllowed(value: string, today: string): boolean {
  if (!isCalendarDate(value)) return false;
  const { min, max } = attendanceDateBounds(today);
  return value >= min && value <= max;
}

/**
 * Dia mostrado pela tela "Chamada" a partir do `?date=` (string, lista ou ausente): a data pedida
 * quando é válida e está na janela de attendanceDateBounds; senão, hoje.
 */
export function resolveAttendanceDate(value: unknown, today: string): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" && isAttendanceDateAllowed(raw, today) ? raw : today;
}

// ---------------------------------------------------------------- hora local → instante

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

function offsetFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = offsetFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    offsetFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Diferença, em ms, entre o relógio do fuso e o UTC naquele instante (−03:00 → −10 800 000). */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = offsetFormatter(timeZone).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asUtc = new Date(0);
  asUtc.setUTCFullYear(part("year"), part("month") - 1, part("day"));
  asUtc.setUTCHours(part("hour"), part("minute"), part("second"), 0);
  return asUtc.getTime() - (instant - (((instant % 1000) + 1000) % 1000));
}

/** Folga para achar o deslocamento antes e depois de uma mudança de fuso (são meses entre elas). */
const AROUND_MS = 36 * 3_600_000;

/**
 * Instante da hora LOCAL `time` ("HH:MM" ou "HH:MM:SS") na data `isoDate`, no fuso da academia:
 * o mesmo que `(data + hora) at time zone fuso` em open_session. Serve para a tela decidir se
 * ainda dá para abrir a chamada de um horário da grade (janela do professor). Na hora que não
 * existe (relógio adiantado) ou que acontece duas vezes (relógio atrasado), vale a regra do
 * Postgres: o instante mais tarde (deslocamento de antes do salto; de depois do recuo).
 */
export function zonedInstant(isoDate: string, time: string, timeZone: string): Date {
  if (!isCalendarDate(isoDate)) {
    throw new RangeError(`Data inválida: ${JSON.stringify(isoDate)}. Use AAAA-MM-DD.`);
  }
  const [hours, minutes] = formatTimeHHMM(time).split(":").map(Number) as [number, number];
  const [year, month, day] = isoDate.split("-").map(Number) as [number, number, number];
  const local = new Date(0);
  local.setUTCFullYear(year, month - 1, day);
  local.setUTCHours(hours, minutes, 0, 0);
  const localMs = local.getTime();

  const before = zoneOffsetMs(localMs - AROUND_MS, timeZone);
  const after = zoneOffsetMs(localMs + AROUND_MS, timeZone);
  if (before === after) return new Date(localMs - before);
  // Há uma mudança perto: vale o deslocamento que leva de volta à mesma hora local. Se os dois
  // levam (hora repetida) ou nenhum leva (hora pulada), o instante mais tarde, como no Postgres.
  const valid = [before, after].filter(
    (offset) => zoneOffsetMs(localMs - offset, timeZone) === offset,
  );
  const [only] = valid;
  const offset = valid.length === 1 && only !== undefined ? only : Math.min(before, after);
  return new Date(localMs - offset);
}

// ---------------------------------------------------------------- aulas do dia

/** Professor como a tela mostra (o nome continua aparecendo mesmo se ele ficou inativo). */
export type SlotInstructor = { id: string; fullName: string; active: boolean };

/** Aula já aberta (class_sessions) na data, com a turma. */
export type DaySessionInput = {
  id: string;
  classId: string;
  className: string;
  classArchived: boolean;
  scheduleId: string | null;
  sessionDate: string;
  /** timestamptz, como o Supabase devolve ("2026-12-18T10:00:00+00:00"). */
  startsAt: string;
  durationMinutes: number;
  status: SessionStatus;
  cancelReason: string | null;
  instructor: SlotInstructor | null;
  /** Quando alguém abriu a chamada (timestamptz). */
  createdAt: string;
};

/** Horário da grade (class_schedules), com a turma e o professor padrão dela. */
export type DayScheduleInput = {
  id: string;
  classId: string;
  className: string;
  classArchived: boolean;
  weekday: number;
  /** time do Postgres, hora local da academia ("19:00:00"). */
  startsAt: string;
  durationMinutes: number;
  active: boolean;
  defaultInstructor: SlotInstructor | null;
  /**
   * Data local (AAAA-MM-DD, no fuso da academia) em que o horário entrou na grade. Antes dela o
   * horário não existia, então não vira "Não aberta" (uma turma criada hoje não aparece pendente
   * nos 30 dias para trás). Ausente: sem limite.
   */
  createdOn?: string;
  /** Quando o horário entrou na grade pela primeira vez (timestamptz). */
  createdAt: string;
  /** A última mudança dele (timestamptz): entrou, voltou ou trocou de duração; no inativo, a hora em que saiu. */
  updatedAt: string;
};

/** Uma aula do dia: aberta (session) ou só prevista na grade (session null, "Não aberta"). */
export type MergedSlot = {
  /** Chave estável para o React: o id da aula, ou "schedule:<id>" enquanto não foi aberta. */
  key: string;
  classId: string;
  className: string;
  classArchived: boolean;
  /** Horário da grade de onde a aula vem; null na aula extra. */
  scheduleId: string | null;
  /** Aula extra (aberta fora da grade). */
  isExtra: boolean;
  /** A data do dia (AAAA-MM-DD). */
  date: string;
  /** "HH:MM" no fuso da academia. */
  startTime: string;
  /** "HH:MM" no fuso da academia (passa da meia-noite como um relógio). */
  endTime: string;
  durationMinutes: number;
  /** Início como instante ISO (para canEditSession). */
  startsAt: string;
  /** Professor da aula; antes de abrir, o padrão da turma se ainda estiver ativo (como open_session). */
  instructor: SlotInstructor | null;
  session: { id: string; status: SessionStatus; cancelReason: string | null } | null;
};

const byName = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });

/**
 * Junta a grade do dia com as aulas abertas (contrato da Sprint 03, seção 5.4):
 * - toda aula com session_date = `isoDate` vira um item, inclusive de horário que saiu da grade,
 *   de turma arquivada depois e aula extra (histórico, sem "Abrir chamada");
 * - cada horário ATIVO de turma NÃO arquivada com weekday = weekdayOf(isoDate) e sem aula para
 *   (schedule_id, data) vira um item "Não aberta". A ligação é por schedule_id e data, nunca pelo
 *   horário (o fuso da academia pode ter mudado). Se a turma já tem aula no MESMO instante (uma
 *   aula extra aberta no horário da grade), o item não aparece: open_session devolveria essa aula.
 *   Também não aparece em data anterior ao dia em que o horário entrou na grade (`createdOn`).
 * Ordem: hora local de início, depois nome da turma.
 */
export function mergeDaySlots(input: {
  isoDate: string;
  timeZone: string;
  sessions: readonly DaySessionInput[];
  schedules: readonly DayScheduleInput[];
}): MergedSlot[] {
  const { isoDate, timeZone } = input;
  const weekday = weekdayOf(isoDate);
  const sessions = input.sessions.filter((s) => s.sessionDate === isoDate);

  const slots: MergedSlot[] = sessions.map((s) => {
    const startTime = formatTimeInZone(s.startsAt, timeZone);
    return {
      key: s.id,
      classId: s.classId,
      className: s.className,
      classArchived: s.classArchived,
      scheduleId: s.scheduleId,
      isExtra: s.scheduleId === null,
      date: isoDate,
      startTime,
      endTime: endTimeHHMM(startTime, s.durationMinutes),
      durationMinutes: s.durationMinutes,
      startsAt: s.startsAt,
      instructor: s.instructor,
      session: { id: s.id, status: s.status, cancelReason: s.cancelReason },
    };
  });

  const openedSchedules = new Set(sessions.flatMap((s) => (s.scheduleId ? [s.scheduleId] : [])));
  const sessionInstants = new Set(
    sessions.map((s) => `${s.classId} ${new Date(s.startsAt).getTime()}`),
  );

  for (const schedule of input.schedules) {
    if (!schedule.active || schedule.classArchived || schedule.weekday !== weekday) continue;
    if (schedule.createdOn !== undefined && schedule.createdOn > isoDate) continue;
    if (openedSchedules.has(schedule.id)) continue;
    const startsAt = zonedInstant(isoDate, schedule.startsAt, timeZone);
    if (sessionInstants.has(`${schedule.classId} ${startsAt.getTime()}`)) continue;
    const startTime = formatTimeHHMM(schedule.startsAt);
    slots.push({
      key: `schedule:${schedule.id}`,
      classId: schedule.classId,
      className: schedule.className,
      classArchived: false,
      scheduleId: schedule.id,
      isExtra: false,
      date: isoDate,
      startTime,
      endTime: endTimeHHMM(startTime, schedule.durationMinutes),
      durationMinutes: schedule.durationMinutes,
      startsAt: startsAt.toISOString(),
      instructor: schedule.defaultInstructor?.active ? schedule.defaultInstructor : null,
      session: null,
    });
  }

  return slots.sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      byName(a.className, b.className) ||
      a.key.localeCompare(b.key),
  );
}

/** Quantos dias para trás a lista "Aulas sem chamada" olha, sem contar hoje. */
export const MISSED_ROLLS_DAYS = 7;

/** Quanto tempo separa o início de duas aulas, em ms. */
const apart = (a: { startsAt: string }, b: { startsAt: string }) =>
  Math.abs(Date.parse(a.startsAt) - Date.parse(b.startsAt));

/**
 * O horário estava na grade neste instante? Fora dela, save_class não mexe mais na linha: o `updatedAt` de um horário
 * inativo é a hora em que ele saiu.
 */
const inGridAt = (row: DayScheduleInput, instant: Date) =>
  new Date(row.createdAt) < instant && (row.active || new Date(row.updatedAt) > instant);

/** Quando o horário entrou na grade, até onde dá para saber: ao sair, perde-se a hora em que ele tinha voltado. */
const enteredAt = (row: DayScheduleInput) => Date.parse(row.active ? row.updatedAt : row.createdAt);

/**
 * O horário que entrou no lugar deste, que saiu: a mesma aula, que mudou de hora. save_class carimba com o mesmo
 * instante quem sai e quem entra na mesma gravação; de dois que entraram, vale o mais próximo. O que só voltou à grade
 * já existia antes deste; senão, eram duas aulas, e a que ficou mudou de duração.
 */
function successorOf(
  old: DayScheduleInput,
  rows: readonly DayScheduleInput[],
): DayScheduleInput | undefined {
  if (old.active) return undefined;
  const left = Date.parse(old.updatedAt);
  const gap = (row: DayScheduleInput) =>
    Math.abs(minutesOfDay(row.startsAt) - minutesOfDay(old.startsAt));
  return rows
    .filter(
      (row) =>
        row.classId === old.classId &&
        row.weekday === old.weekday &&
        (Date.parse(row.createdAt) === left ||
          (row.active &&
            Date.parse(row.updatedAt) === left &&
            Date.parse(row.createdAt) < Date.parse(old.createdAt))),
    )
    .sort((a, b) => gap(a) - gap(b))[0];
}

/**
 * Aulas da grade em que ninguém abriu a chamada, de `from` a `to` (inclusive), da mais recente para a mais
 * antiga: as "Não aberta" de mergeDaySlots, com uma leitura só da grade e das aulas, mas com a grade como ela estava no
 * fim de cada aula, e não como está hoje. Por isso `schedules` traz também os horários que saíram: a aula esquecida
 * continua aqui quando a turma muda de hora.
 *
 * A turma que mudou de hora teve uma aula só naquele dia:
 * - quem entrou no lugar de um horário daquele dia (successorOf) não é outra aula, e quem só voltou não estava na grade
 *   enquanto o outro estava no lugar dele;
 * - a chamada aberta num horário vale por outro, o mais próximo, quando o dela saiu da grade e este só entrou depois de
 *   ela ser aberta, ou quando este saiu e o dela entrou no lugar.
 * Limite: a grade não guarda quando esteve fora o horário tirado e devolvido sem outro no lugar, nem a turma
 * arquivada e devolvida. Nesses dias, sem nenhuma chamada, eles aparecem.
 */
export function missedRollSlots(input: {
  from: string;
  to: string;
  timeZone: string;
  sessions: readonly DaySessionInput[];
  schedules: readonly DayScheduleInput[];
}): MergedSlot[] {
  const { from, to, ...day } = input;
  const rows = new Map(day.schedules.map((row) => [row.id, row]));
  const successors = new Map(
    day.schedules.map((row) => [row.id, successorOf(row, day.schedules)] as const),
  );
  // A "Não aberta" sempre vem de um horário da grade.
  const rowOf = (slot: MergedSlot) => rows.get(slot.scheduleId!)!;
  const slots: MergedSlot[] = [];
  for (let isoDate = from; isoDate <= to; isoDate = addDaysIso(isoDate, 1)) {
    const weekday = weekdayOf(isoDate);
    const today = day.schedules.filter((row) => row.weekday === weekday);
    const endOf = (row: DayScheduleInput) =>
      sessionEndsAt(zonedInstant(isoDate, row.startsAt, day.timeZone), row.durationMinutes);
    const moved = new Set<string>();
    for (const old of today) {
      const next = successors.get(old.id);
      if (next && (inGridAt(old, endOf(old)) || inGridAt(old, endOf(next)))) moved.add(next.id);
    }
    const schedules = today
      .filter((row) => inGridAt(row, endOf(row)) && !moved.has(row.id))
      .map((row) => ({ ...row, active: true }));
    let missed = mergeDaySlots({ ...day, isoDate, schedules }).filter(
      (slot) => slot.session === null,
    );
    for (const roll of day.sessions) {
      if (roll.sessionDate !== isoDate || !roll.scheduleId) continue;
      const left = !rows.get(roll.scheduleId)?.active;
      const [same] = missed
        .filter((slot) => {
          const row = rowOf(slot);
          return (
            slot.classId === roll.classId &&
            ((left && enteredAt(row) > Date.parse(roll.createdAt)) ||
              successors.get(row.id)?.id === roll.scheduleId)
          );
        })
        .sort((a, b) => apart(a, roll) - apart(b, roll));
      missed = missed.filter((slot) => slot !== same);
    }
    slots.push(...missed);
  }
  return slots.sort(
    (a, b) =>
      Date.parse(b.startsAt) - Date.parse(a.startsAt) ||
      byName(a.className, b.className) ||
      a.key.localeCompare(b.key),
  );
}

/** Por que um dia ficou sem nenhuma aula (texto da tela vazia da "Chamada"). */
export type EmptyDayReason =
  /** Nenhum horário ativo de turma não arquivada cai neste dia da semana. */
  | "no_schedule"
  /** Há horário neste dia da semana, mas ele só entrou na grade depois desta data. */
  | "schedules_start_later";

/**
 * Motivo do dia vazio, com os mesmos horários que mergeDaySlots recebeu. Só faz sentido quando
 * mergeDaySlots não devolveu nada: aí um horário que cai neste dia da semana foi cadastrado depois
 * (createdOn > data), e a tela não pode dizer que "nenhuma turma tem aula neste dia".
 */
export function emptyDayReason(
  schedules: readonly DayScheduleInput[],
  isoDate: string,
): EmptyDayReason {
  const weekday = weekdayOf(isoDate);
  const startsLater = schedules.some(
    (s) =>
      s.active &&
      !s.classArchived &&
      s.weekday === weekday &&
      s.createdOn !== undefined &&
      s.createdOn > isoDate,
  );
  return startsLater ? "schedules_start_later" : "no_schedule";
}

/**
 * O que a tela oferece numa aula do dia:
 * - "open": "Abrir chamada" (formulário → openSessionAction com classId, scheduleId e a data);
 * - "continue": link "Continuar chamada" (aula aberta e editável por este papel);
 * - "review": link "Ver ou corrigir" (aula fechada que este papel ainda pode corrigir);
 * - "view": link "Ver chamada" (aula cancelada, ou fora do prazo do professor: a página da
 *   chamada fica só leitura);
 * - "expired": nenhum botão, só "Prazo do professor encerrado" (professor, aula não aberta e fora
 *   das 48 h: open_session recusaria com correction_window_expired);
 * - "none": nenhuma ação (financeiro, ou data futura).
 */
export type SlotAction = "open" | "continue" | "review" | "view" | "expired" | "none";

export function slotAction(
  slot: Pick<MergedSlot, "date" | "startsAt" | "durationMinutes" | "session">,
  ctx: { role: AcademyRole; today: string; now?: Date },
): SlotAction {
  const now = ctx.now ?? new Date();
  const { session } = slot;
  if (session) {
    // A página da chamada exige ver o detalhe das presenças (o financeiro recebe 404).
    if (!can.seeAttendanceDetails(ctx.role)) return "none";
    const editable = canEditSession(
      ctx.role,
      { startsAt: slot.startsAt, durationMinutes: slot.durationMinutes, status: session.status },
      now,
    );
    if (!editable) return "view";
    return session.status === "open" ? "continue" : "review";
  }
  if (!can.takeAttendance(ctx.role) || slot.date > ctx.today) return "none";
  const editable = canEditSession(
    ctx.role,
    { startsAt: slot.startsAt, durationMinutes: slot.durationMinutes, status: "open" },
    now,
  );
  return editable ? "open" : "expired";
}

// ---------------------------------------------------------------- card do início

/** Prioridade no card "Chamadas de hoje": 0 aberta, 1 acontecendo ou por vir, 2 já passou. */
function homeRank(
  slot: Pick<MergedSlot, "startsAt" | "durationMinutes" | "session">,
  now: Date,
): number {
  if (slot.session?.status === "open") return 0;
  const endsAt = new Date(slot.startsAt).getTime() + slot.durationMinutes * 60_000;
  return endsAt >= now.getTime() ? 1 : 2;
}

/**
 * Aulas do card "Chamadas de hoje" do início (no máximo `limit`): primeiro as chamadas abertas,
 * depois as aulas acontecendo ou por vir, e só então as que já passaram. As escolhidas aparecem
 * na ordem do dia (a mesma de `slots`, por horário); as demais ficam no "Ver todas".
 */
export function pickHomeSlots<
  T extends Pick<MergedSlot, "startsAt" | "durationMinutes" | "session">,
>(slots: readonly T[], now: Date, limit: number): T[] {
  return slots
    .map((slot, index) => ({ slot, index, rank: homeRank(slot, now) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .sort((a, b) => a.index - b.index)
    .map(({ slot }) => slot);
}
