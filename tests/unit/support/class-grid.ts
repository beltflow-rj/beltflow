import type { DayScheduleInput } from "@/lib/classes/slots";

/** O instante de uma data e hora de São Paulo: "2026-12-18 19:30". */
export const sp = (local: string) => `${local.replace(" ", "T")}:00-03:00`;

/**
 * A grade de uma turma num dia da semana, gravação por gravação (`{ "17:30": 60 }`: a hora e a duração), nas linhas que
 * save_class deixa no banco: quem entra nasce com o carimbo da gravação; quem sai, volta ou muda de duração troca o da
 * última mudança pelo dela; quem não mudou não é tocado. O id diz a hora: "das-17:30".
 */
export function savedGrid(
  row: DayScheduleInput,
  saves: readonly (readonly [at: string, hours: Record<string, number>])[],
): DayScheduleInput[] {
  const rows = new Map<string, DayScheduleInput>();
  for (const [local, hours] of saves) {
    const save = sp(local);
    for (const [hour, durationMinutes] of Object.entries(hours)) {
      const old = rows.get(hour);
      if (!old) {
        const born = { id: `das-${hour}`, startsAt: `${hour}:00`, durationMinutes, active: true };
        const stamps = { createdOn: local.slice(0, 10), createdAt: save, updatedAt: save };
        rows.set(hour, { ...row, ...born, ...stamps });
      } else if (!old.active || old.durationMinutes !== durationMinutes) {
        rows.set(hour, { ...old, durationMinutes, active: true, updatedAt: save });
      }
    }
    for (const [hour, old] of rows) {
      if (old.active && !(hour in hours))
        rows.set(hour, { ...old, active: false, updatedAt: save });
    }
  }
  return [...rows.values()];
}
