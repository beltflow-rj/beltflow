import Link from "next/link";

import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import type { BeltinhoPose } from "@/components/app/beltinho";
import { Card } from "@/components/ui/card";
import type { FinanceSummary } from "@/lib/data/finance";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

import { ReceivedRing } from "./received-ring";
import {
  DELINQUENCY_FORMULA,
  delinquencyPeriod,
  formatPercent,
  plural,
  RECEIVED_BY_MONTH,
} from "./view";

// Resumo do mês da tela Financeiro (design v2, referência ref-v2-02): à esquerda, o cartão de
// destaque com a receita recebida e o próximo passo; à direita, o anel do recebido sobre o
// previsto com os valores do mês. Todo número vem da RPC finance_summary; nada é estimado, e não
// há série histórica (o banco não guarda uma), então não há gráfico de linha nem "em relação ao mês
// anterior".

/** Pose do Beltinho e frase do destaque, pelo que o mês pede. */
export function summaryHighlight(s: FinanceSummary): {
  pose: BeltinhoPose;
  text: string;
  overdue: boolean;
} {
  if (s.overdueCount > 0) {
    return {
      pose: "guarda",
      text: `${formatBRLInText(s.overdueCents)} vencidos em ${plural(s.overdueCount, "mensalidade", "mensalidades")}. Hora de cobrar.`,
      overdue: true,
    };
  }
  if (s.openCents > 0) {
    return {
      pose: "piscada",
      text: `Faltam ${formatBRLInText(s.openCents)} a receber. Nenhuma mensalidade deste mês venceu até hoje.`,
      overdue: false,
    };
  }
  if (s.invoicesCount === 0) {
    return {
      pose: "duvida",
      text: "As mensalidades deste mês foram canceladas.",
      overdue: false,
    };
  }
  return { pose: "oss", text: "Todas as mensalidades do mês estão pagas.", overdue: false };
}

function Dot({ className }: { className: string }) {
  return (
    <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} />
  );
}

/**
 * Valor do destaque numa linha só: "R$" nunca se separa do número. Ao lado do Beltinho, um valor
 * comprido diminui até caber na largura do título (0,53em por letra, na Manrope do título).
 */
export function HighlightAmount({ cents }: { cents: number }) {
  const text = formatBRL(cents);
  const widthEm = (text.length * 0.53).toFixed(2);
  return (
    <span className="@container block">
      <span
        className="block whitespace-nowrap tabular-nums"
        style={{ fontSize: `clamp(1.125rem, calc(100cqi / ${widthEm}), 1em)` }}
      >
        {text}
      </span>
    </span>
  );
}

/** Um valor do anel: bolinha da cor do trecho, rótulo, valor e detalhe. */
function LegendItem({
  label,
  value,
  detail,
  dot,
}: {
  label: string;
  value: string;
  detail: string;
  dot: string;
}) {
  return (
    <div>
      <dt className="text-muted-foreground flex items-center gap-2 text-sm">
        <Dot className={dot} />
        {label}
      </dt>
      <dd className="pl-[1.125rem]">
        <span className="block text-lg leading-7 font-extrabold tracking-[-0.01em] tabular-nums">
          {value}
        </span>
        <span className="text-muted-foreground block text-xs">{detail}</span>
      </dd>
    </div>
  );
}

/**
 * Resumo do mês (RPC finance_summary): previsto, recebido, a receber, vencido e inadimplência,
 * com o período e a fórmula. `overdueHref` leva à lista do mês filtrada nas vencidas.
 */
export function FinanceSummaryView({
  summary,
  monthLabel,
  overdueHref,
  cashHref,
}: {
  summary: FinanceSummary;
  monthLabel: string;
  overdueHref: string;
  /** O Caixa, que conta pelo dia do pagamento. */
  cashHref: string;
}) {
  const s = summary;
  // Mês sem nenhuma mensalidade gerada: uma frase em vez de cinco valores zerados.
  if (s.invoicesCount === 0 && s.cancelledCount === 0) {
    return (
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <HighlightCard
          eyebrow={`Receita de ${monthLabel}`}
          title={`Nenhuma mensalidade em ${monthLabel}`}
          description="Os valores do mês aparecem depois que as mensalidades forem geradas."
          beltinho={{ pose: "duvida", decorative: true }}
        />
        <Card className="min-w-0 justify-center px-5 sm:px-6">
          <section aria-labelledby="summary-title" className="grid min-w-0 gap-2">
            <h2 id="summary-title" className="text-xl font-extrabold tracking-[-0.02em]">
              Resumo de {monthLabel}
            </h2>
            <p className="text-muted-foreground text-sm">
              Nenhuma mensalidade gerada para {monthLabel}. Os valores aparecem depois da geração.
            </p>
          </section>
        </Card>
      </div>
    );
  }

  const receivedDetail =
    s.partialCount > 0
      ? `${plural(s.paidCount, "paga", "pagas")}, ${plural(s.partialCount, "parcial", "parciais")}`
      : plural(s.paidCount, "paga", "pagas");
  const percent =
    s.expectedCents > 0 ? formatPercent((s.receivedCents * 100) / s.expectedCents) : null;
  const highlight = summaryHighlight(s);
  const onTimeCents = Math.max(0, s.openCents - s.overdueCents);

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <HighlightCard
        eyebrow={`Recebido em ${monthLabel}`}
        title={<HighlightAmount cents={s.receivedCents} />}
        description={
          <>
            {percent ? (
              <p>
                {percent} dos {formatBRLInText(s.expectedCents)} previstos.
              </p>
            ) : null}
            <p>{highlight.text}</p>
            <p className="text-sm">
              {RECEIVED_BY_MONTH} O de cada dia está no{" "}
              <Link
                href={cashHref}
                className="text-brand -my-3 inline-block py-3 font-semibold underline underline-offset-4"
              >
                Caixa
              </Link>
              .
            </p>
          </>
        }
        action={
          highlight.overdue ? <HighlightLink href={overdueHref}>Ver vencidas</HighlightLink> : null
        }
        beltinho={{ pose: highlight.pose, decorative: true }}
      />

      <Card className="min-w-0 gap-5 px-5 sm:px-6">
        <section aria-labelledby="summary-title" className="grid min-w-0 gap-5">
          <div className="grid gap-0.5">
            <h2 id="summary-title" className="text-xl font-extrabold tracking-[-0.02em]">
              Resumo de {monthLabel}
            </h2>
            <p className="text-muted-foreground text-[0.8125rem]">
              Fonte: mensalidades do mês, sem as canceladas.
            </p>
          </div>

          {/* O valor não se parte: quando não cabe ao lado do anel, a lista desce inteira. */}
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-4 sm:gap-6">
            {percent ? (
              <ReceivedRing
                label={`${percent} do previsto de ${monthLabel} já recebido`}
                percent={percent}
                totalCents={s.expectedCents}
                segments={[
                  { key: "received", cents: s.receivedCents, className: "stroke-success" },
                  { key: "on-time", cents: onTimeCents, className: "stroke-info" },
                  { key: "overdue", cents: s.overdueCents, className: "stroke-destructive" },
                ]}
                className="size-32 sm:size-40"
              />
            ) : null}
            <dl className="grid flex-1 gap-3">
              <LegendItem
                label="Recebido"
                value={formatBRLInText(s.receivedCents)}
                detail={receivedDetail}
                dot="bg-success"
              />
              {/* "A receber", como o filtro da lista e a ficha do aluno: em aberto e parciais,
                  vencidas ou não ("Em aberto" é só a situação de quem não pagou nada). */}
              <LegendItem
                label="A receber"
                value={formatBRLInText(s.openCents)}
                detail={`${plural(s.openCount + s.partialCount, "mensalidade", "mensalidades")}, vencidas ou não`}
                dot="bg-info"
              />
              <LegendItem
                label="Vencido"
                value={formatBRLInText(s.overdueCents)}
                detail={plural(s.overdueCount, "vencida", "vencidas")}
                dot="bg-destructive"
              />
            </dl>
          </div>

          <dl className="grid gap-3 border-t pt-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-muted-foreground text-sm">Previsto</dt>
              <dd>
                <span className="block text-lg leading-7 font-extrabold tracking-[-0.01em] tabular-nums">
                  {formatBRLInText(s.expectedCents)}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {plural(s.invoicesCount, "mensalidade", "mensalidades")}
                </span>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted-foreground text-sm">Inadimplência</dt>
              <dd>
                <span className="block text-lg leading-7 font-extrabold tracking-[-0.01em] tabular-nums">
                  {s.delinquencyRate === null ? "Nada venceu" : formatPercent(s.delinquencyRate)}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {s.delinquencyRate === null
                    ? `Nenhuma mensalidade de ${monthLabel} venceu até hoje.`
                    : `${DELINQUENCY_FORMULA} ${delinquencyPeriod(monthLabel, s.today)}`}
                </span>
              </dd>
            </div>
          </dl>

          {s.cancelledCount > 0 ? (
            <p className="text-muted-foreground -mt-2 text-xs">
              {s.cancelledCount === 1
                ? "1 mensalidade cancelada não entra nos valores."
                : `${s.cancelledCount} mensalidades canceladas não entram nos valores.`}
            </p>
          ) : null}
        </section>
      </Card>
    </div>
  );
}
