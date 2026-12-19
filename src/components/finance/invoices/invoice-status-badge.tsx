import { CircleAlert, CircleCheck, CircleDashed, CircleDot, CircleX } from "lucide-react";

import { INVOICE_STATUS_LABELS, type InvoiceDisplayStatus } from "@/lib/finance/domain";
import { cn } from "@/lib/utils";

const STYLE: Record<InvoiceDisplayStatus, { icon: typeof CircleCheck; className: string }> = {
  open: { icon: CircleDot, className: "text-info" },
  partial: { icon: CircleDashed, className: "text-warning" },
  paid: { icon: CircleCheck, className: "text-success" },
  cancelled: { icon: CircleX, className: "text-muted-foreground" },
  overdue: { icon: CircleAlert, className: "text-destructive" },
};

/** Situação da mensalidade: ícone + texto (nunca só cor). "Vencida" é calculada no fuso da academia. */
export function InvoiceStatusBadge({
  status,
  className,
}: {
  status: InvoiceDisplayStatus;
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
      <span className="text-foreground">{INVOICE_STATUS_LABELS[status]}</span>
    </span>
  );
}
