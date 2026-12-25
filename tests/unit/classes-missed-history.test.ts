import { describe, expect, it } from "vitest";

import {
  type DayScheduleInput,
  type DaySessionInput,
  dayScreenSlots,
  missedRollSlots,
} from "@/lib/classes/slots";

import { savedGrid, sp } from "./support/class-grid";
import { ClassHistory, DAY, FRIDAY, hhmm, type Hours, localTime } from "./support/class-history";

// Oráculo de "Aulas sem chamada": sorteia a história da grade de uma turma (cada gravação com a hora, inclusive durante a
// sexta; mudar de hora ou de duração, tirar, devolver, pôr outra aula; chamadas no dia e atrasadas; aulas extras) e compara a
// lista com o que aconteceu, e com a tela da própria sexta, também com a aula correndo ou ainda por vir. A regra só recebe o
// que save_class deixaria no banco. Semente fixa: a mesma história toda vez.

const DRAWS = 1_000;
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

/** Uma olhada, da noite de sexta em diante: o que a lista e a tela da sexta mostram, o que falta de verdade e as já feitas. */
type Look = {
  story: string;
  list: { start: number; warns: boolean }[];
  /**
   * Os cartões: `state` é o que a aula tem, a hora da mesma aula já respondida, ou null na que pede chamada. Desta,
   * `start` é a hora em que ela foi, se mudou no dia.
   */
  cards: { start: number; warns: boolean; state: string | null }[];
  missing: number[];
  done: number[];
};

/** Uma aula da sexta que ainda não acabou: o que é verdade, e o que o cartão diz. */
type Glance = {
  story: string;
  done: boolean;
  /** A turma passou para esta hora antes de ela começar. */
  inTime: boolean;
  /** Pede a chamada; pede e avisa que a turma já tem uma; ou diz que é a mesma aula, com a saída para outro treino ou sem. */
  says: "asks" | "warns" | "same" | "same, or extra";
};

type Most = { lessons: number; saves: number; rolls: number; extras?: boolean };

function tell(seed: number, most: Most) {
  const next = random(seed);
  const int = (below: number) => Math.floor(next() * below);
  const pick = <T>(list: readonly T[]) => list[int(list.length)]!;
  const history = new ClassHistory();
  const rolls: DaySessionInput[] = [];
  const answers: string[] = [];
  const looks: Look[] = [];
  const glances: Glance[] = [];

  const minutes = (hour: string) => Number(hour.slice(0, 2)) * 60;
  const read = () => ({
    timeZone: "America/Sao_Paulo",
    sessions: rolls,
    schedules: savedGrid(ROW, history.saves),
  });
  const list = () =>
    missedRollSlots({ from: FRIDAY, to: FRIDAY, ...read() }).map((slot) => ({
      start: minutes(slot.startTime),
      warns: slot.maybeDoneAt !== null,
    }));
  const screen = (now: number) =>
    dayScreenSlots({ isoDate: FRIDAY, now: new Date(sp(localTime(now))), ...read() });
  const cards = (now: number) =>
    screen(now).map((slot) => ({
      start: minutes(slot.movedFrom ?? slot.startTime),
      warns: slot.maybeDoneAt !== null,
      state: slot.session?.status ?? slot.sameAs?.startTime ?? null,
    }));
  const answered = (start: number) => rolls.some((r) => r.startsAt === sp(localTime(start)));
  const missing = () =>
    history.lessons.flatMap((lesson) => {
      const start = lesson.done ? null : ClassHistory.hourOn(lesson);
      return start === null || answered(start) ? [] : [{ lesson, start }];
    });
  const story = () =>
    [...history.saves.map(([at, hours]) => `${at} ${JSON.stringify(hours)}`), ...answers].join(
      "\n",
    );
  const look = (at: number) => {
    const done = history.lessons.filter((lesson) => lesson.done).flatMap((lesson) => lesson.stays);
    looks.push({
      story: story(),
      list: list(),
      cards: cards(at),
      missing: missing().map(({ start }) => start),
      done: done.filter((stay) => stay.to > 0).map((stay) => stay.start),
    });
  };
  const glance = (now: number) => {
    for (const slot of screen(now)) {
      const start = minutes(slot.startTime);
      if (slot.session || slot.sameAs?.cancelled || start + slot.durationMinutes <= now) continue;
      const lesson = history.at(start)!;
      const asks = slot.maybeDoneAt === null ? "asks" : "warns";
      glances.push({
        story: `${story()}\nagora ${localTime(now)}, a das ${hhmm(start)}`,
        done: lesson.done,
        inTime: lesson.stays.at(-1)!.from < start,
        says: slot.sameAs ? (slot.sameAs.ahead ? "same, or extra" : "same") : asks,
      });
    }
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
    // A noite da própria sexta, com todas as aulas acabadas.
    .concat({ save: false, at: DAY - 1 })
    .sort((a, b) => a.at - b.at);

  for (const [i, { save, at }] of events.entries()) {
    if (at === events[i - 1]?.at) continue;
    if (at === DAY - 1) {
      look(at);
      continue;
    }
    if (save) {
      const hours = new Map(history.hours);
      for (let changes = 1 + int(2); changes > 0; changes--) {
        const old = history.lessons.flatMap((lesson) => lesson.stays.map((stay) => stay.start));
        const free = (int(5) < 2 ? old : starts).filter(
          // A grade corrigida para a hora de uma extra faz dela a chamada da aula: aqui, elas são outro treino.
          (start) => !hours.has(start) && !(most.extras && answered(start)),
        );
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
      const extra = most.extras ? int(4) : 3;
      if (extra === 0) {
        // Outro treino, em hora que a turma não tinha quando ele começou, nem teve depois: metade das vezes, a que ela
        // tinha até mudar, naquele dia.
        const stays = history.lessons.flatMap((other) => other.stays);
        const others = starts.filter(
          (hour) =>
            hour <= at &&
            !answered(hour) &&
            !stays.some((stay) => stay.start === hour && stay.to > hour),
        );
        const left = others.filter((hour) => stays.some((s) => s.start === hour && s.to > 0));
        const hour = pick(int(2) && left.length > 0 ? left : others);
        if (hour !== undefined) answer(at, hour, { done: false });
      } else if (extra === 1 && lesson && !lesson.done) {
        // A própria aula, dada um pouco antes ou depois da hora da grade.
        answer(at, start! + pick([-45, -30, 15, 30]), lesson);
      } else if (lesson && !lesson.done) {
        // Às vezes cancela a desta hora; se a aula ainda mudar de hora no dia, a nova conta.
        if (int(5) === 0) lesson.denied.push(start!);
        answer(at, start!, lesson.denied.includes(start!) ? undefined : lesson);
      }
    }
    if (at >= DAY) look(at);
    else if (at >= 0)
      for (const later of [0, 10, 25, 45, 90]) if (at + later < DAY) glance(at + later);
  }
  look(7 * DAY);
  for (let at = 7 * DAY; list().length > 0 && at < 8 * DAY; at += 30) answerList(at);
  look(8 * DAY);
  return { looks, glances, history };
}

describe("a lista contra a história verdadeira", () => {
  it.each<[string, Most]>([
    ["uma aula por dia", { lessons: 1, saves: 3, rolls: 2 }],
    ["duas aulas no dia", { lessons: 2, saves: 3, rolls: 3 }],
    ["com aulas extras", { lessons: 2, saves: 3, rolls: 4, extras: true }],
  ])("%s: nenhuma esquecida some, nenhuma já feita é pedida sem avisar", (_, most) => {
    const seen = { missing: 0, extra: 0, warned: 0, exact: 0, same: 0, doneAhead: 0, wayOut: 0 };
    for (let seed = 1; seed <= DRAWS; seed++) {
      const { looks, glances, history } = tell(seed, most);
      // Antes de a aula acabar, a já feita nunca é pedida sem avisar, nem quando a história é cega.
      for (const { story, done, inTime, says } of glances) {
        if (done) expect(says, story).not.toBe("asks");
        if (says.startsWith("same")) expect(says === "same, or extra", story).toBe(inTime);
        if (done && says === "warns") seen.doneAhead += 1;
        if (says === "same, or extra") seen.wayOut += 1;
      }
      if (history.blind) continue;
      // E a que ninguém deu nunca fica sem saída.
      for (const { story, done, says } of glances) if (!done) expect(says, story).not.toBe("same");
      for (const { story, list, cards, missing, done } of looks) {
        const shown = list.map((row) => row.start);
        // Toda aula sem chamada está na lista, na hora em que foi.
        expect(shown, story).toEqual(expect.arrayContaining(missing));
        // A que a turma já tem, com outra hora, só aparece com o aviso.
        const asked = list.filter((row) => !row.warns && !missing.includes(row.start));
        expect(
          asked.filter((row) => done.includes(row.start)),
          story,
        ).toEqual([]);
        // A tela da sexta pede as mesmas aulas da lista, com os mesmos avisos: nem uma a mais, nem uma a menos.
        const asks = cards.filter((card) => card.state === null);
        const byHour = (rows: { start: number; warns: boolean }[]) =>
          rows.map(({ start, warns }) => `${hhmm(start)} ${warns}`).sort();
        expect(byHour(asks), story).toEqual(byHour(list));
        // "É a mesma aula das HH:MM" aponta para uma que está na tela, e que já foi respondida.
        const same = cards.filter((card) => card.state?.includes(":"));
        for (const { state } of same) {
          const there = cards.find((card) => hhmm(card.start) === state);
          expect(["closed", "cancelled"], story).toContain(there?.state);
        }
        seen.same += same.length;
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
        !most.extras &&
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
    expect(seen.same).toBeGreaterThan(20);
    expect(seen.doneAhead).toBeGreaterThan(most.extras ? 100 : 5);
    expect(seen.wayOut).toBeGreaterThan(20);
    if (most.lessons === 1) expect(seen.exact).toBeGreaterThan(DRAWS / 3);
  });
});
