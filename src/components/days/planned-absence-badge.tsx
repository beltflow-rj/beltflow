import { CalendarCheck2 } from "lucide-react";

import { RollPill } from "@/components/classes/roll-badges";
import { plannedAbsenceText } from "@/lib/days/domain";
import { cn } from "@/lib/utils";

/** "Ausência combinada até 05/01", na ficha, na turma, na chamada e na semana. Informação, e não situação. */
export function PlannedAbsenceBadge({
  awayUntil,
  className,
}: {
  awayUntil: string;
  className?: string;
}) {
  return (
    // Em 320 px o texto quebra a linha: cortado, sumia a data, que é o que interessa.
    <RollPill
      icon={CalendarCheck2}
      className={cn("rounded-2xl [&>span]:whitespace-normal", className)}
    >
      {plannedAbsenceText(awayUntil)}
    </RollPill>
  );
}
