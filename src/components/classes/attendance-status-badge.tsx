import { CircleCheck, CircleMinus, CircleX, type LucideIcon, UserPlus } from "lucide-react";

import { ATTENDANCE_STATUS_SHORT_LABELS, type AttendanceStatus } from "@/lib/classes/domain";
import { cn } from "@/lib/utils";

/**
 * Ícone e cor de cada marcação. Os botões da chamada (Presente, Falta, Justificada) usam os
 * mesmos, para a marcação ter a mesma cara em toda a interface. Design v2: Presente em verde, Falta
 * em laranja (o tom escuro, que passa AA no branco) e Justificada em azul.
 */
export const ATTENDANCE_STATUS_STYLE: Record<AttendanceStatus, { icon: LucideIcon; tone: string }> =
  {
    present: { icon: CircleCheck, tone: "text-success" },
    absent: { icon: CircleX, tone: "text-action-ink" },
    excused: { icon: CircleMinus, tone: "text-info" },
  };

/** Selo "Avulso": presença sem matrícula na turma na data da aula. */
export function DropInBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "border-border text-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        className,
      )}
    >
      <UserPlus className="text-info size-3.5 shrink-0" aria-hidden />
      Avulso
    </span>
  );
}

/** Marcação de presença: ícone + texto ("Presente", "Falta", "Justificada"), e "Avulso" se for o caso. */
export function AttendanceStatusBadge({
  status,
  dropIn = false,
  className,
}: {
  status: AttendanceStatus;
  dropIn?: boolean;
  className?: string;
}) {
  const { icon: Icon, tone } = ATTENDANCE_STATUS_STYLE[status];
  const badge = (
    <span
      className={cn(
        "bg-muted inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        tone,
        dropIn ? null : className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground">{ATTENDANCE_STATUS_SHORT_LABELS[status]}</span>
    </span>
  );
  if (!dropIn) return badge;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      {badge}
      <DropInBadge />
    </span>
  );
}
