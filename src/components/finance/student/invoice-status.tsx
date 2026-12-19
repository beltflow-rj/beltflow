import { CircleAlert, CircleCheck, CircleDashed, CircleSlash, Clock3 } from "lucide-react";

import { INVOICE_STATUS_LABELS, type InvoiceDisplayStatus } from "@/lib/finance/domain";
import { cn } from "@/lib/utils";

const STYLE: Record<InvoiceDisplayStatus, { icon: typeof CircleCheck; tone: string }> = {
  open: { icon: Clock3, tone: "text-info" },
  partial: { icon: CircleDashed, tone: "text-warning" },
  paid: { icon: CircleCheck, tone: "text-success" },
  overdue: { icon: CircleAlert, tone: "text-destructive" },
  cancelled: { icon: CircleSlash, tone: "text-muted-foreground" },
};

/** Situação da mensalidade: ícone + texto (nunca só cor), no padrão do status do aluno. */
export function InvoiceStatusBadge({
  status,
  className,
}: {
  status: InvoiceDisplayStatus;
  className?: string;
}) {
  const { icon: Icon, tone } = STYLE[status];
  return (
    <span
      className={cn(
        "bg-muted inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground">{INVOICE_STATUS_LABELS[status]}</span>
    </span>
  );
}
