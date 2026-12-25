import { describe, expect, it } from "vitest";

import { type DayScheduleInput, type DaySessionInput, missedRollSlots } from "@/lib/classes/slots";

import { savedGrid, sp } from "./support/class-grid";
import { ClassHistory, DAY, FRIDAY, hhmm, type Hours, localTime } from "./support/class-history";

// Oráculo de "Aulas sem chamada": sorteia a história da grade de uma turma (cada gravação com a hora, inclusive durante a
// sexta; mudar de hora ou de duração, tirar, devolver, pôr outra aula; chamadas no dia e atrasadas) e compara a lista com o
// que aconteceu. A regra só recebe o que save_class deixaria no banco. Semente fixa: a mesma história toda vez.

const DRAWS = 1_500;
const ROW: DayScheduleInput = {
  id: "",
  classId: "turma",
  className: "Adulto",
  classArchived: false,
  weekday: 5,
  startsAt: "",
  durationMinutes: 60,
  active: true,
  defaultInstructor: null,
  createdAt: "",
  updatedAt: "",
};

/** mulberry32. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Uma olhada na lista, depois de sexta: o que ela mostra, o que falta de verdade e as horas das aulas já feitas. */
type Look = {
  story: string;
  list: { start: number; warns: boolean }[];
  missing: number[];
  done: number[];
};

function tell(seed: number, most: { lessons: number; saves: number; rolls: number }) {
  const next = random(seed);
  const int = (below: number) => Math.floor(next() * below);
  const pick = <T>(list: readonly T[]) => list[int(list.length)]!;
  const history = new ClassHistory();
  const rolls: DaySessionInput[] = [];
  const answers: string[] = [];
  const looks: Look[] = [];

  const list = () =>
    missedRollSlots({
      from: FRIDAY,
      to: FRIDAY,
      timeZone: "America/Sao_Paulo",
      sessions: rolls,
      schedules: savedGrid(ROW, history.saves),
    }).map((slot) => ({
      start: Number(slot.startTime.slice(0, 2)) * 60,
      warns: slot.maybeDoneAt !== null,
    }));
  const answered = (start: number) => rolls.some((r) => r.startsAt === sp(localTime(start)));
  const missing = () =>
    history.lessons.flatMap((lesson) => {
      const start = lesson.done ? null : ClassHistory.hourOn(lesson);
      return start === null || answered(start) ? [] : [{ lesson, start }];
    });
  const look = () => {
    const done = history.lessons.filter((lesson) => lesson.done).flatMap((lesson) => lesson.stays);
    looks.push({
      story: [
        ...history.saves.map(([at, hours]) => `${at} ${JSON.stringify(hours)}`),
        ...answers,
      ].join("\n"),
      list: list(),
      missing: missing().map(({ start }) => start),
      done: done.filter((stay) => stay.to > 0).map((stay) => stay.start),
    });
  };
  /** Faz a chamada desta aula nesta hora ou, sem aula, responde que nela não houve. */
  const answer = (at: number, start: number, lesson?: { done: boolean }) => {
    rolls.push({
      id: `${rolls.length}`,
      classId: ROW.classId,
      className: ROW.className,
      classArchived: false,
      scheduleId: history.hours.has(start) ? `das-${hhmm(start)}` : null,
      sessionDate: FRIDAY,
      startsAt: sp(localTime(start)),
      durationMinutes: 60,
      status: lesson ? "closed" : "cancelled",
      cancelReason: null,
      instructor: null,
      createdAt: sp(localTime(at)),
    });
    if (lesson) lesson.done = true;
    answers.push(`${localTime(at)} ${lesson ? "chamada" : "não houve aula"} às ${hhmm(start)}`);
  };
  /** Pela lista, dias depois, quem deu a aula responde a verdade sobre a primeira linha. */
  const answerList = (at: number) => {
    const [first] = list();
    if (first) answer(at, first.start, missing().find((m) => m.start === first.start)?.lesson);
  };

  const starts = Array.from({ length: 16 }, (_, i) => 360 + 60 * i);
  const born = new Map<number, number>();
  while (born.size < 1 + int(most.lessons)) born.set(pick(starts), 60);
  history.save(-60 * DAY, new Map([...born].slice(0, 1 + int(2))));
  history.save(-30 * DAY, born);

  // Metade do que acontece na sexta é em volta do fim de uma aula.
  const onFriday = () => (int(2) ? 360 + int(1_070) : pick([...born.keys()]) + 5 + int(110));
  const events = [
    ...Array.from({ length: int(most.saves + 1) }, () => ({
      save: true,
      at: int(5) < 3 ? onFriday() : int(2) ? -1 - int(6 * DAY) : DAY + int(5 * DAY),
    })),
    ...Array.from({ length: int(most.rolls + 1) }, () => ({
      save: false,
      at: int(2) ? onFriday() : DAY + int(5 * DAY),
    })),
  ]
    // Nunca no minuto em que uma aula acaba: com 61 minutos, ele muda.
    .map((event) => ({ ...event, at: event.at - (event.at % 5) + 3 }))
    .sort((a, b) => a.at - b.at);

  for (const [i, { save, at }] of events.entries()) {
    if (at === events[i - 1]?.at) continue;
    if (save) {
      const hours = new Map(history.hours);
      for (let changes = 1 + int(2); changes > 0; changes--) {
        const old = history.lessons.flatMap((lesson) => lesson.stays.map((stay) => stay.start));
        const free = (int(5) < 2 ? old : starts).filter((start) => !hours.has(start));
        const mine = hours.size > 0 ? pick([...hours.keys()]) : undefined;
        const what = int(6);
        if (mine === undefined || what === 0) hours.set(pick(free) ?? pick(starts), 60);
        else if (what === 1) hours.delete(mine);
        else if (what === 2) hours.set(mine, 121 - hours.get(mine)!);
        else if (free.length > 0) {
          hours.set(pick(free), hours.get(mine)!);
          hours.delete(mine);
        }
      }
      const same = (a: Hours, b: Hours) =>
        a.size === b.size && [...a].every(([start, minutes]) => b.get(start) === minutes);
      if (!same(hours, history.hours)) history.save(at, hours);
    } else if (at >= DAY) {
      answerList(at);
    } else {
      const open = [...history.hours.keys()].filter(
        (start) => start - 30 <= at && !answered(start),
      );
      const start = pick(open);
      const lesson = start === undefined ? undefined : history.at(start)!;
      if (lesson && !lesson.done) {
        // Às vezes cancela a desta hora; se a aula ainda mudar de hora no dia, a nova conta.
        if (int(5) === 0) lesson.denied.push(start!);
        answer(at, start!, lesson.denied.includes(start!) ? undefined : lesson);
      }
    }
    if (at >= DAY) look();
  }
  look();
  for (let at = 7 * DAY; list().length > 0 && at < 8 * DAY; at += 30) answerList(at);
  look();
  return { looks, history };
}

describe("a lista contra a história verdadeira", () => {
  it.each([
    ["uma aula por dia", { lessons: 1, saves: 3, rolls: 2 }],
    ["duas aulas no dia", { lessons: 2, saves: 3, rolls: 3 }],
  ])("%s: nenhuma esquecida some, nenhuma já feita é pedida sem avisar", (_, most) => {
    const seen = { missing: 0, extra: 0, warned: 0, exact: 0 };
    for (let seed = 1; seed <= DRAWS; seed++) {
      const { looks, history } = tell(seed, most);
      if (history.blind) continue;
      for (const { story, list, missing, done } of looks) {
        const shown = list.map((row) => row.start);
        // Toda aula sem chamada está na lista, na hora em que foi.
        expect(shown, story).toEqual(expect.arrayContaining(missing));
        // A que a turma já tem, com outra hora, só aparece com o aviso.
        const asked = list.filter((row) => !row.warns && !missing.includes(row.start));
        expect(
          asked.filter((row) => done.includes(row.start)),
          story,
        ).toEqual([]);
        seen.missing += missing.length;
        seen.extra += shown.length - missing.length;
        seen.warned += list.filter((row) => row.warns).length;
      }
      // Respondida a lista inteira, nada ficou para trás.
      expect(looks.at(-1)!.missing, looks.at(-1)!.story).toEqual([]);
      // Uma aula só, e cada hora usada uma vez: os carimbos contam tudo, e a lista não mostra nada a mais.
      const stays = history.lessons.flatMap((lesson) => lesson.stays);
      const plain = history.saves.every(([, hours]) => Object.values(hours).every((m) => m === 60));
      if (
        history.lessons.length === 1 &&
        plain &&
        new Set(stays.map((s) => s.start)).size === stays.length
      ) {
        for (const { story, list, missing } of looks) {
          expect(
            list.map((row) => row.start),
            story,
          ).toEqual(missing);
        }
        seen.exact += 1;
      }
    }
    // O sorteio passa mesmo pelos casos.
    expect(seen.missing).toBeGreaterThan(DRAWS / 2);
    expect(seen.extra).toBeGreaterThan(50);
    expect(seen.warned).toBeGreaterThan(20);
    if (most.lessons === 1) expect(seen.exact).toBeGreaterThan(DRAWS / 3);
  });
});
