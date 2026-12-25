"use client";

import { ChevronDown } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";

/** Quantas aulas ficam à vista ao entrar na tela; as demais ficam recolhidas. */
const VISIBLE = 6;

/**
 * As linhas de "Aulas sem chamada". Quais ficam recolhidas se decide ao entrar na tela, e não a cada aula resolvida: a
 * linha que passasse de uma lista para a outra seria montada de novo, e o motivo já escrito nela se perderia. Resolvidas
 * todas as que estavam à vista, as recolhidas se abrem sozinhas: fechadas, pareceria que a lista acabou.
 */
export function MissedRollList({ rows }: { rows: { key: string; row: ReactNode }[] }) {
  const [folded] = useState(() => new Set(rows.slice(VISIBLE).map(({ key }) => key)));
  const shown = rows.filter(({ key }) => !folded.has(key));
  const more = rows.filter(({ key }) => folded.has(key));
  const onlyFolded = shown.length === 0;
  const count = more.length === 1 ? "1 aula" : `${more.length} aulas`;
  const list = (part: typeof rows) =>
    part.map(({ key, row }) => <Fragment key={key}>{row}</Fragment>);

  return (
    <div className="bg-card shadow-card ring-foreground/[0.06] min-w-0 rounded-(--radius-card) ring-1">
      {shown.length > 0 ? <ul className="divide-border/70 divide-y">{list(shown)}</ul> : null}
      {more.length > 0 ? (
        <details
          open={onlyFolded || undefined}
          className="group/more border-border/70 border-t first:border-t-0"
        >
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-bold sm:px-6 [&::-webkit-details-marker]:hidden">
            {onlyFolded ? count : `Mais ${count}`}
            <ChevronDown
              className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/more:rotate-180 motion-reduce:transition-none"
              aria-hidden
            />
          </summary>
          <ul className="divide-border/70 border-border/70 divide-y border-t">{list(more)}</ul>
        </details>
      ) : null}
    </div>
  );
}
