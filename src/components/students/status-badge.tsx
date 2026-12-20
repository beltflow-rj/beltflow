import {
  CircleCheck,
  CircleMinus,
  CirclePause,
  CircleX,
  Clock3,
  type LucideIcon,
} from "lucide-react";

import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";

// Design v2: a pílula de situação (StatusPill), com o ícone na cor do status e o texto na cor do
// texto (o texto colorido sobre o fundo suave não passaria de 4,5:1 em todos os tons).
const STYLE: Record<StudentStatus, { icon: LucideIcon; tone: StatusTone }> = {
  active: { icon: CircleCheck, tone: "active" },
  experimental: { icon: Clock3, tone: "info" },
  on_leave: { icon: CirclePause, tone: "paused" },
  inactive: { icon: CircleMinus, tone: "inactive" },
  cancelled: { icon: CircleX, tone: "danger" },
};

/** Status do aluno: ícone + texto (nunca só cor). */
export function StudentStatusBadge({
  status,
  className,
}: {
  status: StudentStatus;
  className?: string;
}) {
  const { icon, tone } = STYLE[status];
  return (
    <StatusPill tone={tone} icon={icon} className={className}>
      {STUDENT_STATUS_LABELS[status]}
    </StatusPill>
  );
}
