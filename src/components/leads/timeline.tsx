import {
  CalendarCheck,
  Globe,
  MessageCircle,
  MoveRight,
  StickyNote,
  type LucideIcon,
} from "lucide-react";

import type { LeadEventData } from "./types";
import { eventTitle, type LeadEventKind, outcomeLabel } from "./view";

const KIND_ICON: Record<LeadEventKind, LucideIcon> = {
  stage_change: MoveRight,
  contact_attempt: MessageCircle,
  trial_scheduled: CalendarCheck,
  site_request: Globe,
  note: StickyNote,
};

const whenFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });

/**
 * Linha do tempo do interessado, do mais novo para o mais antigo: o que aconteceu, quem fez (ou
 * "Pelo site") e quando, no fuso da academia. A mensagem de um novo pedido pelo site e as notas
 * aparecem como texto puro (o React escapa).
 */
export function LeadTimeline({ events, timeZone }: { events: LeadEventData[]; timeZone: string }) {
  if (events.length === 0) {
    return <p className="text-muted-foreground text-sm">Nada registrado ainda.</p>;
  }
  const fmt = whenFormatter(timeZone);
  return (
    <ol className="grid gap-0">
      {events.map((e, i) => {
        const Icon = KIND_ICON[e.kind];
        const outcome = e.kind === "contact_attempt" ? outcomeLabel(e.outcome) : null;
        return (
          <li
            key={e.id}
            className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0"
          >
            {/* O fio que liga um evento ao próximo (só desenho). */}
            {i < events.length - 1 ? (
              <span
                aria-hidden
                className="bg-border absolute top-9 bottom-0 left-[1.0625rem] w-px"
              />
            ) : null}
            <span
              aria-hidden
              className="bg-brand-soft text-brand grid size-9 place-items-center rounded-full"
            >
              <Icon className="size-4" />
            </span>
            <div className="grid min-w-0 gap-1 pt-1.5">
              <p className="text-[0.9375rem] font-bold">
                {eventTitle(e)}
                {e.trialClassName && e.kind === "trial_scheduled" ? `, ${e.trialClassName}` : ""}
              </p>
              {outcome ? <p className="text-sm">{outcome}</p> : null}
              {e.note ? (
                <p className="bg-muted/60 rounded-xl px-3 py-2 text-sm break-words whitespace-pre-line">
                  {e.note}
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs tabular-nums">
                {e.actorName ?? "Pelo site"}, {fmt.format(new Date(e.createdAt))}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
