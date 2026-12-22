import { Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { MetricCard } from "@/components/results/metric-card";
import { MonthNav } from "@/components/results/month-nav";
import {
  addMonths,
  baselineFor,
  monthOf,
  monthTitle,
  parseMonth,
  resultRowsPath,
  resultsMonthPath,
} from "@/components/results/view";
import { actionsSettingsPath } from "@/lib/actions/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getAlertSettings } from "@/lib/data/actions";
import { getResults } from "@/lib/data/results";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Resultados" };

/**
 * Resultados (Sprint 08a, plano 3.7): os indicadores do OaaS mês a mês, só dono e admin. Cada
 * número vem de uma função SQL testada (academy_results) e mostra a definição, o período, o
 * denominador e a fonte; "Ver os registros" abre a lista exata que o forma. Com a data em que a
 * academia começou a usar o BeltFlow, o número do mês anterior fica ao lado (a linha de base). Nada de comparar com
 * academias de fora, e nenhum número diz que a ação causou o resultado.
 */
export default async function ResultsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/results">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.seeResults(role)) notFound();

  const [{ timezone }, alertSettings] = await Promise.all([
    getAcademySettings(academy.id),
    getAlertSettings(academy.id),
  ]);
  const today = todayIn(timezone);
  const current = monthOf(today);
  const oldest = addMonths(current, -60);
  const month = parseMonth(sp.month, today);
  const baseline = baselineFor(alertSettings.pilotStartedOn, month);

  const [results, baselineResults] = await Promise.all([
    getResults(academy.id, month),
    baseline.kind === "compare" ? getResults(academy.id, baseline.baselineMonth) : null,
  ]);
  const hrefFor = (m: string) => resultsMonthPath(academy.slug, m);

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Resultados"
        description="Os números da academia no mês. Cada um mostra como é calculado e abre os registros que o formam."
      />

      <MonthNav month={month} current={current} oldest={oldest} hrefFor={hrefFor} />
      {month === current ? (
        <p className="text-muted-foreground -mt-3 text-center text-sm lg:-mt-5">
          Mês em andamento: os números mudam até o último dia.
        </p>
      ) : null}

      {baseline.kind === "none" ? (
        <p className="bg-info-soft/70 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm text-pretty">
          <Flag className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Sem a data em que a academia começou a usar o BeltFlow, a página não mostra o antes e o
            depois.{" "}
            {can.configureActions(role) ? (
              <Link
                href={actionsSettingsPath(academy.slug)}
                className="text-action-ink inline-flex min-h-11 items-center font-bold underline underline-offset-4"
              >
                Marcar a data
              </Link>
            ) : (
              "O dono marca em Configurações, Ações."
            )}
          </span>
        </p>
      ) : (
        <p className="bg-info-soft/70 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm text-pretty">
          <Flag className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            A academia usa o BeltFlow desde{" "}
            {monthTitle(baseline.pilotMonth).toLocaleLowerCase("pt-BR")}.{" "}
            {baseline.kind === "compare"
              ? `Ao lado de cada número está o de ${monthTitle(baseline.baselineMonth).toLocaleLowerCase("pt-BR")}, antes do BeltFlow.`
              : "Este mês é de antes do BeltFlow: serve de comparação para os meses seguintes."}
          </span>
        </p>
      )}

      {results.length === 0 ? (
        <p role="status" className="text-muted-foreground text-sm">
          Nenhum número para este mês ainda.
        </p>
      ) : (
        <section aria-label={`Indicadores de ${monthTitle(month)}`} className="grid gap-4">
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {results.map((result) => (
              <MetricCard
                key={result.metric}
                result={result}
                rowsHref={resultRowsPath(academy.slug, result.metric, month)}
                inProgress={month === current}
                beforeStart={baseline.kind === "before"}
                baseline={
                  baseline.kind === "compare"
                    ? {
                        month: baseline.baselineMonth,
                        result: baselineResults?.find((r) => r.metric === result.metric) ?? null,
                      }
                    : null
                }
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
