import {
  Activity,
  ArrowUpRight,
  Award,
  BadgeDollarSign,
  CalendarCheck,
  ChevronDown,
  Info,
  RotateCcw,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LinkPending } from "@/components/app/link-pending";
import { StatIcon, type StatTone } from "@/components/app/stat-card";
import { Card } from "@/components/ui/card";
import {
  formatMetricDetail,
  formatMetricValue,
  METRIC_INFO,
  type MetricResult,
  type ResultMetric,
} from "@/lib/actions/metrics";
import { REPORTED_LABEL, type ReportedValue } from "@/lib/actions/reported-baseline";

import { hasMetricValue, hasValueBeforeStart, monthTitle, windowText } from "./view";

const ICONS: Record<ResultMetric, { icon: ReactNode; tone: StatTone }> = {
  attendance_rate: { icon: <CalendarCheck />, tone: "green" },
  delinquency_rate: { icon: <Wallet />, tone: "orange" },
  lead_conversion: { icon: <UserPlus />, tone: "navy" },
  retention: { icon: <Users />, tone: "navy" },
  reengagement: { icon: <RotateCcw />, tone: "purple" },
  paid_after_reminder: { icon: <BadgeDollarSign />, tone: "green" },
  graduations: { icon: <Award />, tone: "purple" },
  new_enrollments: { icon: <Activity />, tone: "amber" },
};

/**
 * Um indicador da página Resultados (plano 3.7): o número, a linha com o denominador, e logo
 * embaixo a definição, a janela e a fonte. No computador ficam à vista; no celular, num bloco
 * "Como é calculado" que abre e fecha (o cartão não vira uma página de texto). Com a linha de base,
 * o mesmo número do mês de antes do BeltFlow ao lado. Nos meses de antes, ao lado ou aberto, o
 * indicador sem registro diz "sem dados", nunca zero. "Ver os registros" abre a lista exata que forma
 * o número. O que a academia informou (`reported`, Sprint 12) vai em linha própria, com esse rótulo: nunca toma o
 * lugar do medido; só dispensa o "sem dados". Nenhuma cor diz "melhorou": a comparação é só lado a lado.
 */
export function MetricCard({
  result,
  baseline,
  rowsHref,
  inProgress = false,
  beforeStart = false,
  reported = null,
}: {
  /** `dataPurged`: os avisos do mês já passaram da guarda de 13 meses (getResults). */
  result: MetricResult & { dataPurged?: boolean };
  /** O mês de hoje: a janela vai até hoje e o número ainda muda. */
  inProgress?: boolean;
  /** O mês aberto é de antes do BeltFlow (baselineFor, "before"). */
  beforeStart?: boolean;
  /** O mesmo indicador no mês da linha de base (mês anterior ao início do piloto). */
  baseline?: { month: string; result: MetricResult | null } | null;
  /** O número de antes informado pela academia, com o período e a origem que ela deu. */
  reported?: (ReportedValue & { period: string | null; source: string | null }) | null;
  rowsHref: string;
}) {
  const info = METRIC_INFO[result.metric];
  const { icon, tone } = ICONS[result.metric];
  const noRecord = beforeStart && !hasValueBeforeStart(result);
  const detail = noRecord ? "Nada registrado no BeltFlow neste mês." : formatMetricDetail(result);
  const measuredBefore =
    baseline?.result && hasValueBeforeStart(baseline.result)
      ? formatMetricValue(baseline.result)
      : null;
  const headingId = `metrica-${result.metric}`;
  const period = `${windowText(result.windowStart, result.windowEnd)}${inProgress ? " (mês em andamento)" : ""}. ${info.window}`;
  // No bloco que abre e fecha, o título "Como é calculado" já está no botão: o termo fica só para
  // o leitor de tela.
  const definitions = (inDetails: boolean) => (
    <dl className="grid gap-2 text-sm">
      <div className="grid gap-0.5">
        <dt className={inDetails ? "sr-only" : "font-semibold"}>Como é calculado</dt>
        <dd className="text-muted-foreground text-pretty">{info.definition}</dd>
      </div>
      <div className="grid gap-0.5">
        <dt className="font-semibold">Período</dt>
        <dd className="text-muted-foreground">{period}</dd>
      </div>
      <div className="grid gap-0.5">
        <dt className="font-semibold">Fonte</dt>
        <dd className="text-muted-foreground">{info.source}</dd>
      </div>
    </dl>
  );
  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      data-metric={result.metric}
      className="min-w-0 gap-4 px-5 sm:px-6"
    >
      <div className="flex items-center gap-3">
        <StatIcon tone={tone}>{icon}</StatIcon>
        <h2 id={headingId} className="text-base font-bold">
          {info.label}
        </h2>
      </div>

      <div className="grid gap-1">
        {result.dataPurged ? (
          <p className="text-muted-foreground text-base leading-snug font-bold">
            Dados de avisos apagados após 13 meses
          </p>
        ) : hasMetricValue(result) && !noRecord ? (
          <p className="text-[2rem] leading-none font-extrabold tracking-[-0.02em] tabular-nums">
            {formatMetricValue(result)}
          </p>
        ) : (
          <p className="text-muted-foreground text-xl leading-tight font-extrabold">Sem dados</p>
        )}
        {detail && !result.dataPurged ? (
          <p className="text-muted-foreground text-sm">{detail}</p>
        ) : null}
      </div>

      {baseline && (measuredBefore !== null || !reported) ? (
        <dl className="bg-muted/60 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-sm">
          <dt className="text-muted-foreground">Antes do BeltFlow</dt>
          <dd className="font-bold tabular-nums">
            {measuredBefore ?? "sem dados"}
            <span className="text-muted-foreground font-normal">
              {" "}
              ({monthTitle(baseline.month).toLocaleLowerCase("pt-BR")})
            </span>
          </dd>
        </dl>
      ) : null}
      {reported ? (
        <dl
          data-reported={result.metric}
          className="border-border grid gap-0.5 rounded-xl border border-dashed px-3 py-2 text-sm"
        >
          <dt className="text-muted-foreground">{REPORTED_LABEL}</dt>
          <dd className="min-w-0 font-bold wrap-anywhere tabular-nums">
            {reported.value}
            {reported.period ? (
              <span className="text-muted-foreground font-normal"> ({reported.period})</span>
            ) : null}
          </dd>
          {reported.detail ? (
            <dd className="text-muted-foreground text-pretty">{reported.detail}</dd>
          ) : null}
          {reported.source ? (
            <dd className="text-muted-foreground wrap-anywhere">De onde saiu: {reported.source}</dd>
          ) : null}
        </dl>
      ) : null}

      <div className="max-sm:hidden">{definitions(false)}</div>
      <details className="group sm:hidden">
        <summary className="focus-visible:ring-ring/50 -mx-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-2 text-sm font-semibold outline-none focus-visible:ring-3 [&::-webkit-details-marker]:hidden">
          Como é calculado
          <ChevronDown
            className="text-muted-foreground size-4 transition-transform duration-150 group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="pt-1">{definitions(true)}</div>
      </details>

      {info.causalNote ? (
        <p className="bg-info-soft/70 flex items-start gap-2 rounded-xl px-3 py-2 text-sm text-pretty">
          <Info className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
          {info.causalNote}
        </p>
      ) : null}

      <Link
        href={rowsHref}
        className="text-action-ink focus-visible:ring-ring/50 -mb-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-full text-sm font-bold outline-none hover:underline focus-visible:ring-3"
      >
        Ver os registros<span className="sr-only"> de {info.label}</span>
        <ArrowUpRight className="size-4" aria-hidden />
        <LinkPending />
      </Link>
    </Card>
  );
}
