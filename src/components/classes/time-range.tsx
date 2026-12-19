import { Fragment } from "react";

import { formatTimeRange, NO_SCHEDULE_TEXT, scheduleSummaryParts } from "@/lib/classes/format";

// Horários no meio de um texto que quebra linha. O travessão de "10:00–11:00" é um ponto de quebra
// para o navegador: no celular, "10:00–" ficava numa linha e "11:00" na outra. O horário vai
// inteiro (whitespace-nowrap); o texto em volta continua quebrando normalmente. Servem no
// servidor e no navegador (sem estado).

/** "19:00–20:30", sem quebrar no travessão. */
export function TimeRange({ start, end }: { start: string; end: string }) {
  return <span className="whitespace-nowrap">{formatTimeRange(start, end)}</span>;
}

/**
 * Resumo da grade semanal (formatScheduleSummary): "Seg, Qua e Sex, 19:00–20:30; Sáb, 10:00–11:00",
 * com cada horário inteiro numa linha.
 */
export function ScheduleSummary({
  schedules,
}: {
  schedules: readonly { weekday: number; startTime: string; endTime: string }[];
}) {
  const parts = scheduleSummaryParts(schedules);
  if (parts.length === 0) return <>{NO_SCHEDULE_TEXT}</>;
  return (
    <>
      {parts.map(({ days, range }, index) => (
        <Fragment key={range}>
          {index > 0 ? "; " : null}
          {days}, <span className="whitespace-nowrap">{range}</span>
        </Fragment>
      ))}
    </>
  );
}
