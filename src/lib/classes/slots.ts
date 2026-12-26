import {
  addDaysIso,
  endTimeHHMM,
  formatTimeHHMM,
  formatTimeInZone,
  isCalendarDate,
  minutesOfDay,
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
/** A ordem das aulas na tela do dia. */
const byHour = (a: MergedSlot, b: MergedSlot) =>
  a.startTime.localeCompare(b.startTime) ||
  byName(a.className, b.className) ||
  a.key.localeCompare(b.key);

/** Um dia, com as aulas abertas e os horários lidos do banco. */
type DayInput = {
  isoDate: string;
  timeZone: string;
  sessions: readonly DaySessionInput[];
  schedules: readonly DayScheduleInput[];
};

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
export function mergeDaySlots(input: DayInput): MergedSlot[] {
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

  return slots.sort(byHour);
}

/** Quantos dias para trás a lista "Aulas sem chamada" olha, sem contar hoje. */
export const MISSED_ROLLS_DAYS = 7;

/** Uma aula sem chamada (missedRollSlots). */
export type MissedSlot = MergedSlot & {
  /**
   * "HH:MM" de uma chamada que a turma já tem neste dia e que pode ser desta mesma aula: a grade mudou, e os carimbos
   * não dizem, ou é uma aula extra em outra hora. A tela avisa, para ninguém dar falta a quem treinou. null quando não há
   * essa dúvida.
   */
  maybeDoneAt: string | null;
};

/** Uma aula na tela do dia (dayScreenSlots). */
export type ScreenSlot = MissedSlot & {
  /**
   * A turma mudou de hora: esta é a mesma aula de outra hora do dia, que já tem chamada ou foi cancelada. Aqui não falta
   * nada, e a tela não oferece "Abrir chamada". `ahead`: esta hora ainda ia começar quando a turma mudou, e pode ter havido
   * treino nas duas.
   */
  sameAs: { startTime: string; cancelled: boolean; ahead: boolean } | null;
  /** "HH:MM": a aula que falta mudou de hora no mesmo dia, e é nesta que "Aulas sem chamada" a mostra. */
  movedFrom: string | null;
  /** O horário já saiu da grade: open_session o recusa, e a aula abre como extra. */
  offGrid: boolean;
};

const ms = Date.parse;
const minutesApart = (a: DayScheduleInput, b: DayScheduleInput) =>
  Math.abs(minutesOfDay(a.startsAt) - minutesOfDay(b.startsAt));

// A grade guarda pouco do que já foi. save_class carimba com o mesmo instante quem sai (updated_at) e quem entra
// (created_at) na mesma gravação. Mas de cada horário só ficam a criação e a última mudança: entre as duas, ele pode ter
// saído e voltado; e, no que está na grade, a última tanto pode ser a volta quanto só outra duração.

/** O horário entrou na grade nesta gravação, ou pode ter entrado. */
const mayEnter = (row: DayScheduleInput, save: number) =>
  ms(row.createdAt) <= save &&
  (save < ms(row.updatedAt) || (row.active && save === ms(row.updatedAt)));

/** O horário saiu da grade nesta gravação, ou pode ter saído. */
const mayLeave = (row: DayScheduleInput, save: number) =>
  ms(row.createdAt) < save &&
  (save < ms(row.updatedAt) || (!row.active && save === ms(row.updatedAt)));

/**
 * A hora que entrou no lugar deste horário, que saiu nesta gravação: a mesma aula, que mudou de hora. Só quando é certo:
 * nenhum outro que possa ter entrado ou saído junto está mais perto.
 */
function nextHour(
  old: DayScheduleInput,
  save: number,
  rows: readonly DayScheduleInput[],
): DayScheduleInput | undefined {
  return rows.find((row) => {
    const gap = minutesApart(old, row);
    return (
      ms(row.createdAt) === save &&
      rows.every(
        (other) =>
          other === old ||
          other === row ||
          ((!mayEnter(other, save) || minutesApart(old, other) > gap) &&
            (!mayLeave(other, save) || minutesApart(other, row) > gap)),
      )
    );
  });
}

/** O que um dia diz de cada horário: quando a aula dele começa e acaba, e a chamada que ela tem. */
type RollDay = {
  /** A meia-noite em que o dia começa e a em que ele acaba. */
  startsAt: number;
  endsAt: number;
  /** As chamadas do dia, de todas as turmas. */
  rolls: readonly DaySessionInput[];
  startOf: (row: DayScheduleInput) => number;
  endOf: (row: DayScheduleInput) => number;
  rollOf: (row: DayScheduleInput) => DaySessionInput | undefined;
  /** "HH:MM" da chamada, no fuso da academia. */
  hourOf: (roll: DaySessionInput) => string;
};

/** Uma aula de uma turma num dia, a mesma em todas as horas por que passou na grade, e o que falta nela. */
type Lesson = Pick<ScreenSlot, "maybeDoneAt" | "sameAs"> & {
  hours: readonly DayScheduleInput[];
  /** A hora em que ela aconteceu e ninguém abriu a chamada; null quando não falta. */
  missed: DayScheduleInput | null;
  /** O maybeDoneAt de antes de a aula acabar. */
  maybeDoneSoFar: string | null;
};

/** Até quanto antes ou depois da aula da grade a extra ainda pode ser a mesma. */
const NEAR_MS = 30 * 60_000;

/** As aulas de uma turma num dia. `rows`: os horários dela nesse dia da semana. */
function classLessons(rows: readonly DayScheduleInput[], day: RollDay): Lesson[] {
  const { startOf, endOf, rollOf, hourOf } = day;
  /** Alguém já respondeu que nesta hora não houve aula. */
  const isDenied = (row: DayScheduleInput) => rollOf(row)?.status === "cancelled";
  /**
   * A chamada desta hora é a da aula. A extra aberta numa hora que saiu da grade antes de começar não prova isso: a turma
   * pode ter mudado de hora justo para dar lugar ao aulão.
   */
  const isDone = (row: DayScheduleInput) => {
    const roll = rollOf(row);
    if (!roll || isDenied(row)) return false;
    return roll.scheduleId !== null || row.active || ms(row.updatedAt) >= startOf(row);
  };
  /** A aula terminou com este horário na grade, até onde os carimbos dizem. */
  const wasHeld = (row: DayScheduleInput) =>
    ms(row.createdAt) < endOf(row) && (row.active || ms(row.updatedAt) > endOf(row));
  /** Entrou na grade no próprio dia, com a aula já acabada, e continuava nela no fim do dia. */
  const cameLate = (row: DayScheduleInput) =>
    ms(row.createdAt) >= endOf(row) &&
    ms(row.createdAt) < day.endsAt &&
    (row.active || ms(row.updatedAt) >= day.endsAt);
  const next = new Map<DayScheduleInput, DayScheduleInput>();
  for (const row of rows) {
    const hour = row.active ? undefined : nextHour(row, ms(row.updatedAt), rows);
    if (hour) next.set(row, hour);
  }
  const follows = new Set(next.values());

  /** Mudaram a aula para `row` e desfizeram: a de `before` já tinha acabado quando `row` entrou, e é ela que conta. */
  const undone = (row: DayScheduleInput, before: DayScheduleInput) =>
    wasHeld(before) &&
    !isDenied(before) &&
    endOf(before) <= ms(row.createdAt) &&
    nextHour(before, ms(row.createdAt), rows) === row;

  /**
   * Este horário saiu antes do fim da aula dele (`end`). Ela seguiu na grade até lá, mas em hora que já tinha passado
   * quando entrou, ou já tinha começado e disseram que nela não houve aula?
   */
  const movedTooLate = (row: DayScheduleInput, end: number): boolean => {
    const save = ms(row.updatedAt);
    const sure = next.get(row);
    const inPlace = sure
      ? [sure]
      : rows.filter(
          (other) =>
            other !== row &&
            mayEnter(other, save) &&
            // O que nasceu aqui com outro dono, ou já com chamada, não deixa esta aula por fazer.
            !(ms(other.createdAt) === save && (follows.has(other) || isDone(other))) &&
            !undone(row, other),
        );
    return inPlace.some(
      (other) =>
        (endOf(other) <= save || (startOf(other) < save && isDenied(other))) &&
        (other.active || ms(other.updatedAt) > end || movedTooLate(other, end)),
    );
  };

  // Se um dos dois não mudou desde o começo do dia, são duas aulas com certeza; e também se nenhum mudou desde que entrou.
  const mayBeSame = (row: DayScheduleInput, other: DayScheduleInput) =>
    [row, other].every((each) => ms(each.updatedAt) >= day.startsAt) &&
    [row, other].some((each) => each.updatedAt !== each.createdAt);
  /** As chamadas da turma que não são a de nenhum horário: a aula extra. */
  const extras = day.rolls.filter(
    (roll) =>
      roll.classId === rows[0]?.classId &&
      roll.status !== "cancelled" &&
      !rows.some((row) => isDone(row) && rollOf(row) === roll),
  );
  /** As duas se cruzam, ou quase: quem deu a aula uma hora antes da grade a registrou como extra, encostada nela. */
  const isNear = (roll: DaySessionInput, row: DayScheduleInput) =>
    ms(roll.startsAt) <= endOf(row) + NEAR_MS &&
    startOf(row) <= ms(roll.startsAt) + roll.durationMinutes * 60_000 + NEAR_MS;
  /** A hora da chamada mais próxima deste horário. */
  const nearestTo = (row: DayScheduleInput, rolls: readonly DaySessionInput[]) => {
    const apart = (roll: DaySessionInput) => Math.abs(ms(roll.startsAt) - startOf(row));
    const [nearest] = rolls.toSorted((a, b) => apart(a) - apart(b));
    return nearest ? hourOf(nearest) : null;
  };

  return rows.flatMap((first) => {
    if (follows.has(first)) return [];
    const hours = [first];
    for (let row = next.get(first); row; row = next.get(row)) hours.push(row);
    const proven = hours.find(isDone);
    const denied = hours.findLast(isDenied);
    // As que ainda podiam ser a aula: entraram antes de ela acabar, e ninguém disse que nelas não houve.
    const open = hours.filter((row) => ms(row.createdAt) < endOf(row) && !isDenied(row));
    const last = open.at(-1);
    const missed = proven
      ? undefined
      : (open.find(wasHeld) ??
        (last && movedTooLate(last, endOf(last)) ? last : undefined) ??
        // A hora nova de uma aula cancelada não é aula nova.
        (denied ? undefined : hours.find(cameLate)));
    if (missed && !rollOf(missed)) {
      const others = rows.filter((other) => mayBeSame(missed, other));
      const done = others.filter(isDone).map((other) => rollOf(other)!);
      // Antes de a aula acabar, a extra só conta se está perto de uma hora que foi dela hoje, ou pode ter sido: o aulão da
      // manhã não avisa na aula da noite.
      const nearby = extras.filter((roll) =>
        [...hours, ...others].some((row) => isNear(roll, row)),
      );
      return {
        hours,
        missed,
        maybeDoneAt: nearestTo(missed, [...done, ...extras]),
        maybeDoneSoFar: nearestTo(missed, [...done, ...nearby]),
        sameAs: null,
      };
    }
    // A extra aberta justo na hora que faltava é a chamada dela.
    const done = proven ?? missed;
    const answered = done ?? denied;
    const current = hours.at(-1)!;
    return {
      hours,
      missed: null,
      maybeDoneAt: null,
      maybeDoneSoFar: null,
      sameAs: answered
        ? {
            startTime: hourOf(rollOf(answered)!),
            cancelled: !done,
            ahead: ms(current.createdAt) < startOf(current),
          }
        : null,
    };
  });
}

/** As aulas da grade de um dia, de todas as turmas, e o que falta em cada uma: a lista e a tela do dia saem daqui. */
function dayLessons({ isoDate, timeZone, sessions, schedules }: DayInput): Lesson[] {
  const weekday = weekdayOf(isoDate);
  const midnight = (date: string) => zonedInstant(date, "00:00", timeZone).getTime();
  const startsAt = midnight(isoDate);
  // Quem saiu da grade antes do dia não esteve nele, e a resposta não muda com quantos dias foram lidos.
  const rows = schedules.filter(
    (row) => row.weekday === weekday && (row.active || ms(row.updatedAt) >= startsAt),
  );
  const rolls = sessions.filter((roll) => roll.sessionDate === isoDate);
  const starts = new Map(
    rows.map((row) => [row, zonedInstant(isoDate, row.startsAt, timeZone).getTime()]),
  );
  const startOf = (row: DayScheduleInput) => starts.get(row)!;
  const day: RollDay = {
    startsAt,
    endsAt: midnight(addDaysIso(isoDate, 1)),
    rolls,
    startOf,
    endOf: (row) => startOf(row) + row.durationMinutes * 60_000,
    // A do horário ou a extra da turma no mesmo instante, como em mergeDaySlots.
    rollOf: (row) =>
      rolls.find(
        (roll) =>
          roll.classId === row.classId &&
          (roll.scheduleId === row.id || ms(roll.startsAt) === startOf(row)),
      ),
    hourOf: (roll) => formatTimeInZone(roll.startsAt, timeZone),
  };
  return [...new Set(rows.map((row) => row.classId))].flatMap((classId) =>
    classLessons(
      rows.filter((row) => row.classId === classId),
      day,
    ),
  );
}

/** As que faltam, cada uma na hora em que foi, mesmo que o horário já tenha saído da grade. */
function missedLessons({ isoDate, timeZone }: DayInput, lessons: readonly Lesson[]): MissedSlot[] {
  return lessons.flatMap(({ missed, maybeDoneAt }) => {
    const schedules = missed ? [{ ...missed, active: true }] : [];
    return mergeDaySlots({ isoDate, timeZone, sessions: [], schedules }).map((slot) => ({
      ...slot,
      maybeDoneAt,
    }));
  });
}

/**
 * Aulas da grade em que ninguém abriu a chamada, de `from` a `to` (inclusive), da mais recente para a mais antiga, com a
 * grade como ela estava no fim de cada aula, e não como está hoje. Por isso `schedules` traz também os horários que
 * saíram: a aula esquecida continua aqui quando a turma muda de hora.
 *
 * - A aula que mudou de hora (nextHour) conta uma vez no dia: na primeira hora que terminou com ela na grade; se nenhuma
 *   terminou, porque a nova já tinha passado quando entrou, na antiga.
 * - A chamada feita em qualquer uma dessas horas é a da aula; "Não houve aula" só fala da hora dela. A aula extra na hora
 *   que saiu da grade antes de começar pode ser outro treino: só avisa.
 * - A aula que entrou na grade no próprio dia, depois de acabar, e não é outra que mudou de hora, também conta: foi
 *   cadastrada na noite do treino.
 * - O que os carimbos não dizem nunca esconde: as duas horas aparecem, e a que pode ser a mesma aula de uma chamada já
 *   feita avisa (maybeDoneAt). A aula extra em outra hora também avisa.
 *
 * Limites: não deixam rastro o horário tirado e devolvido sem outro no lugar, a turma arquivada e devolvida, nem a duração
 * de antes de mudar.
 */
export function missedRollSlots(input: {
  from: string;
  to: string;
  timeZone: string;
  sessions: readonly DaySessionInput[];
  schedules: readonly DayScheduleInput[];
}): MissedSlot[] {
  const { from, to, timeZone } = input;
  const slots: MissedSlot[] = [];
  for (let isoDate = from; isoDate <= to; isoDate = addDaysIso(isoDate, 1)) {
    const day = { isoDate, timeZone, sessions: input.sessions, schedules: input.schedules };
    slots.push(...missedLessons(day, dayLessons(day)));
  }
  return slots.sort(
    (a, b) =>
      Date.parse(b.startsAt) - Date.parse(a.startsAt) ||
      byName(a.className, b.className) ||
      a.key.localeCompare(b.key),
  );
}

/**
 * As aulas de um dia como a tela o mostra: as de mergeDaySlots e, nas que já acabaram sem ninguém abrir, a conta de
 * missedRollSlots. Cada aula que falta é pedida uma vez só, na hora que está na grade ou, se o horário já saiu dela, na
 * hora em que foi (offGrid). A hora nova de uma aula já respondida não pede nada (sameAs).
 *
 * A aula que em `now` ainda não acabou fica como está na grade, a não ser que já tenha chamada em outra hora (sameAs) ou
 * possa ter (maybeDoneAt): quem corrige a hora logo depois do treino não pode ver a tela pedir outra sem avisar. Aí, a
 * extra só avisa se está perto dela (NEAR_MS).
 */
export function dayScreenSlots(input: DayInput & { now: Date }): ScreenSlot[] {
  const ended = (slot: MergedSlot) =>
    ms(slot.startsAt) + slot.durationMinutes * 60_000 <= input.now.getTime();
  const lessons = dayLessons(input);
  const grid = mergeDaySlots(input);
  const inGrid = grid.map((slot): ScreenSlot => {
    const lesson = slot.session
      ? undefined
      : lessons.find(({ hours }) => hours.some((row) => row.id === slot.scheduleId));
    const over = ended(slot);
    const missed = over ? lesson?.missed : null;
    return {
      ...slot,
      maybeDoneAt: (over ? lesson?.maybeDoneAt : lesson?.maybeDoneSoFar) ?? null,
      sameAs: lesson?.sameAs ?? null,
      movedFrom: missed && missed.id !== slot.scheduleId ? formatTimeHHMM(missed.startsAt) : null,
      offGrid: false,
    };
  });
  // A aula que falta e não tem cartão por abrir: o horário dela saiu da grade.
  const unopened = new Set(grid.flatMap((slot) => (slot.session ? [] : [slot.scheduleId])));
  const left = lessons.filter(({ hours }) => !hours.some((row) => unopened.has(row.id)));
  const offGrid = missedLessons(input, left)
    .filter(ended)
    .map((slot): ScreenSlot => ({ ...slot, sameAs: null, movedFrom: null, offGrid: true }));
  return [...inGrid, ...offGrid].sort(byHour);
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
 * - "extra": a hora nova de uma aula já feita (sameAs), que ainda ia começar quando a turma mudou: sem
 *   botão, só o caminho para a "Aula extra", se houve treino nas duas;
 * - "none": nenhuma ação (financeiro, data futura, ou outra hora nova de uma aula já respondida).
 */
export type SlotAction = "open" | "continue" | "review" | "view" | "expired" | "extra" | "none";

export function slotAction(
  slot: Pick<MergedSlot, "date" | "startsAt" | "durationMinutes" | "session"> &
    Partial<Pick<ScreenSlot, "sameAs">>,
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
  if (slot.sameAs) return slot.sameAs.ahead && editable ? "extra" : "none";
  return editable ? "open" : "expired";
}

// ---------------------------------------------------------------- card do início

type HomeSlot = Pick<MergedSlot, "startsAt" | "durationMinutes" | "session"> &
  Partial<Pick<ScreenSlot, "sameAs">>;

/**
 * Prioridade no card "Chamadas de hoje": 0 pede ação já (aberta, acontecendo ou esquecida, que acabou sem chamada),
 * 1 por vir, 2 já feita, 3 sameAs, 4 cancelada.
 */
function homeRank(slot: HomeSlot, now: Date): number {
  if (slot.session?.status === "cancelled") return 4;
  if (slot.session?.status === "open") return 0;
  if (slot.sameAs) return 3;
  const startsAt = new Date(slot.startsAt).getTime();
  if (startsAt > now.getTime()) return 1;
  return !slot.session || startsAt + slot.durationMinutes * 60_000 >= now.getTime() ? 0 : 2;
}

/**
 * Aulas do card "Chamadas de hoje" do início (`limit`, ou mais se todas pedem ação já): primeiro as chamadas
 * abertas, as aulas acontecendo e as esquecidas, que nunca ficam escondidas; depois as por vir e, só então, as já
 * feitas. A hora nova de uma aula já respondida (sameAs) e a cancelada não tiram o lugar de nenhuma. As escolhidas aparecem na ordem do dia (a mesma de
 * `slots`, por horário); as demais ficam no "Ver todas".
 */
export function pickHomeSlots<T extends HomeSlot>(
  slots: readonly T[],
  now: Date,
  limit: number,
): T[] {
  if (limit <= 0) return [];
  const ranked = slots.map((slot, index) => ({ slot, index, rank: homeRank(slot, now) }));
  const urgent = ranked.filter(({ rank }) => rank === 0).length;
  return ranked
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, Math.max(limit, urgent))
    .sort((a, b) => a.index - b.index)
    .map(({ slot }) => slot);
}
