import { Medal, Trophy } from "lucide-react";
import Link from "next/link";

import { StatCard } from "@/components/app/stat-card";
import { type MedalCounts, medalTotals } from "@/lib/championships/domain";
import { formatChampionshipDates } from "@/lib/championships/domain";
import type { MedalBoardRow } from "@/lib/data/championships";
import { cn } from "@/lib/utils";

const COLUMNS: { key: keyof MedalCounts; label: string; dot: string }[] = [
  { key: "gold", label: "Ouro", dot: "bg-[#D9A400]" },
  { key: "silver", label: "Prata", dot: "bg-[#9AA3AE]" },
  { key: "bronze", label: "Bronze", dot: "bg-[#B5652B]" },
  { key: "participated", label: "Participou", dot: "bg-brand" },
];

/** As quatro contagens lado a lado, no celular (rótulo curto com o ponto da cor e o número). */
function MedalCells({ counts, large = false }: { counts: MedalCounts; large?: boolean }) {
  return (
    <dl className="grid grid-cols-4 gap-2 text-center">
      {COLUMNS.map((c) => (
        <div key={c.key} className="bg-muted/40 grid gap-0.5 rounded-xl px-1 py-2">
          <dt className="text-muted-foreground inline-flex items-center justify-center gap-1 text-[0.6875rem] font-semibold">
            <span className={cn("size-2 shrink-0 rounded-full", c.dot)} aria-hidden />
            {c.label}
          </dt>
          <dd
            className={cn("font-extrabold tabular-nums", large ? "text-2xl leading-8" : "text-lg")}
          >
            {counts[c.key]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Os números do ano: medalhas por cor e quem participou sem medalha (a soma das linhas do quadro),
 * com os mesmos rótulos da tabela e da pílula do resultado ("Participou"). No celular, os quatro
 * números ficam num cartão só, lado a lado, como nos cartões dos eventos: assim nenhum rótulo é
 * cortado em 375 px.
 */
export function MedalTotals({ rows, year }: { rows: readonly MedalBoardRow[]; year: number }) {
  const total = medalTotals(rows);
  return (
    <section aria-label={`Totais de ${year}`} className="grid">
      <div className="grid grid-cols-2 gap-3 max-sm:hidden sm:gap-4 lg:grid-cols-4">
        <StatCard headingLevel={2} title="Ouro" icon={<Medal />} tone="amber" value={total.gold} />
        <StatCard
          headingLevel={2}
          title="Prata"
          icon={<Medal />}
          tone="navy"
          value={total.silver}
        />
        <StatCard
          headingLevel={2}
          title="Bronze"
          icon={<Medal />}
          tone="orange"
          value={total.bronze}
        />
        <StatCard
          headingLevel={2}
          title="Participou"
          icon={<Trophy />}
          tone="purple"
          value={total.participated}
        />
      </div>
      <div className="bg-card shadow-card ring-foreground/[0.06] grid gap-3 rounded-2xl p-4 ring-1 sm:hidden">
        <p className="text-[0.9375rem] font-bold">Total de {year}</p>
        <MedalCells counts={total} large />
      </div>
    </section>
  );
}

/**
 * O quadro de medalhas por evento no ano: no computador, uma tabela; no celular, um cartão por
 * evento com as quatro contagens. O nome leva à ficha do evento. A última linha soma o ano.
 */
export function MedalTable({
  rows,
  hrefFor,
}: {
  rows: readonly MedalBoardRow[];
  hrefFor: (championshipId: string) => string;
}) {
  const total = medalTotals(rows);
  const cell = "px-3 py-3 text-right tabular-nums";
  return (
    <>
      <div className="bg-card shadow-card ring-foreground/[0.06] overflow-hidden rounded-2xl ring-1 max-md:hidden">
        <table className="w-full text-sm">
          <caption className="sr-only">Medalhas por evento</caption>
          <thead className="bg-muted/50 text-muted-foreground text-xs">
            <tr>
              <th scope="col" className="px-4 py-3 text-left font-semibold">
                Evento
              </th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="px-3 py-3 text-right font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("size-2.5 rounded-full", c.dot)} aria-hidden />
                    {c.label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-border/70 divide-y">
            {rows.map((r) => (
              <tr key={r.championshipId}>
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <Link
                    href={hrefFor(r.championshipId)}
                    className="focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-md font-bold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                  >
                    {r.name}
                  </Link>
                  <span className="text-muted-foreground block text-xs tabular-nums">
                    {formatChampionshipDates(r.startsOn, null)}
                  </span>
                </th>
                {COLUMNS.map((c) => (
                  <td key={c.key} className={cell}>
                    {r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/30 font-extrabold">
            <tr>
              <th scope="row" className="px-4 py-3 text-left">
                Total do ano
              </th>
              {COLUMNS.map((c) => (
                <td key={c.key} className={cell}>
                  {total[c.key]}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <ul className="grid gap-3 md:hidden">
        {rows.map((r) => (
          <li
            key={r.championshipId}
            className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-2xl p-4 ring-1"
          >
            <div className="grid min-w-0 gap-0.5">
              <Link
                href={hrefFor(r.championshipId)}
                className="focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-md font-bold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-3"
              >
                {r.name}
              </Link>
              <span className="text-muted-foreground text-xs tabular-nums">
                {formatChampionshipDates(r.startsOn, null)}
              </span>
            </div>
            <MedalCells counts={r} />
          </li>
        ))}
      </ul>
    </>
  );
}
