import {
  BILLING_TIME_ZONE,
  formatBillingDate,
  formatPeriod,
  isPeriod,
  isSubscriptionStatus,
  SUBSCRIPTION_EVENT_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
} from "@/lib/billing/domain";
import type { PlatformSubscriptionEvent } from "@/lib/data/platform-billing";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: BILLING_TIME_ZONE,
});

/** O valor de antes ou de depois em texto de gente: situação, competência, data ou o texto do banco. */
function readable(value: string | null, kind: PlatformSubscriptionEvent["kind"]): string | null {
  if (value === null || value === "") return null;
  if (isSubscriptionStatus(value)) return SUBSCRIPTION_STATUS_LABELS[value];
  // Nas faturas, a data AAAA-MM-01 é a competência ("março de 2027").
  if (kind.startsWith("invoice_") && isPeriod(value)) return formatPeriod(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatBillingDate(value);
  return value;
}

/**
 * Histórico imutável da assinatura (platform_subscription_events): o que mudou, de quê para quê,
 * o motivo, quem fez ("Equipe BeltFlow") e quando. Mais novo primeiro.
 */
export function EventList({ events }: { events: readonly PlatformSubscriptionEvent[] }) {
  if (events.length === 0) {
    return <p className="text-muted-foreground text-sm">Nenhuma mudança registrada ainda.</p>;
  }
  return (
    <ol className="divide-border/70 grid divide-y" aria-label="Mudanças da assinatura">
      {events.map((e) => {
        const from = readable(e.fromValue, e.kind);
        const to = readable(e.toValue, e.kind);
        return (
          <li
            key={e.id}
            data-event-kind={e.kind}
            className="grid gap-0.5 py-3 first:pt-0 last:pb-0"
          >
            <p className="text-sm font-bold">
              {SUBSCRIPTION_EVENT_LABELS[e.kind]}
              {from && to ? (
                <span className="font-semibold">
                  : de {from} para {to}
                </span>
              ) : to ? (
                <span className="font-semibold">: {to}</span>
              ) : null}
            </p>
            {e.reason ? (
              <p className="text-sm text-pretty break-words">Motivo: {e.reason}</p>
            ) : null}
            <p className="text-muted-foreground text-xs">
              {e.actorName}, {dateTime.format(new Date(e.createdAt))}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
