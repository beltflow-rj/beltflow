import { CircleAlert, Clock3, Plane, ShieldOff } from "lucide-react";

import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import {
  type BillingTone,
  billingToday,
  type PlatformInvoiceStatus,
  platformInvoiceLabel,
  platformInvoiceTone,
  SUBSCRIPTION_STATUS_LABELS,
  type SubscriptionStatus,
  subscriptionStatusTone,
} from "@/lib/billing/domain";

/** O tom da cobrança (domain.ts) na pílula do app (status-pill.tsx). */
const PILL_TONE: Record<BillingTone, StatusTone> = {
  neutral: "inactive",
  info: "info",
  success: "active",
  warning: "paused",
  danger: "danger",
};

/** Situação da assinatura em pílula: ícone, fundo suave e o nome ("Em teste", "Atrasada"). */
export function SubscriptionStatusPill({ status }: { status: SubscriptionStatus }) {
  const icon =
    status === "pilot"
      ? Plane
      : status === "trial"
        ? Clock3
        : status === "past_due"
          ? CircleAlert
          : status === "suspended"
            ? ShieldOff
            : undefined;
  return (
    <StatusPill tone={PILL_TONE[subscriptionStatusTone(status)]} icon={icon}>
      {SUBSCRIPTION_STATUS_LABELS[status]}
    </StatusPill>
  );
}

/** Situação da fatura em pílula: "Em aberto", "Paga em parte", "Paga", "Cancelada" ou "Vencida". */
export function InvoiceStatusPill({
  status,
  dueOn,
  today = billingToday(),
}: {
  status: PlatformInvoiceStatus;
  dueOn: string;
  today?: string;
}) {
  return (
    <StatusPill tone={PILL_TONE[platformInvoiceTone(status, dueOn, today)]}>
      {platformInvoiceLabel(status, dueOn, today)}
    </StatusPill>
  );
}
