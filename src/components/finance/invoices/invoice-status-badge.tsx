import { Ban, CircleAlert, CircleCheck, CircleDashed, Clock3 } from "lucide-react";

import { INVOICE_STATUS_LABELS, type InvoiceDisplayStatus } from "@/lib/finance/domain";
import { cn } from "@/lib/utils";

// Único selo de situação da mensalidade: a tela Financeiro e a seção Mensalidades da ficha usam
// este mesmo componente, para o mesmo estado ter sempre o mesmo ícone e o mesmo texto.
const STYLE: Record<InvoiceDisplayStatus, { icon: typeof CircleCheck; className: string }> = {
  open: { icon: Clock3, className: "bg-info-soft text-info" },
  partial: { icon: CircleDashed, className: "bg-warning-soft text-warning" },
  paid: { icon: CircleCheck, className: "bg-success-soft text-success" },
  // Ban: o mesmo ícone do botão "Cancelar mensalidade" e da aula cancelada.
  cancelled: { icon: Ban, className: "bg-muted text-muted-foreground" },
  overdue: { icon: CircleAlert, className: "bg-destructive/10 text-destructive" },
};

/**
 * Situação da mensalidade: ícone + texto (nunca só cor), num fundo suave do tom (design v2). O texto
 * fica na cor do texto (contraste AA garantido); o ícone e o fundo levam o tom. "Vencida" é
 * calculada no fuso da academia.
 */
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
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground">{INVOICE_STATUS_LABELS[status]}</span>
    </span>
  );
}
