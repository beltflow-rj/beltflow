import { ArrowLeft, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AlertCard } from "@/components/actions/alert-card";
import { alertCardItem } from "@/components/actions/card-item";
import { AlertHistory } from "@/components/actions/history";
import { subjectLabel } from "@/components/actions/view";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ALERT_KIND_LABELS, ALERT_STATUS_LABELS, actionsPath } from "@/lib/actions/domain";
import { requireAcademy } from "@/lib/data/academies";
import { alertHistory, getAlert, getMessageTemplates } from "@/lib/data/actions";
import { missedRollsOfAlerts } from "@/lib/data/alert-missed-rolls";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Histórico do aviso" };

/**
 * Página do aviso (plano 3.5, A5): o histórico completo (quem abriu, cada ação, silêncio e
 * fechamento, com a evidência) e o aviso em aberto com as ações. No celular o histórico vem antes e
 * o registro de contato fica recolhido; no computador, o aviso à esquerda e o histórico à direita. Aviso fechado: só o histórico. Aviso de outra academia ou que o papel não vê: 404,
 * sem dizer qual (alert_history responde `not_found`).
 */
export default async function AlertPage({
  params,
}: PageProps<"/app/[academySlug]/actions/[alertId]">) {
  const { academySlug, alertId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.seeActions(membership.role)) notFound();
  const id = uuidSchema.safeParse(alertId);
  if (!id.success) notFound();

  const [history, alert, settings, templates] = await Promise.all([
    alertHistory(academy.id, id.data),
    getAlert(academy.id, id.data),
    getAcademySettings(academy.id),
    getMessageTemplates(academy.id),
  ]);
  if (history === null) notFound();

  const timeZone = settings.timezone;
  const today = todayIn(timeZone);
  const missed = alert
    ? await loadSection(missedRollsOfAlerts(academy.id, [alert], today, { role: membership.role }))
    : null;
  const item = alert
    ? alertCardItem({
        slug: academy.slug,
        alert,
        templates,
        academyName: academy.name,
        today,
        timeZone,
        withHistory: false,
        missedRolls: missed?.ok ? missed.value.get(alert.id) : undefined,
        canPlanAbsence: can.managePlannedAbsence(membership.role),
      })
    : null;
  const back = actionsPath(academy.slug);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={back}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Ações
      </Link>

      <PageHeader
        title={
          alert ? `${ALERT_KIND_LABELS[alert.kind]}: ${subjectLabel(alert)}` : "Histórico do aviso"
        }
        description={
          alert
            ? `Situação: ${ALERT_STATUS_LABELS[alert.status]}.`
            : "Este aviso já foi fechado. O histórico fica guardado por 13 meses."
        }
      />

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-8">
        {/* No celular, o histórico primeiro (a ordem do código é a da leitura). */}
        <SectionCard
          id="historico"
          title="Histórico"
          icon={<History />}
          description="Sinal, ação, quem fez, quando, resultado e como fechou."
          className={item ? "lg:col-start-2 lg:row-start-1" : "lg:col-span-2"}
        >
          <AlertHistory events={history} timeZone={timeZone} />
        </SectionCard>

        {item ? (
          <ul className="grid lg:col-start-1 lg:row-start-1">
            <AlertCard item={item} />
          </ul>
        ) : null}
      </div>
    </div>
  );
}
