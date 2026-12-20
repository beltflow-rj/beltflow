import { Ban, CircleAlert, CircleCheck, CircleDashed, Clock3, type LucideIcon } from "lucide-react";

import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { INVOICE_STATUS_LABELS, type InvoiceDisplayStatus } from "@/lib/finance/domain";

// Único selo de situação da mensalidade: a tela Financeiro e a seção Mensalidades da ficha usam
// este mesmo componente, para o mesmo estado ter sempre o mesmo ícone e o mesmo texto.
const STYLE: Record<InvoiceDisplayStatus, { icon: LucideIcon; tone: StatusTone }> = {
  open: { icon: Clock3, tone: "info" },
  partial: { icon: CircleDashed, tone: "paused" },
  paid: { icon: CircleCheck, tone: "active" },
  // Ban: o mesmo ícone do botão "Cancelar mensalidade" e da aula cancelada.
  cancelled: { icon: Ban, tone: "inactive" },
  overdue: { icon: CircleAlert, tone: "danger" },
};

/**
 * Situação da mensalidade: ícone + texto (nunca só cor), na pílula de situação do design v2
 * (StatusPill). "Vencida" é calculada no fuso da academia.
 */
export function InvoiceStatusBadge({
  status,
  className,
}: {
  status: InvoiceDisplayStatus;
  className?: string;
}) {
  const { icon, tone } = STYLE[status];
  return (
    <StatusPill tone={tone} icon={icon} className={className}>
      {INVOICE_STATUS_LABELS[status]}
    </StatusPill>
  );
}
