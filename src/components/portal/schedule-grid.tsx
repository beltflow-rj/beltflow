import { Card } from "@/components/ui/card";

import { PortalEmptyState } from "./portal-empty";
import { groupScheduleByWeekday, hhmm, type ScheduleSlot } from "./view";

/**
 * Grade semanal das turmas em que o aluno está matriculado (plano, 3.4), de segunda a domingo: um
 * cartão por dia com os horários. Sem outras turmas nem outros alunos.
 */
export function PortalSchedule({
  slots,
  todayWeekday,
}: {
  slots: readonly ScheduleSlot[];
  /** Dia da semana de hoje no fuso da academia (0 = domingo), para marcar o cartão de hoje. */
  todayWeekday: number;
}) {
  const days = groupScheduleByWeekday(slots);
  if (days.length === 0) {
    return (
      <PortalEmptyState
        title="Nenhum horário por enquanto"
        description="Quando a academia fizer a matrícula numa turma com horário na grade, ele aparece aqui."
      />
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {days.map((day) => {
        const today = day.weekday === todayWeekday;
        return (
          <li key={day.weekday} className="min-w-0">
            <Card
              className={`h-full gap-3 px-5 sm:px-6 ${today ? "ring-brand/40 ring-2" : ""}`}
              aria-current={today ? "date" : undefined}
            >
              <h2 className="flex items-center gap-2 text-lg leading-tight font-extrabold tracking-[-0.01em]">
                {day.label}
                {today ? (
                  <span className="bg-brand-soft text-brand rounded-full px-2.5 py-0.5 text-xs font-bold">
                    Hoje
                  </span>
                ) : null}
              </h2>
              <ul className="divide-border/80 grid divide-y">
                {day.slots.map((slot) => (
                  <li
                    key={`${slot.startTime}-${slot.className}`}
                    className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-3 py-2.5"
                  >
                    <span className="font-bold tabular-nums">{hhmm(slot.startTime)}</span>
                    <span className="grid min-w-0">
                      <span className="font-semibold break-words">{slot.className}</span>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        Até {hhmm(slot.endTime)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
