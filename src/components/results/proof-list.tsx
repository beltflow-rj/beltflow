import { Check, Clock, Minus } from "lucide-react";
import Link from "next/link";

import { formatCount, type ResultMetric, resultRowTypeLabel } from "@/lib/actions/metrics";
import { formatBRLInText } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

import type { ProofTotals } from "./view";

/** Um registro da lista de prova (academy_results_rows, via getResultRows). */
export type ProofRow = {
  rowType: string;
  rowId: string;
  label: string | null;
  occurredOn: string | null;
  inNumerator: boolean;
  /** Peso no numerador e no denominador: 1/0 nas contagens, centavos nos indicadores em dinheiro. */
  numWeight?: number | null;
  denWeight?: number | null;
  /** Vencimento (inadimplência) ou pagamento (recebido após lembrete). */
  relatedOn?: string | null;
  /** Ação com menos de 14 dias: ainda fora do denominador. */
  observing?: boolean;
  /**
   * O aluno do registro (Sprint 08b: academy_results_rows devolve student_id): presença,
   * mensalidade e graduação levam à ficha dele. null: sem aluno (interessado não convertido).
   */
  studentId?: string | null;
};

/** Como cada indicador em dinheiro mostra o valor e a data que acompanha. */
const MONEY: Partial<
  Record<ResultMetric, { dateLabel: string; numLabel: string; denLabel: string | null }>
> = {
  delinquency_rate: { dateLabel: "Vencimento", numLabel: "Em aberto", denLabel: "Valor" },
  paid_after_reminder: { dateLabel: "Pagamento", numLabel: "Pago", denLabel: null },
};

/**
 * O nome leva à ficha quando o registro é de uma pessoa (ou ao aviso, que leva a ela). Presença,
 * mensalidade e graduação levam à ficha do aluno do registro (`studentId`, Sprint 08b).
 */
function rowHref(base: string, row: ProofRow): string | null {
  switch (row.rowType) {
    case "student":
      return `${base}/students/${row.rowId}`;
    case "lead":
      return `${base}/leads/${row.rowId}`;
    case "alert":
      return `${base}/actions/${row.rowId}`;
    default:
      return row.studentId ? `${base}/students/${row.studentId}` : null;
  }
}

const money = (cents: number | null | undefined) => formatBRLInText(Math.round(cents ?? 0));

/**
 * Como cada indicador diz se o registro entra na conta, em palavras do dia a dia (UX-B2): "Presente"
 * e "Faltou" no lugar de "Presenças: sim" e "Presenças: não".
 */
const IN_NUMERATOR_TEXT: Record<ResultMetric, { yes: string; no: string }> = {
  attendance_rate: { yes: "Presente", no: "Faltou" },
  delinquency_rate: { yes: "Em aberto", no: "Em dia" },
  lead_conversion: { yes: "Virou aluno", no: "Não virou aluno" },
  retention: { yes: "Continuou ativo", no: "Não continuou" },
  reengagement: { yes: "Voltou a treinar", no: "Não voltou" },
  paid_after_reminder: { yes: "Pagou", no: "Não pagou" },
  graduations: { yes: "Dentro dos critérios", no: "Fora dos critérios" },
  new_enrollments: { yes: "Matrícula nova", no: "Não entra na conta" },
};

/**
 * O rótulo do registro separado em nome e complemento: a presença vem como "Aluno — Turma" (do
 * banco), e o link vai só no nome (UX-B2); a turma fica ao lado, como texto.
 */
export function splitRowLabel(row: Pick<ProofRow, "rowType" | "label">): {
  name: string;
  detail: string | null;
} {
  const text = row.label ?? "Nome indisponível";
  if (row.rowType !== "attendance") return { name: text, detail: null };
  const at = text.indexOf(" — ");
  if (at <= 0) return { name: text, detail: null };
  return { name: text.slice(0, at), detail: text.slice(at + 3).trim() || null };
}

/**
 * A lista de prova de um indicador (plano 3.7, A8): exatamente os registros do denominador, cada
 * um marcando se entra no numerador, e os "em observação" à parte. Nos indicadores em dinheiro, o
 * valor e o vencimento (ou o pagamento) de cada linha, com o total no rodapé: a soma é o número do
 * cartão. Em lista (cartões) no celular e em tabela no computador, sem rolagem lateral. O nome vem
 * do banco já cortado para o papel (dono e admin).
 *
 * `rows` são os registros da página aberta; `totals` soma o mês inteiro (`proofTotals`). O rodapé, as
 * colunas e a frase dos "em observação" saem dos totais: não mudam de uma página para a outra.
 */
export function ProofList({
  rows,
  totals,
  paged = false,
  metric,
  numeratorLabel,
  academyBase,
}: {
  rows: readonly ProofRow[];
  totals: ProofTotals;
  /** A lista tem mais de uma página: o rodapé diz que o total é do mês, não da página. */
  paged?: boolean;
  metric: ResultMetric;
  /** "Voltaram a treinar", "Viraram alunos": o que o numerador conta. */
  numeratorLabel: string;
  /** `/app/<slug>`, para os links das fichas. */
  academyBase: string;
}) {
  const head = numeratorLabel.charAt(0).toLocaleUpperCase("pt-BR") + numeratorLabel.slice(1);
  const cash = MONEY[metric] ?? null;
  // A data que acompanha o valor só ganha coluna quando diz algo além da data do registro (na
  // inadimplência, o registro já é o vencimento).
  const showRelated = !!cash && totals.hasRelatedDate;
  const { observing, numerator: numTotal, denominator: denTotal } = totals;
  // Em dinheiro, o valor já diz se entra na conta: a coluna de sim/não só fica para os "em
  // observação".
  const showYesNo = !cash || observing > 0;
  const totalLabel = paged ? "Total do mês" : "Total";
  const totalText = cash
    ? cash.denLabel
      ? `${money(numTotal)} em aberto de ${money(denTotal)}`
      : `${money(numTotal)} pagos`
    : `${formatCount(numTotal)} de ${formatCount(denTotal)}`;

  const words = IN_NUMERATOR_TEXT[metric];
  const name = (row: ProofRow, className: string) => {
    const text = splitRowLabel(row).name;
    const href = rowHref(academyBase, row);
    return href ? (
      <Link
        href={href}
        className={`${className} text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 min-w-11 items-center rounded-md underline-offset-4 outline-none hover:underline focus-visible:ring-3`}
      >
        {text}
      </Link>
    ) : (
      <span className={className}>{text}</span>
    );
  };
  /** "Presença ou falta na turma Competição, 02/12/2026". */
  const typeLine = (row: ProofRow) => {
    const detail = splitRowLabel(row).detail;
    const type = resultRowTypeLabel(row.rowType);
    return detail && row.rowType === "attendance" ? `${type} na turma ${detail}` : type;
  };

  return (
    <div className="grid min-w-0 gap-3">
      {/* Celular: cartões. */}
      <ul className="grid gap-2 sm:hidden">
        {rows.map((row) => (
          <li
            key={`${row.rowType}:${row.rowId}`}
            className="bg-card ring-foreground/[0.06] grid gap-1 rounded-2xl p-4 ring-1"
          >
            <div>{name(row, "text-[0.9375rem] font-bold break-words")}</div>
            <p className="text-muted-foreground text-sm">
              {typeLine(row)}
              {row.occurredOn ? `, ${formatDateBR(row.occurredOn)}` : ""}
            </p>
            {cash ? (
              <p className="text-sm tabular-nums">
                {cash.denLabel ? `${cash.denLabel}: ${money(row.denWeight)}. ` : null}
                {cash.numLabel}: {money(row.numWeight)}
                {showRelated && row.relatedOn
                  ? `. ${cash.dateLabel}: ${formatDateBR(row.relatedOn)}`
                  : null}
                .
              </p>
            ) : null}
            {showYesNo ? <InNumerator row={row} words={words} /> : null}
          </li>
        ))}
      </ul>

      {/* Computador: tabela. */}
      <table className="w-full text-sm max-sm:hidden">
        <thead>
          <tr className="text-muted-foreground border-border/70 border-b text-left">
            <th scope="col" className="py-2 pr-4 font-semibold">
              Registro
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Tipo
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Data
            </th>
            {cash ? (
              <>
                {showRelated ? (
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {cash.dateLabel}
                  </th>
                ) : null}
                {cash.denLabel ? (
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {cash.denLabel}
                  </th>
                ) : null}
                <th scope="col" className="py-2 pr-4 text-right font-semibold">
                  {cash.numLabel}
                </th>
              </>
            ) : null}
            {showYesNo ? (
              <th scope="col" className="py-2 font-semibold">
                {head}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-border/70 divide-y">
          {rows.map((row) => (
            <tr key={`${row.rowType}:${row.rowId}`}>
              <td className="py-1 pr-4 font-semibold break-words">{name(row, "")}</td>
              <td className="text-muted-foreground py-3 pr-4">{typeLine(row)}</td>
              <td className="text-muted-foreground py-3 pr-4 tabular-nums">
                {row.occurredOn ? formatDateBR(row.occurredOn) : "Sem data"}
              </td>
              {cash ? (
                <>
                  {showRelated ? (
                    <td className="text-muted-foreground py-3 pr-4 tabular-nums">
                      {row.relatedOn ? formatDateBR(row.relatedOn) : "Sem data"}
                    </td>
                  ) : null}
                  {cash.denLabel ? (
                    <td className="py-3 pr-4 text-right tabular-nums">{money(row.denWeight)}</td>
                  ) : null}
                  <td className="py-3 pr-4 text-right tabular-nums">{money(row.numWeight)}</td>
                </>
              ) : null}
              {showYesNo ? (
                <td className="py-3">
                  <InNumerator row={row} words={words} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-border border-t-2 font-bold">
            <th scope="row" colSpan={3} className="py-3 pr-4 text-left">
              {totalLabel}
            </th>
            {cash ? (
              <>
                {showRelated ? <td className="py-3 pr-4" /> : null}
                {cash.denLabel ? (
                  <td className="py-3 pr-4 text-right tabular-nums">{money(denTotal)}</td>
                ) : null}
                <td className="py-3 pr-4 text-right tabular-nums">{money(numTotal)}</td>
                {showYesNo ? <td className="py-3" /> : null}
              </>
            ) : (
              <td className="py-3 tabular-nums">{totalText}</td>
            )}
          </tr>
        </tfoot>
      </table>

      <p className="bg-muted/60 rounded-xl px-3 py-2 text-sm font-semibold tabular-nums sm:hidden">
        {totalLabel}: {totalText}.
      </p>
      {observing > 0 ? (
        <p className="text-muted-foreground text-sm text-pretty">
          {observing === 1
            ? "1 registro em observação: a ação tem menos de 14 dias e ainda não entra na conta."
            : `${formatCount(observing)} registros em observação: as ações têm menos de 14 dias e ainda não entram na conta.`}
        </p>
      ) : null}
    </div>
  );
}

/** "Presente"/"Faltou"/"Em observação" (as palavras do indicador), com ícone (não só cor). */
function InNumerator({ row, words }: { row: ProofRow; words: { yes: string; no: string } }) {
  if (row.observing) {
    return (
      <span className="text-muted-foreground inline-flex items-center gap-1.5">
        <Clock className="size-4" aria-hidden />
        Em observação
      </span>
    );
  }
  const value = row.inNumerator;
  return (
    <span
      className={
        value
          ? "text-success inline-flex items-center gap-1.5 font-semibold"
          : "text-muted-foreground inline-flex items-center gap-1.5"
      }
    >
      {value ? <Check className="size-4" aria-hidden /> : <Minus className="size-4" aria-hidden />}
      {value ? words.yes : words.no}
    </span>
  );
}
