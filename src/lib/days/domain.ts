import { addDaysIso, isCalendarDate, weekdayOf } from "@/lib/classes/domain";
import { formatWeekdayDate } from "@/lib/classes/format";
import { formatDateBR } from "@/lib/students/domain";

// Sprint 19b — dias sem aula e ausência combinada (contrato docs/sprints/sprint-19/CONTRACT.md, seções 1 e 2). Os
// limites são os das funções da migration 20270101002200_no_class_days.sql, que conferem tudo de novo. Sem dependência
// de servidor: vale na tela, nas ações e nos testes.

/** Quantos dias cabem num registro, até onde ele pode começar para trás e até onde pode terminar para a frente. */
export const NO_CLASS_MAX_DAYS = 60;
export const NO_CLASS_PAST_DAYS = 60;
export const NO_CLASS_AHEAD_DAYS = 365;
export const NO_CLASS_REASON_MIN = 3;
export const NO_CLASS_REASON_MAX = 80;

/** Um registro de dias sem aula: os dois dias contam. */
export type NoClassPeriod = {
  id: string;
  startsOn: string;
  endsOn: string;
  /** null: a academia toda. */
  classIds: string[] | null;
  /** Só a equipe vê: nunca vai ao portal nem ao recado. */
  reason: string | null;
};

const covers = (period: NoClassPeriod, classId: string, date: string): boolean =>
  period.startsOn <= date &&
  date <= period.endsOn &&
  (period.classIds === null || period.classIds.includes(classId));

/** O registro que deixa a turma sem aula no dia, ou undefined. A chamada que já existe vale mais (isClassDay). */
export function periodFor(
  periods: readonly NoClassPeriod[],
  classId: string,
  date: string,
): NoClassPeriod | undefined {
  return periods.find((period) => covers(period, classId, date));
}

/** Uma chamada da turma num dia, como as leituras a trazem. */
type HeldClass = { classId: string; sessionDate: string; status: string };

/** Já existe aula da turma nesse dia, e ela não foi cancelada: o dia conta como de aula, com registro ou sem. */
const isClassDay = (held: readonly HeldClass[], classId: string, date: string) =>
  held.some((s) => s.classId === classId && s.sessionDate === date && s.status !== "cancelled");

/** O horário da grade que saiu porque a turma está sem aula no dia. A regra é a do banco (contrato, seção 1). */
export function isOffSlot(
  slot: { classId: string; date: string; session: unknown },
  periods: readonly NoClassPeriod[],
  held: readonly HeldClass[],
): boolean {
  return (
    slot.session === null &&
    periodFor(periods, slot.classId, slot.date) !== undefined &&
    !isClassDay(held, slot.classId, slot.date)
  );
}

/** A turma e o dia do aviso "sem aula", que "Abrir mesmo assim" confirma. */
export const noClassKey = (classId: string, date: string) => `${classId}:${date}`;

// ---------------------------------------------------------------- prévia do registro

/** Um horário da grade, só com o que a conta usa. */
export type GridHour = {
  classId: string;
  weekday: number;
  /** O dia em que ele entrou na grade: antes dele, não havia aula. */
  since: string;
};

/**
 * O que um registro novo tira da grade: quantas aulas saem e quantas chamadas já existem nesses dias, e continuam
 * valendo. A aula que outro registro já tirou não conta de novo.
 */
export function previewNoClass(
  { from, to, classIds }: { from: string; to: string; classIds: readonly string[] | null },
  grid: readonly GridHour[],
  held: readonly { classId: string; date: string }[],
  periods: readonly NoClassPeriod[],
): { lessons: number; held: number } | null {
  if (!isNoClassRange(from, to)) return null;
  const chosen = (classId: string) => classIds === null || classIds.includes(classId);
  let lessons = 0;
  for (let date = from; date <= to; date = addDaysIso(date, 1)) {
    const weekday = weekdayOf(date);
    for (const hour of grid) {
      if (hour.weekday !== weekday || hour.since > date || !chosen(hour.classId)) continue;
      if (periodFor(periods, hour.classId, date)) continue;
      if (held.some((s) => s.classId === hour.classId && s.date === date)) continue;
      lessons += 1;
    }
  }
  return {
    lessons,
    held: held.filter((s) => s.date >= from && s.date <= to && chosen(s.classId)).length,
  };
}

/** As datas fazem um registro: existem, na ordem, e cabem em NO_CLASS_MAX_DAYS. */
export function isNoClassRange(from: string, to: string): boolean {
  return (
    isCalendarDate(from) &&
    isCalendarDate(to) &&
    from <= to &&
    to < addDaysIso(from, NO_CLASS_MAX_DAYS)
  );
}

/** O primeiro e o último dia que o formulário aceita. */
export function noClassBounds(today: string): { min: string; max: string } {
  return {
    min: addDaysIso(today, -NO_CLASS_PAST_DAYS),
    max: addDaysIso(today, NO_CLASS_AHEAD_DAYS),
  };
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** "Saem 13 aulas da grade." e, se houver chamada nesses dias, que ela continua valendo. */
export function previewText({ lessons, held }: { lessons: number; held: number }): {
  lessons: string;
  held: string | null;
} {
  return {
    lessons:
      lessons === 0
        ? "Nenhuma aula da grade sai nesses dias."
        : `${plural(lessons, "Sai 1 aula", `Saem ${lessons} aulas`)} da grade.`,
    held:
      held === 0
        ? null
        : `${plural(held, "1 aula desses dias já tem chamada: ela continua valendo", `${held} aulas desses dias já têm chamada: elas continuam valendo`)}, com as presenças.`,
  };
}

// ---------------------------------------------------------------- textos

/** "de 24/12 a 01/01", ou "em 24/12" num dia só. O ano nunca faz falta: o registro tem no máximo 60 dias. */
export function rangeText(from: string, to: string): string {
  const day = (date: string) => formatDateBR(date).slice(0, 5);
  return from === to ? `em ${day(from)}` : `de ${day(from)} a ${day(to)}`;
}

/** "quinta-feira, 24/12, a sexta-feira, 01/01", para a lista. */
export function longRangeText(from: string, to: string): string {
  return from === to
    ? formatWeekdayDate(from)
    : `${formatWeekdayDate(from)}, a ${formatWeekdayDate(to)}`;
}

const LIST = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/**
 * O que a equipe lê num dia sem aula, um registro por frase: "Sem aula de 24/12 a 01/01, para toda a academia. Motivo:
 * Recesso." Com turmas escolhidas, os nomes das que sairiam na grade desse dia.
 */
export function offDayLines(
  off: readonly { classId: string; className: string; date: string }[],
  periods: readonly NoClassPeriod[],
): string[] {
  return periods.map((period) => {
    const names = new Set(
      off
        .filter((slot) => periodFor(periods, slot.classId, slot.date) === period)
        .map((slot) => slot.className),
    );
    const who = period.classIds === null ? ", para toda a academia" : `: ${LIST.format(names)}`;
    const why = period.reason ? ` Motivo: ${period.reason.replace(/[.!?…]+$/u, "")}.` : "";
    return `Sem aula ${rangeText(period.startsOn, period.endsOn)}${who}.${why}`;
  });
}

/**
 * Os dias de um registro desfeito que outros registros ainda deixam sem aula, um trecho por registro: "de 24/12 a 26/12,
 * para toda a academia", ou com os nomes das turmas dos dois. Vazio: todos voltaram.
 */
export function stillOff(
  removed: NoClassPeriod,
  others: readonly NoClassPeriod[],
  classNames: ReadonlyMap<string, string>,
): string[] {
  return others.flatMap((other) => {
    if (other.id === removed.id) return [];
    const from = other.startsOn > removed.startsOn ? other.startsOn : removed.startsOn;
    const to = other.endsOn < removed.endsOn ? other.endsOn : removed.endsOn;
    const both = removed.classIds?.filter((id) => other.classIds?.includes(id) ?? true);
    const shared = both ?? other.classIds;
    if (from > to || shared?.length === 0) return [];
    // Só o outro registro para toda a academia diz isso, mesmo que o desfeito fosse de uma turma.
    const names = other.classIds && shared?.flatMap((id) => classNames.get(id) ?? []);
    const who =
      names === null
        ? ", para toda a academia"
        : names?.length
          ? `, para ${LIST.format(names)}`
          : "";
    return [`${rangeText(from, to)}${who}`];
  });
}

/** O que o portal diz da parada: "Sem aula de 24/12 a 01/01.", ou "Sem aula até 01/01." quando ela já começou. */
export function portalOffText(off: { from: string; until: string }, today: string): string {
  const until = formatDateBR(off.until).slice(0, 5);
  if (off.from > today) return `Sem aula ${rangeText(off.from, off.until)}.`;
  return off.until === today ? "Sem aula hoje." : `Sem aula até ${until}.`;
}

/** O primeiro dia depois da parada em que há aula na grade, para as turmas dela; null se não há em 60 dias. */
export function nextClassDay(
  period: Pick<NoClassPeriod, "endsOn" | "classIds">,
  grid: readonly GridHour[],
  periods: readonly NoClassPeriod[],
): string | null {
  const hours = grid.filter((h) => period.classIds === null || period.classIds.includes(h.classId));
  for (let i = 1; i <= NO_CLASS_MAX_DAYS; i++) {
    const date = addDaysIso(period.endsOn, i);
    const weekday = weekdayOf(date);
    if (hours.some((h) => h.weekday === weekday && !periodFor(periods, h.classId, date)))
      return date;
  }
  return null;
}

const onThe = (date: string) =>
  `${[0, 6].includes(weekdayOf(date)) ? "no" : "na"} ${formatWeekdayDate(date)}`;

/**
 * O recado do Mural já escrito: os dias e quando as aulas voltam. Nunca o motivo, que é só da equipe. Na academia toda
 * não diz turma; nas escolhidas, o próprio recado já vai só para elas.
 */
export function noClassAnnouncement(
  period: Pick<NoClassPeriod, "startsOn" | "endsOn">,
  back: string | null,
): { title: string; body: string } {
  const { startsOn, endsOn } = period;
  const when =
    startsOn === endsOn
      ? onThe(startsOn)
      : `de ${formatWeekdayDate(startsOn)}, a ${formatWeekdayDate(endsOn)}`;
  return {
    title: `Sem aula ${rangeText(startsOn, endsOn)}`,
    body: [`Não haverá aula ${when}.`, back ? `As aulas voltam ${onThe(back)}.` : null]
      .filter(Boolean)
      .join("\n"),
  };
}

// ---------------------------------------------------------------- ausência combinada

/** Até quantos dias à frente a ausência combinada vai (o último dia fora). */
export const PLANNED_ABSENCE_MAX_DAYS = 180;

/** A pessoa diz quando o aluno volta; o banco guarda o último dia fora, a véspera. */
export const awayUntilOf = (backOn: string): string => addDaysIso(backOn, -1);
export const backOnOf = (awayUntil: string): string => addDaysIso(awayUntil, 1);

/** O primeiro e o último dia de "Volta em". */
export function backOnRange(today: string): { min: string; max: string } {
  return { min: addDaysIso(today, 1), max: addDaysIso(today, PLANNED_ABSENCE_MAX_DAYS + 1) };
}

/** "Ausência combinada até 05/01": na ficha, na turma, na chamada e na semana. */
export const plannedAbsenceText = (awayUntil: string): string =>
  `Ausência combinada até ${formatDateBR(awayUntil).slice(0, 5)}`;

/** O que a ausência combinada não muda, e o que não se escreve. Igual na ficha e no aviso. */
export const PLANNED_ABSENCE_EFFECT =
  "Só segura o aviso de sumiço. Não muda a situação, a turma, as faltas nem a cobrança.";

// ---------------------------------------------------------------- experimental do dia

/** Quem vem para a aula experimental: só o nome e a idade, que pode faltar no adulto. */
export type DayTrial = { name: string; age: number | null };

/** "Otto, 9 anos". */
export const trialText = ({ name, age }: DayTrial): string =>
  age === null ? name : `${name}, ${age === 1 ? "1 ano" : `${age} anos`}`;

// ---------------------------------------------------------------- caminhos
export const noClassPath = (slug: string) => `/app/${slug}/classes/no-class-days`;
export const weekPath = (slug: string) => `/app/${slug}/week`;
/** Novo recado, já com o texto destes dias sem aula. */
export const NO_CLASS_PARAM = "sem-aula";
export const noClassAnnouncementPath = (slug: string, periodId: string) =>
  `/app/${slug}/announcements/new?${NO_CLASS_PARAM}=${periodId}`;
