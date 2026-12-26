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
import type { MissedRoll } from "@/lib/data/attendance";
import { todayIn } from "@/lib/students/domain";

import type { AlertCardItem } from "./alerts-panel";
import {
  alertLink,
  factText,
  isContactKind,
  lastContactText,
  missedRollWarning,
  snoozeOptions,
  snoozeRange,
} from "./view";

/**
 * Monta o cartão de um aviso no servidor: a oferta de contato (contactOffer, da frente APP), o
 * link do tipo, a data do fato (no fuso da academia) e as Server Actions já com o slug e o id do
 * aviso no bind. Quem vê o aviso pode agir nele (plano, tabela 6); o banco confere de novo.
 */
export function alertCardItem({
  slug,
  alert,
  templates,
  academyName,
  today,
  timeZone,
  withLink = true,
  withHistory = true,
  missedRolls = [],
}: {
  slug: string;
  alert: AlertItem;
  templates: Record<TemplateKind, MessageTemplate>;
  academyName: string;
  today: string;
  timeZone: string;
  /** Na ficha do próprio assunto, "Ver a ficha" seria um link para a mesma página. */
  withLink?: boolean;
  /** Na própria página do aviso, o "Histórico" do menu seria um link para ela mesma. */
  withHistory?: boolean;
  /** As aulas da turma do aluno sem chamada no período do aviso (missedRollsOfAlerts). */
  missedRolls?: readonly MissedRoll[];
}): AlertCardItem {
  const contactKind = isContactKind(alert.kind);
  const link = alertLink(slug, alert);
  const sameSubjectLink = link?.label === "Ver a ficha" || link?.label === "Ver o interessado";
  const hours = alert.details.hours;
  // O pedido do interessado: a data do fato do banco ou, sem ela, as horas desde o pedido.
  const requestedOn =
    alert.kind !== "lead_unattended"
      ? null
      : (alert.factOn ??
        (hours != null ? todayIn(timeZone, new Date(Date.now() - hours * 3_600_000)) : null));
  const last = alert.lastAction ?? null;
  return {
    alert,
    offer: contactKind ? contactOffer(alert, templates, academyName) : null,
    factText: factText(alert, {
      openedOn: todayIn(timeZone, new Date(alert.openedAt)),
      today,
      requestedOn,
    }),
    missedRoll: missedRollWarning(slug, alert, missedRolls),
    lastContactText: last
      ? lastContactText(last, todayIn(timeZone, new Date(last.at)), today)
      : null,
    actions: {
      alertId: alert.id,
      historyHref: withHistory ? alertPath(slug, alert.id) : null,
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
