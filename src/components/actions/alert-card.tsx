import { CircleSlash, History, UserRound } from "lucide-react";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { formatDateBR } from "@/lib/students/domain";

import { AlertActions, type AlertActionsProps } from "./alert-actions";
import {
  ALERT_KIND_LABELS,
  type AlertView,
  alertSummary,
  blockedReasonText,
  contactTargetText,
  subjectLabel,
} from "./view";

// Sem "use client": o cartão é do servidor; só as ações (AlertActions) rodam no navegador.

/**
 * Cartão de um aviso (celular primeiro): quem, o tipo, a frase com os números, desde quando, para
 * quem vai a mensagem (ou por que não vai) e as ações. Embaixo, o histórico do aviso.
 */
export function AlertCard({
  alert,
  historyHref,
  openedText,
  showKind = false,
  actions,
}: {
  alert: AlertView;
  historyHref: string;
  /** "Aberto há 3 dias" (a página calcula no fuso da academia). */
  openedText: string;
  /** Na ficha (avisos de tipos misturados), o tipo aparece em cima do nome. */
  showKind?: boolean;
  actions: Omit<AlertActionsProps, "who">;
}) {
  const who = subjectLabel(alert);
  const target = contactTargetText(alert.contact);
  const blocked = actions.contactKind ? blockedReasonText(alert.contact) : null;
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

      <AlertActions who={who} {...actions} />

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
