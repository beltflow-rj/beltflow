import { CircleCheck, CircleMinus, CirclePause, CircleX, Clock3 } from "lucide-react";

import { STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

const STYLE: Record<StudentStatus, { icon: typeof CircleCheck; className: string }> = {
  active: { icon: CircleCheck, className: "text-success" },
  experimental: { icon: Clock3, className: "text-info" },
  on_leave: { icon: CirclePause, className: "text-warning" },
  inactive: { icon: CircleMinus, className: "text-muted-foreground" },
  cancelled: { icon: CircleX, className: "text-destructive" },
};

/** Status do aluno: ícone + texto (nunca só cor). */
export function StudentStatusBadge({
  status,
  className,
}: {
  status: StudentStatus;
  className?: string;
}) {
  const { icon: Icon, className: tone } = STYLE[status];
  return (
    <span
      className={cn(
        "bg-muted inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="text-foreground">{STUDENT_STATUS_LABELS[status]}</span>
    </span>
  );
}
