import { CircleCheck, CircleMinus, CirclePause, CircleX, Clock3 } from "lucide-react";

import { STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Design v2: pílula no tom suave do status, com o ícone na cor do status e o texto na cor do texto
// (o texto colorido sobre o fundo suave não passaria de 4,5:1 em todos os tons).
const STYLE: Record<StudentStatus, { icon: typeof CircleCheck; className: string }> = {
  active: { icon: CircleCheck, className: "bg-success-soft text-success" },
  experimental: { icon: Clock3, className: "bg-info-soft text-info" },
  on_leave: { icon: CirclePause, className: "bg-warning-soft text-warning" },
  inactive: { icon: CircleMinus, className: "bg-muted text-muted-foreground" },
  cancelled: { icon: CircleX, className: "bg-destructive/10 text-destructive" },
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
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="text-foreground">{STUDENT_STATUS_LABELS[status]}</span>
    </span>
  );
}
