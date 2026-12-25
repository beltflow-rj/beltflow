// A história verdadeira da grade de uma turma perto de uma sexta, para conferir "Aulas sem chamada" (missedRollSlots):
// guarda por que horas cada aula passou, e o que aconteceu com ela, que o banco não guarda. As linhas do banco saem das
// mesmas gravações, por savedGrid. O tempo é em minutos, contados da meia-noite de sexta.

export const FRIDAY = "2026-12-18";
export const DAY = 24 * 60;

/** "2026-12-18 19:30". */
export const localTime = (at: number) =>
  new Date(Date.parse(`${FRIDAY}T00:00Z`) + at * 60_000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
export const hhmm = (start: number) => localTime(start).slice(11);

/** Uma hora que a aula teve, de quando a quando. A aula dura 60 minutos. */
type Stay = { start: number; from: number; to: number };
export type Lesson = { stays: Stay[]; done: boolean; denied: number[] };
/** Hora → duração. Passar de 60 para 61 minutos troca o carimbo e não muda mais nada. */
export type Hours = ReadonlyMap<number, number>;

const isFriday = (at: number) => at >= 0 && at < DAY;
const end = (stay: Stay) => stay.start + 60;

export class ClassHistory {
  lessons: Lesson[] = [];
  hours: Hours = new Map();
  saves: [string, Record<string, number>][] = [];
  /** Uma hora voltou à grade na sexta e, no mesmo dia, também saiu: a última mudança apaga as outras, e não dá para saber. */
  blind = false;
  private touched: { start: number; at: number; back: boolean }[] = [];

  at(start: number) {
    return this.lessons.find((lesson) => {
      const now = lesson.stays.at(-1)!;
      return now.start === start && now.to === Infinity;
    });
  }

  /** Grava a grade: de quem sai e quem entra, os mais próximos são a mesma aula. O que sobra acabou, ou é aula nova. */
  save(at: number, hours: Hours) {
    const leaving = new Map(
      [...this.hours.keys()].flatMap((h) => (hours.has(h) ? [] : [[h, this.at(h)!]])),
    );
    const entering = new Set([...hours.keys()].filter((h) => !this.hours.has(h)));
    for (const h of [...leaving.keys(), ...entering]) {
      const back = entering.has(h) && this.saves.some(([, saved]) => hhmm(h) in saved);
      this.touched.push({ start: h, at, back });
    }
    for (const lesson of leaving.values()) lesson.stays.at(-1)!.to = at;
    const pairs = [...leaving.keys()].flatMap((from) => [...entering].map((to) => ({ from, to })));
    for (const { from, to } of pairs.sort(
      (a, b) => Math.abs(a.from - a.to) - Math.abs(b.from - b.to),
    )) {
      if (!entering.has(to) || !leaving.has(from)) continue;
      leaving.get(from)!.stays.push({ start: to, from: at, to: Infinity });
      leaving.delete(from);
      entering.delete(to);
    }
    for (const start of entering) {
      this.lessons.push({ stays: [{ start, from: at, to: Infinity }], done: false, denied: [] });
    }
    this.hours = hours;
    this.saves.push([localTime(at), Object.fromEntries([...hours].map(([h, m]) => [hhmm(h), m]))]);
    const today = this.touched.filter((touch) => isFriday(touch.at));
    this.blind = today.some(
      ({ start, back }) => back && today.filter((other) => other.start === start).length > 1,
    );
  }

  /**
   * A hora em que a aula foi na sexta: a primeira que acabou com ela na grade; senão, se ela seguiu na grade até lá, a
   * última que ainda podia ser quando entrou. A que entrou já começada, e em que não houve aula, não conta. A cadastrada
   * na própria sexta, depois de acabar, foi na hora em que estava na grade no fim do dia.
   */
  static hourOn({ stays, denied }: Lesson): number | null {
    const isDenied = (stay: Stay) => denied.includes(stay.start);
    const held = stays.find((s) => !isDenied(s) && s.from < end(s) && s.to > end(s));
    if (held) return held.start;
    const last = stays.findLast((s) => s.from < end(s) && !(isDenied(s) && s.start < s.from));
    const late = stays.find((s) => isFriday(s.from) && s.from >= end(s) && s.to >= DAY);
    if (!last && late && denied.length === 0) return late.start;
    if (!last || isDenied(last) || last.to > end(last)) return null;
    const goesOn = stays.some((s) => s !== last && s.from <= end(last) && s.to > end(last));
    return goesOn ? last.start : null;
  }
}
