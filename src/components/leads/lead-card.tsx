import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";

import { LeadContactLinks } from "./contact-links";
import { QuickContactForm } from "./contact-form";
import { LeadStagePill } from "./stage-pill";
import type { FormAction, LeadCardData } from "./types";
import { isOpenStage, LEAD_SOURCE_LABELS, nextAction, participantLine, timeAgo } from "./view";

/** Nome do interessado, ou o aviso de que os dados saíram (prazo de guarda). */
export function leadDisplayName(lead: { fullName: string | null }): string {
  return lead.fullName ?? "Dados apagados";
}

/**
 * Cartão do interessado na lista (celular primeiro): avatar, nome (leva à ficha), etapa, para quem
 * é a aula e a idade, há quanto tempo chegou e a próxima ação; embaixo, "Ligar", "Abrir WhatsApp" e
 * "Registrar contato" (dois toques, sem sair da lista). `contactAction` só para quem trabalha os
 * interessados; sem ela, o cartão é só leitura.
 */
export function LeadCard({
  lead,
  href,
  today,
  now,
  contactAction,
}: {
  lead: LeadCardData;
  href: string;
  today: string;
  now: Date;
  contactAction?: FormAction;
}) {
  const name = leadDisplayName(lead);
  const who = participantLine(lead);
  const next = nextAction(lead, today);
  const open = isOpenStage(lead.stage);
  return (
    <li className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-2xl p-4 ring-1 sm:p-5">
      <Link
        href={href}
        className="group/lead focus-visible:ring-ring/50 -m-2 grid grid-cols-[2.75rem_minmax(0,1fr)_1.25rem] items-center gap-x-3 rounded-xl p-2 outline-none focus-visible:ring-3"
      >
        <InitialsAvatar name={name} className="size-11" />
        <span className="grid min-w-0 gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[0.9375rem] font-bold group-hover/lead:underline">
              {name}
            </span>
            <LeadStagePill stage={lead.stage} />
          </span>
          <span className="text-muted-foreground text-sm">
            {[who, `${LEAD_SOURCE_LABELS[lead.source]}, ${timeAgo(lead.createdAt, now)}`]
              .filter(Boolean)
              .join(". ")}
          </span>
        </span>
        <ChevronRight
          className="text-muted-foreground size-5 justify-self-end transition-transform duration-150 group-hover/lead:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
        <LinkPending />
      </Link>

      {next ? (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ArrowRight className="text-action-ink size-4 shrink-0" aria-hidden />
          <span>
            <span className="sr-only">Próxima ação: </span>
            {next}
            {lead.stage === "trial_scheduled" && lead.trialClassName
              ? `, ${lead.trialClassName}`
              : ""}
          </span>
        </p>
      ) : null}

      {open && (lead.phone || contactAction) ? (
        // No celular, "Ligar", "WhatsApp" e "Registrar" cabem numa linha (formas curtas).
        <div className="flex flex-wrap items-start gap-2 max-sm:gap-1.5">
          <LeadContactLinks phone={lead.phone} who={name} compact />
          {contactAction ? <QuickContactForm action={contactAction} who={name} compact /> : null}
        </div>
      ) : null}
    </li>
  );
}
