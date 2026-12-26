import {
  BILLING_TIME_ZONE,
  describeEventReason,
  describeEventValue,
  SUBSCRIPTION_EVENT_LABELS,
} from "@/lib/billing/domain";
import type { PlatformSubscriptionEvent } from "@/lib/data/platform-billing";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: BILLING_TIME_ZONE,
});

/** A frase depois do rótulo: "de X para Y", ": Y" ou, para pagamentos e faturas, "R$ 69,90 na fatura de janeiro de 2027". */
function detail(e: PlatformSubscriptionEvent): string | null {
  const from = describeEventValue(e.kind, e.fromValue);
  const to = describeEventValue(e.kind, e.toValue);
  if (e.kind === "payment_recorded" || e.kind === "payment_voided") {
    return to && from ? `${to} na ${from}` : (to ?? from);
  }
  if (e.kind === "invoice_cancelled" || e.kind === "extra_removed") return from;
  if (e.kind === "invoice_generated") return to?.replace(/^fatura de /, "") ?? null;
  if (from && to) return `de ${from} para ${to}`;
  return to;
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
        const text = detail(e);
        // UX-M1: o código do motivo da suspensão vira o rótulo ("Falta de pagamento: …").
        const reason = describeEventReason(e.reason);
        return (
          <li
            key={e.id}
            data-event-kind={e.kind}
            className="grid gap-0.5 py-3 first:pt-0 last:pb-0"
          >
            <p className="text-sm font-bold">
              {SUBSCRIPTION_EVENT_LABELS[e.kind]}
              {text ? <span className="font-semibold">: {text}</span> : null}
            </p>
            {reason ? <p className="text-sm text-pretty break-words">Motivo: {reason}</p> : null}
            <p className="text-muted-foreground text-xs">
              {e.actorName}, {dateTime.format(new Date(e.createdAt))}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
