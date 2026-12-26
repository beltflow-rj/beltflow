import { CalendarCheck2 } from "lucide-react";

import { RollPill } from "@/components/classes/roll-badges";
import { plannedAbsenceText } from "@/lib/days/domain";

/** "Ausência combinada até 05/01", na ficha, na turma, na chamada e na semana. Informação, e não situação. */
export function PlannedAbsenceBadge({
  awayUntil,
  className,
}: {
  awayUntil: string;
  className?: string;
}) {
  return (
    <RollPill icon={CalendarCheck2} className={className}>
      {plannedAbsenceText(awayUntil)}
    </RollPill>
  );
}
