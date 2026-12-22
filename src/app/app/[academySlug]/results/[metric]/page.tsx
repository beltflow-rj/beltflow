import { ArrowLeft, ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ProofList } from "@/components/results/proof-list";
import { ProofPager } from "@/components/results/proof-pager";
import {
  baselineFor,
  countRows,
  monthOf,
  monthSummary,
  monthTitle,
  parseMonth,
  parsePage,
  proofPageRows,
  proofPages,
  proofTotals,
  resultRowsPath,
  resultsMonthPath,
  windowText,
} from "@/components/results/view";
import { formatCount, isResultMetric, METRIC_INFO } from "@/lib/actions/metrics";
import { requireAcademy } from "@/lib/data/academies";
import { getAlertSettings } from "@/lib/data/actions";
import { getResultRows, getResults } from "@/lib/data/results";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Registros do indicador" };

/**
 * "Ver os registros" (plano 3.7, A8): a lista exata que forma um indicador do mês, para qualquer
 * um conferir. São os registros do denominador; os do numerador vêm marcados. A contagem no topo
 * tem de bater com o número do cartão (o banco usa a mesma regra nas duas funções). A lista abre em
 * páginas (`?page=N`), mas a contagem e o total são sempre do mês inteiro.
 */
export default async function ResultRowsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/results/[metric]">) {
  const { academySlug, metric } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.seeResults(membership.role)) notFound();
  if (!isResultMetric(metric)) notFound();

  const [{ timezone }, { pilotStartedOn }] = await Promise.all([
    getAcademySettings(academy.id),
    getAlertSettings(academy.id),
  ]);
  const today = todayIn(timezone);
  const month = parseMonth(sp.month, today);
  const inProgress = month === monthOf(today);
  const page = parsePage(sp.page);
  const [results, rows] = await Promise.all([
    getResults(academy.id, month),
    getResultRows(academy.id, month, metric),
  ]);
  const hrefFor = (n: number) => resultRowsPath(academy.slug, metric, month, n);
  // Página além da última (link antigo ou URL digitada): a última que existe, como na lista de alunos.
  const pages = proofPages(rows.length);
  if (page > pages) redirect(hrefFor(pages));
  const result = results.find((r) => r.metric === metric) ?? null;
  const info = METRIC_INFO[metric];
  // "Em observação" (ação com menos de 14 dias) ainda não entra na conta: a contagem do topo bate
  // com o denominador do cartão.
  const totals = proofTotals(rows);
  const back = resultsMonthPath(academy.slug, month);
  const beforeStart = baselineFor(pilotStartedOn, month).kind === "before";
  const summary = monthSummary(month, result, beforeStart);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={back}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Resultados de {monthTitle(month).toLocaleLowerCase("pt-BR")}
      </Link>

      <PageHeader
        title={info.label}
        description={inProgress ? `${summary} Mês em andamento.` : summary}
      />

      <SectionCard
        title="Os registros"
        icon={<ListChecks />}
        description={
          totals.counted === 0
            ? rows.length === 0
              ? "Nenhum registro no mês."
              : "Nenhum registro fechado no mês: todos ainda em observação."
            : `${countRows(totals.counted)}, ${formatCount(totals.inNumerator)} em “${info.numeratorLabel}”.`
        }
        contentClassName="grid gap-4"
      >
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="grid gap-0.5">
            <dt className="font-semibold">Como é calculado</dt>
            <dd className="text-muted-foreground text-pretty">{info.definition}</dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="font-semibold">Período</dt>
            <dd className="text-muted-foreground">
              {result
                ? `${windowText(result.windowStart, result.windowEnd)}${inProgress ? " (mês em andamento)" : ""}. `
                : null}
              {info.window}
            </dd>
          </div>
        </dl>
        {info.causalNote ? (
          <p className="text-muted-foreground text-sm text-pretty">{info.causalNote}</p>
        ) : null}
        {rows.length > 0 ? (
          <ProofList
            rows={proofPageRows(rows, page)}
            totals={totals}
            paged={pages > 1}
            metric={metric}
            numeratorLabel={info.numeratorLabel}
            academyBase={`/app/${academy.slug}`}
          />
        ) : null}
        <ProofPager page={page} pages={pages} hrefFor={hrefFor} />
      </SectionCard>
    </div>
  );
}
