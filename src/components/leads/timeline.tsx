import {
  CalendarCheck,
  Globe,
  MessageCircle,
  MoveRight,
  StickyNote,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import type { LeadEventData } from "./types";
import {
  eventTitle,
  type LeadEventKind,
  type LeadSource,
  originTitle,
  outcomeLabel,
  siteRequestLine,
} from "./view";

const KIND_ICON: Record<LeadEventKind, LucideIcon> = {
  stage_change: MoveRight,
  contact_attempt: MessageCircle,
  trial_scheduled: CalendarCheck,
  site_request: Globe,
  note: StickyNote,
};

const whenFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });

type Item = {
  key: string;
  icon: LucideIcon;
  title: string;
  lines: string[];
  note: string | null;
  meta: string;
};

/**
 * Linha do tempo do interessado, do mais novo para o mais antigo: o que aconteceu, quem fez (ou
 * "Pelo site") e quando, no fuso da academia. O último item (o mais antigo) é a chegada: "Pedido
 * pelo site" ou "Cadastrado na recepção", com a data de criação (só apresentação, não é evento do
 * banco). O novo pedido pelo site mostra os campos não pessoais do pedido (para quem, idade,
 * turma, período). A mensagem e as notas aparecem como texto puro (o React escapa).
 */
export function LeadTimeline({
  events,
  timeZone,
  origin,
}: {
  events: LeadEventData[];
  timeZone: string;
  /** Como e quando o interessado chegou (o primeiro item da história). */
  origin?: { source: LeadSource; createdAt: string };
}) {
  const fmt = whenFormatter(timeZone);
  const items: Item[] = events.map((e) => {
    const outcome = e.kind === "contact_attempt" ? outcomeLabel(e.outcome) : null;
    const request = e.kind === "site_request" ? siteRequestLine(e.request) : null;
    return {
      key: e.id,
      icon: KIND_ICON[e.kind],
      title: `${eventTitle(e)}${e.trialClassName && e.kind === "trial_scheduled" ? `, ${e.trialClassName}` : ""}`,
      lines: [outcome, request].filter((line): line is string => Boolean(line)),
      note: e.note,
      meta: `${e.actorName ?? "Pelo site"}, ${fmt.format(new Date(e.createdAt))}`,
    };
  });
  if (origin) {
    items.push({
      key: "origin",
      icon: origin.source === "site" ? Globe : UserPlus,
      title: originTitle(origin.source),
      lines: [],
      note: null,
      meta: fmt.format(new Date(origin.createdAt)),
    });
  }
  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm">Nada registrado ainda.</p>;
  }
  return (
    <ol className="grid gap-0">
      {items.map((e, i) => {
        const Icon = e.icon;
        return (
          <li
            key={e.key}
            className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0"
          >
            {/* O fio que liga um evento ao próximo (só desenho). */}
            {i < items.length - 1 ? (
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
              <p className="text-[0.9375rem] font-bold">{e.title}</p>
              {e.lines.map((line) => (
                <p key={line} className="text-sm">
                  {line}
                </p>
              ))}
              {e.note ? (
                <p className="bg-muted/60 rounded-xl px-3 py-2 text-sm break-words whitespace-pre-line">
                  {e.note}
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs tabular-nums">{e.meta}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
