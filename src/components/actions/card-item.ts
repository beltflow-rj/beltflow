import "server-only";

import {
  actOnAlertAction,
  dismissAlertAction,
  snoozeAlertAction,
} from "@/features/actions/actions";
import {
  alertPath,
  type AlertItem,
  type MessageTemplate,
  type TemplateKind,
} from "@/lib/actions/domain";
import { contactOffer } from "@/lib/actions/messages";
import { todayIn } from "@/lib/students/domain";

import type { AlertCardItem } from "./alerts-panel";
import { alertLink, isContactKind, openedAgo, snoozeOptions, snoozeRange } from "./view";

/**
 * Monta o cartão de um aviso no servidor: a oferta de contato (contactOffer, da frente APP), o
 * link do tipo, desde quando está aberto (no fuso da academia) e as Server Actions já com o slug e
 * o id do aviso no bind. Quem vê o aviso pode agir nele (plano, tabela 6); o banco confere de novo.
 */
export function alertCardItem({
  slug,
  alert,
  templates,
  academyName,
  today,
  timeZone,
  withLink = true,
}: {
  slug: string;
  alert: AlertItem;
  templates: Record<TemplateKind, MessageTemplate>;
  academyName: string;
  today: string;
  timeZone: string;
  /** Na ficha do próprio assunto, "Ver a ficha" seria um link para a mesma página. */
  withLink?: boolean;
}): AlertCardItem {
  const contactKind = isContactKind(alert.kind);
  const link = alertLink(slug, alert);
  const sameSubjectLink = link?.label === "Ver a ficha" || link?.label === "Ver o interessado";
  return {
    alert,
    offer: contactKind ? contactOffer(alert, templates, academyName) : null,
    historyHref: alertPath(slug, alert.id),
    openedText: openedAgo(todayIn(timeZone, new Date(alert.openedAt)), today),
    actions: {
      contactKind,
      link: withLink || !sameSubjectLink ? link : null,
      act: contactKind ? actOnAlertAction.bind(null, slug, alert.id) : null,
      snooze: snoozeAlertAction.bind(null, slug, alert.id),
      dismiss: dismissAlertAction.bind(null, slug, alert.id),
      snoozeOptions: snoozeOptions(today),
      snoozeRange: snoozeRange(today),
    },
  };
}
