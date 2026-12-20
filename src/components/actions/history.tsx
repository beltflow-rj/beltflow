import {
  BellOff,
  BellRing,
  CalendarClock,
  CheckCircle2,
  MessageSquare,
  RotateCcw,
} from "lucide-react";
import type { ReactNode } from "react";

import { formatDateBR, formatDateTimeBR } from "@/lib/students/domain";

import {
  type AlertEventKind,
  CHANNEL_LABELS,
  DISMISS_REASON_LABELS,
  labelOf,
  OUTCOME_LABELS,
} from "./view";

/** Um evento do histórico (as colunas de alert_history). */
export type AlertHistoryEvent = {
  id: string;
  kind: AlertEventKind | string;
  channel: string | null;
  outcome: string | null;
  reason: string | null;
  note: string | null;
  snoozedUntil: string | null;
  actorName: string | null;
  createdAt: string;
};

const ICONS: Record<AlertEventKind, ReactNode> = {
  opened: <BellRing />,
  action: <MessageSquare />,
  snooze: <CalendarClock />,
  dismiss: <BellOff />,
  auto_close: <CheckCircle2 />,
  reopen: <RotateCcw />,
};

/** A frase de cada evento, sem repetir o nome de quem fez (vai na linha de baixo). */
export function eventText(event: AlertHistoryEvent): string {
  switch (event.kind) {
    case "opened":
      return "Aviso aberto pelo app.";
    case "action": {
      const channel = labelOf(CHANNEL_LABELS, event.channel);
      const outcome = labelOf(OUTCOME_LABELS, event.outcome);
      return [channel ? `Contato por ${channel}` : "Contato registrado", outcome]
        .filter(Boolean)
        .join(": ")
        .concat(".");
    }
    case "snooze":
      return event.snoozedUntil
        ? `Lembrar em ${formatDateBR(event.snoozedUntil)}.`
        : "Silenciado por uns dias.";
    case "dismiss": {
      const reason = labelOf(DISMISS_REASON_LABELS, event.reason);
      return reason ? `Dispensado: ${reason}.` : "Dispensado.";
    }
    case "auto_close":
      return "Fechou sozinho: a situação mudou.";
    case "reopen":
      return "Voltou para a lista.";
    default:
      return "Registro do aviso.";
  }
}

/**
 * Histórico do aviso (plano, seção 3.5): quem abriu, cada ação, silêncio e fechamento, do mais
 * antigo ao mais novo. "O app" quando foi o sistema (actor nulo).
 */
export function AlertHistory({
  events,
  timeZone,
}: {
  events: readonly AlertHistoryEvent[];
  timeZone: string;
}) {
  if (events.length === 0) {
    return <p className="text-muted-foreground text-sm">Nada registrado ainda.</p>;
  }
  return (
    <ol className="grid gap-0">
      {events.map((event, i) => (
        <li key={event.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3">
          <div className="flex flex-col items-center">
            <span className="bg-brand-soft text-brand grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4">
              {ICONS[event.kind as AlertEventKind] ?? <MessageSquare />}
            </span>
            {i < events.length - 1 ? <span className="bg-border w-px flex-1" aria-hidden /> : null}
          </div>
          <div className="grid gap-0.5 pb-5">
            <p className="text-sm font-semibold">{eventText(event)}</p>
            {event.note ? <p className="text-sm text-pretty break-words">“{event.note}”</p> : null}
            <p className="text-muted-foreground text-xs">
              {event.actorName ?? "O app"}, {formatDateTimeBR(event.createdAt, timeZone)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
