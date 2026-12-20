import { Check, Minus } from "lucide-react";

import { resultRowTypeLabel } from "@/lib/actions/metrics";
import { formatDateBR } from "@/lib/students/domain";

/** Um registro da lista de prova (academy_results_rows). */
export type ProofRow = {
  rowType: string;
  rowId: string;
  label: string | null;
  occurredOn: string | null;
  inNumerator: boolean;
};

/**
 * A lista de prova de um indicador (plano 3.7, A8): exatamente os registros do denominador, cada
 * um marcando se entra no numerador. Em lista (cartões) no celular e em tabela no computador, sem
 * rolagem lateral. O nome vem do banco já cortado para o papel (dono e admin).
 */
export function ProofList({
  rows,
  numeratorLabel,
}: {
  rows: readonly ProofRow[];
  /** "Voltaram a treinar", "Viraram alunos": o que o numerador conta. */
  numeratorLabel: string;
}) {
  const head = numeratorLabel.charAt(0).toLocaleUpperCase("pt-BR") + numeratorLabel.slice(1);
  return (
    <div className="min-w-0">
      {/* Celular: cartões. */}
      <ul className="grid gap-2 sm:hidden">
        {rows.map((row) => (
          <li
            key={`${row.rowType}:${row.rowId}`}
            className="bg-card ring-foreground/[0.06] grid gap-1 rounded-2xl p-4 ring-1"
          >
            <p className="text-[0.9375rem] font-bold break-words">{row.label ?? "Sem nome"}</p>
            <p className="text-muted-foreground text-sm">
              {resultRowTypeLabel(row.rowType)}
              {row.occurredOn ? `, ${formatDateBR(row.occurredOn)}` : ""}
            </p>
            <InNumerator value={row.inNumerator} label={head} />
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
            <th scope="col" className="py-2 font-semibold">
              {head}
            </th>
          </tr>
        </thead>
        <tbody className="divide-border/70 divide-y">
          {rows.map((row) => (
            <tr key={`${row.rowType}:${row.rowId}`}>
              <td className="py-3 pr-4 font-semibold break-words">{row.label ?? "Sem nome"}</td>
              <td className="text-muted-foreground py-3 pr-4">{resultRowTypeLabel(row.rowType)}</td>
              <td className="text-muted-foreground py-3 pr-4 tabular-nums">
                {row.occurredOn ? formatDateBR(row.occurredOn) : "Sem data"}
              </td>
              <td className="py-3">
                <InNumerator value={row.inNumerator} label={head} compact />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "Sim"/"Não" com ícone (não só cor). */
function InNumerator({
  value,
  label,
  compact = false,
}: {
  value: boolean;
  label: string;
  compact?: boolean;
}) {
  return (
    <span
      className={
        value
          ? "text-success inline-flex items-center gap-1.5 font-semibold"
          : "text-muted-foreground inline-flex items-center gap-1.5"
      }
    >
      {value ? <Check className="size-4" aria-hidden /> : <Minus className="size-4" aria-hidden />}
      {compact ? (value ? "Sim" : "Não") : `${label}: ${value ? "sim" : "não"}`}
    </span>
  );
}
