import { CircleSlash, History, UserRound } from "lucide-react";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { ALERT_KIND_LABELS, type AlertItem } from "@/lib/actions/domain";
import type { ContactOffer } from "@/lib/actions/messages";
import { formatDateBR } from "@/lib/students/domain";

import { AlertActions, type AlertActionsProps } from "./alert-actions";
import { alertSummary, contactTargetText, subjectLabel } from "./view";

// Sem "use client": o cartão é do servidor; só as ações (AlertActions) rodam no navegador.

/** O que o cartão recebe da página além do aviso: as ações já ligadas ao aviso. */
export type AlertCardActions = Omit<AlertActionsProps, "who" | "whatsappHref" | "telHref">;

/**
 * Cartão de um aviso (celular primeiro): quem, a frase com os números, desde quando, para quem vai
 * a mensagem (ou por que não vai) e as ações. Embaixo, o histórico do aviso. `offer` é o
 * contactOffer da frente APP (o banco já escolheu aluno ou responsável legal e o consentimento).
 */
export function AlertCard({
  alert,
  offer,
  historyHref,
  openedText,
  showKind = false,
  actions,
}: {
  alert: AlertItem;
  offer: ContactOffer | null;
  historyHref: string;
  /** "Aberto há 3 dias" (a página calcula no fuso da academia). */
  openedText: string;
  /** Na ficha (avisos de tipos misturados), o tipo aparece em cima do nome. */
  showKind?: boolean;
  actions: AlertCardActions;
}) {
  const who = subjectLabel(alert);
  const target = contactTargetText(offer);
  const blocked = actions.contactKind ? (offer?.blockedText ?? null) : null;
  return (
    <li
      data-alert-id={alert.id}
      aria-label={`${ALERT_KIND_LABELS[alert.kind]}: ${who}`}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-4 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-x-3">
        <InitialsAvatar name={who} className="size-11" />
        <div className="grid min-w-0 gap-1">
          {showKind ? (
            <p className="text-action-ink text-xs font-bold">{ALERT_KIND_LABELS[alert.kind]}</p>
          ) : null}
          <p className="truncate text-[0.9375rem] font-bold">{who}</p>
          <p className="text-sm text-pretty">{alertSummary(alert)}</p>
          <p className="text-muted-foreground text-xs">
            {openedText}
            {alert.status === "snoozed" && alert.snoozedUntil
              ? `. Lembrar em ${formatDateBR(alert.snoozedUntil)}`
              : null}
            .
          </p>
        </div>
      </div>

      {target ? (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden />
          {target}
        </p>
      ) : null}
      {blocked ? (
        <p className="bg-warning-soft/70 flex items-start gap-2 rounded-xl px-3 py-2 text-sm">
          <CircleSlash className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          {blocked}
        </p>
      ) : null}

      <AlertActions
        who={who}
        whatsappHref={offer?.whatsappHref ?? null}
        telHref={offer?.telHref ?? null}
        {...actions}
      />

      <Link
        href={historyHref}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <History className="size-4" aria-hidden />
        Ver o histórico<span className="sr-only"> do aviso de {who}</span>
      </Link>
    </li>
  );
}
