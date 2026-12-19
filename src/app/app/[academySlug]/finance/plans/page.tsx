import { ArrowLeft, CalendarClock, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Beltinho } from "@/components/app/beltinho";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import { DueDayForm } from "@/components/finance/plans/due-day-form";
import { PlanList } from "@/components/finance/plans/plan-list";
import {
  DUE_DAY_HINT,
  formatActivePlanCount,
  formatDueDay,
  newPlanPath,
} from "@/components/finance/plans/plan-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateFinanceSettingsAction } from "@/features/finance/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getFinanceSettings, listPlans } from "@/lib/data/finance";
import { financePath } from "@/lib/finance/paths";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";

export const metadata: Metadata = { title: "Planos" };

function Unavailable({ children }: { children: string }) {
  return (
    <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export default async function FinancePlansPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Professor não vê dinheiro: a página não existe para ele (404, sem revelar nada).
  if (!can.seeFinance(membership.role)) notFound();
  // Dono e financeiro alteram (D-S5-5); o admin só consulta, sem nenhum controle de escrita.
  const canManage = can.manageFinance(membership.role);

  // Cada parte falha sozinha: o cabeçalho e o caminho de volta continuam na tela.
  const [plans, settings] = await Promise.all([
    loadSection(listPlans(academy.id)),
    loadSection(getFinanceSettings(academy.id)),
  ]);

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <Link
        href={financePath(academy.slug)}
        className="text-muted-foreground hover:text-foreground -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Financeiro
      </Link>

      <PageHeader
        title="Planos"
        description={
          plans.ok
            ? formatActivePlanCount(plans.value.active.length)
            : "Valores das mensalidades e dia de vencimento."
        }
        action={
          canManage ? <ActionLink href={newPlanPath(academy.slug)}>Novo plano</ActionLink> : null
        }
      />

      {canManage ? null : (
        <p className="text-muted-foreground text-sm">
          Só o dono e o financeiro criam, editam e arquivam planos e mudam o vencimento padrão.
        </p>
      )}

      <section aria-labelledby="heading-active-plans" className="grid gap-3">
        <h2 id="heading-active-plans" className="text-xl font-extrabold tracking-[-0.02em]">
          Planos ativos
        </h2>
        {!plans.ok ? (
          <Unavailable>Não foi possível carregar os planos agora. Tente de novo.</Unavailable>
        ) : plans.value.active.length === 0 ? (
          <div className="bg-card shadow-card ring-foreground/[0.06] grid justify-items-center gap-1 rounded-(--radius-card) px-6 py-10 text-center ring-1">
            <Beltinho pose="duvida" decorative className="[--beltinho-size:7rem]" />
            <p className="mt-2 font-bold">Nenhum plano ativo.</p>
            <p className="text-muted-foreground max-w-[50ch] text-sm text-pretty">
              {canManage
                ? "Crie o primeiro plano com o valor da mensalidade. Depois, ligue cada aluno a um plano na ficha dele."
                : "Quando o dono ou o financeiro criar planos, eles aparecem aqui."}
            </p>
          </div>
        ) : (
          <PlanList slug={academy.slug} plans={plans.value.active} canManage={canManage} />
        )}
      </section>

      {plans.ok && plans.value.archived.length > 0 ? (
        <section aria-labelledby="heading-archived-plans">
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center rounded-lg font-semibold">
              <h2 id="heading-archived-plans" className="text-xl font-extrabold tracking-[-0.02em]">
                Planos arquivados ({plans.value.archived.length})
              </h2>
            </summary>
            <p className="text-muted-foreground mt-1 mb-3 text-sm">
              Plano arquivado não aparece para novos alunos. As mensalidades já geradas continuam
              como estão.
            </p>
            <PlanList slug={academy.slug} plans={plans.value.archived} canManage={canManage} />
          </details>
        </section>
      ) : null}

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2 className="flex items-center gap-3 text-lg font-extrabold tracking-[-0.01em]">
              <StatIcon tone="navy">
                <CalendarClock />
              </StatIcon>
              Vencimento padrão
            </h2>
          </CardTitle>
          <CardDescription>
            Dia do mês em que as mensalidades vencem quando o plano do aluno não diz outro dia.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!settings.ok ? (
            <Unavailable>Não foi possível carregar o vencimento padrão agora.</Unavailable>
          ) : canManage ? (
            <DueDayForm
              action={updateFinanceSettingsAction.bind(null, academy.slug)}
              defaultDueDay={settings.value.defaultDueDay}
            />
          ) : (
            <div className="grid gap-1.5">
              <p className="font-semibold">{formatDueDay(settings.value.defaultDueDay)}</p>
              <p className="text-muted-foreground text-xs">{DUE_DAY_HINT}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
