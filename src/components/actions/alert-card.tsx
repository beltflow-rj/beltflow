import {
  CalendarDays,
  CircleSlash,
  ClipboardList,
  MessageSquareText,
  UserRound,
} from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { InitialsAvatar } from "@/components/app/app-shell";
import { ALERT_KIND_LABELS } from "@/lib/actions/domain";
import { formatDateBR } from "@/lib/students/domain";

import { AlertActions, type AlertActionsProps } from "./alert-actions";
import type { AlertCardItem } from "./alerts-panel";
import { alertSummary, contactTargetText, subjectLabel } from "./view";

// Sem "use client": o cartão é do servidor; só as ações (AlertActions) rodam no navegador.

/** O que o cartão recebe da página além do aviso: as ações já ligadas ao aviso. */
export type AlertCardActions = Omit<AlertActionsProps, "who" | "whatsappHref" | "telHref">;

/**
 * Cartão de um aviso (celular primeiro): quem, a frase com os números, a data do fato, o último
 * contato, para quem vai a mensagem (ou por que não vai) e as ações: à mostra, só o botão
 * principal e "Registrar contato"; o resto fica no menu "Mais". `offer` é o contactOffer da frente
 * APP (o banco já escolheu aluno ou responsável legal e o consentimento).
 */
export function AlertCard({
  item,
  inSubjectPage = false,
}: {
  item: AlertCardItem;
  /**
   * Na ficha do próprio aluno ou interessado: sem repetir nome e avatar (já estão no topo da
   * ficha); o tipo do aviso vira o título.
   */
  inSubjectPage?: boolean;
}) {
  const { alert, offer, factText, lastContactText, missedRoll, actions } = item;
  const who = subjectLabel(alert);
  const target = contactTargetText(offer);
  const blocked = actions.contactKind ? (offer?.blockedText ?? null) : null;
  const meta = [
    factText,
    alert.status === "snoozed" && alert.snoozedUntil
      ? `Lembrar em ${formatDateBR(alert.snoozedUntil)}`
      : null,
  ].filter(Boolean);
  const isClass = alert.kind === "class_low_attendance";
  return (
    <li
      data-alert-id={alert.id}
      aria-label={`${ALERT_KIND_LABELS[alert.kind]}: ${who}`}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 content-start gap-4 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <div
        className={
          inSubjectPage
            ? "grid min-w-0 gap-1"
            : "grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-x-3"
        }
      >
        {inSubjectPage ? null : isClass ? (
          <span
            aria-hidden
            className="bg-brand-soft text-brand grid size-11 place-items-center rounded-full [&_svg]:size-5"
          >
            <CalendarDays />
          </span>
        ) : (
          <InitialsAvatar name={who} className="size-11" />
        )}
        <div className="grid min-w-0 gap-1">
          {inSubjectPage ? (
            <p className="text-[0.9375rem] font-bold">{ALERT_KIND_LABELS[alert.kind]}</p>
          ) : (
            <p className="truncate text-[0.9375rem] font-bold">{who}</p>
          )}
          <p className="text-sm text-pretty">{alertSummary(alert)}</p>
          {meta.length > 0 ? (
            <p className="text-muted-foreground text-xs">{meta.join(". ")}.</p>
          ) : null}
        </div>
      </div>

      {missedRoll ? (
        <div className="bg-warning-soft/70 flex items-start gap-2 rounded-xl px-3 py-2 text-sm">
          <ClipboardList className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0 text-pretty wrap-anywhere">
            {missedRoll.text}{" "}
            {missedRoll.link ? (
              <WritableOnly>
                <Link
                  href={missedRoll.link.href}
                  className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
                >
                  {missedRoll.link.label}
                </Link>
              </WritableOnly>
            ) : null}
          </p>
        </div>
      ) : null}
      {lastContactText ? (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <MessageSquareText className="mt-0.5 size-4 shrink-0" aria-hidden />
          {lastContactText}
        </p>
      ) : null}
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
    </li>
  );
}
