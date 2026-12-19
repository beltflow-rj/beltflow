import type { FinanceSummary } from "@/lib/data/finance";
import { formatBRL } from "@/lib/finance/money";

import { DELINQUENCY_FORMULA, delinquencyPeriod, formatPercent, plural } from "./view";

function Item({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="bg-card min-w-0 rounded-xl border p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1">
        <span className="block text-xl font-semibold tabular-nums">{value}</span>
        <span className="text-muted-foreground block text-xs">{detail}</span>
      </dd>
    </div>
  );
}

/**
 * Resumo do mês (RPC finance_summary): previsto, recebido, a receber, vencido e inadimplência,
 * com o período e a fórmula. Todo número vem do banco; nada é estimado.
 */
export function FinanceSummaryView({
  summary,
  monthLabel,
}: {
  summary: FinanceSummary;
  monthLabel: string;
}) {
  const s = summary;
  // Mês sem nenhuma mensalidade gerada: uma frase em vez de cinco cartões zerados.
  if (s.invoicesCount === 0 && s.cancelledCount === 0) {
    return (
      <section aria-labelledby="summary-title" className="grid min-w-0 gap-2">
        <h2 id="summary-title" className="text-xl">
          Resumo de {monthLabel}
        </h2>
        <p className="text-muted-foreground text-sm">
          Nenhuma mensalidade gerada para {monthLabel}. Os valores aparecem depois da geração.
        </p>
      </section>
    );
  }
  const receivedDetail =
    s.partialCount > 0
      ? `${plural(s.paidCount, "paga", "pagas")}, ${plural(s.partialCount, "parcial", "parciais")}`
      : plural(s.paidCount, "paga", "pagas");
  return (
    <section aria-labelledby="summary-title" className="grid min-w-0 gap-3">
      <h2 id="summary-title" className="text-xl">
        Resumo de {monthLabel}
      </h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Item
          label="Previsto"
          value={formatBRL(s.expectedCents)}
          detail={plural(s.invoicesCount, "mensalidade", "mensalidades")}
        />
        <Item label="Recebido" value={formatBRL(s.receivedCents)} detail={receivedDetail} />
        {/* "A receber", como o filtro da lista e a ficha do aluno: em aberto e parciais, vencidas
            ou não ("Em aberto" é só a situação de quem não pagou nada). */}
        <Item
          label="A receber"
          value={formatBRL(s.openCents)}
          detail={`${plural(s.openCount + s.partialCount, "mensalidade", "mensalidades")}, vencidas ou não`}
        />
        <Item
          label="Vencido"
          value={formatBRL(s.overdueCents)}
          detail={plural(s.overdueCount, "vencida", "vencidas")}
        />
        <div className="bg-card col-span-2 min-w-0 rounded-xl border p-4 lg:col-span-1">
          <dt className="text-muted-foreground text-sm">Inadimplência</dt>
          <dd className="mt-1">
            <span className="block text-xl font-semibold tabular-nums">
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
        <p className="text-muted-foreground text-xs">
          {s.cancelledCount === 1
            ? "1 mensalidade cancelada não entra nos valores."
            : `${s.cancelledCount} mensalidades canceladas não entram nos valores.`}
        </p>
      ) : null}
    </section>
  );
}
