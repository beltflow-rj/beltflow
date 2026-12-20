import {
  Activity,
  ArrowUpRight,
  Award,
  BadgeDollarSign,
  CalendarCheck,
  Info,
  RotateCcw,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { StatIcon, type StatTone } from "@/components/app/stat-card";
import { Card } from "@/components/ui/card";
import {
  formatMetricDetail,
  formatMetricValue,
  METRIC_INFO,
  type MetricResult,
  type ResultMetric,
} from "@/lib/actions/metrics";

import { monthTitle, windowText } from "./view";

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
 * embaixo a definição, a janela e a fonte, sempre à vista (um número sem definição não se confere).
 * Com a linha de base do piloto, o mesmo número do mês de antes ao lado. "Ver os registros" abre a
 * lista exata que forma o número. Nenhuma cor diz "melhorou": a comparação é só lado a lado.
 */
export function MetricCard({
  result,
  baseline,
  rowsHref,
}: {
  result: MetricResult;
  /** O mesmo indicador no mês da linha de base (mês anterior ao início do piloto). */
  baseline?: { month: string; result: MetricResult | null } | null;
  rowsHref: string;
}) {
  const info = METRIC_INFO[result.metric];
  const { icon, tone } = ICONS[result.metric];
  const detail = formatMetricDetail(result);
  const headingId = `metrica-${result.metric}`;
  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      data-metric={result.metric}
      className="min-w-0 gap-4 px-5 sm:px-6"
    >
      <div className="flex items-center gap-3">
        <StatIcon tone={tone}>{icon}</StatIcon>
        <h3 id={headingId} className="text-base font-bold">
          {info.label}
        </h3>
      </div>

      <div className="grid gap-1">
        <p className="text-[2rem] leading-none font-extrabold tracking-[-0.02em] tabular-nums">
          {formatMetricValue(result)}
        </p>
        {detail ? <p className="text-muted-foreground text-sm">{detail}</p> : null}
      </div>

      {baseline ? (
        <dl className="bg-muted/60 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-sm">
          <dt className="text-muted-foreground">Antes do piloto</dt>
          <dd className="font-bold tabular-nums">
            {baseline.result ? formatMetricValue(baseline.result) : "—"}
            <span className="text-muted-foreground font-normal">
              {" "}
              ({monthTitle(baseline.month).toLocaleLowerCase("pt-BR")})
            </span>
          </dd>
        </dl>
      ) : null}

      <dl className="grid gap-2 text-sm">
        <div className="grid gap-0.5">
          <dt className="font-semibold">Como é calculado</dt>
          <dd className="text-muted-foreground text-pretty">{info.definition}</dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="font-semibold">Período</dt>
          <dd className="text-muted-foreground">
            {windowText(result.windowStart, result.windowEnd)}. {info.window}
          </dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="font-semibold">Fonte</dt>
          <dd className="text-muted-foreground">{info.source}</dd>
        </div>
      </dl>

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
      </Link>
    </Card>
  );
}
