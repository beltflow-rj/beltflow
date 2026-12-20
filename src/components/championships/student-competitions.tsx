import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { BeltChip } from "@/components/students/belt-chip";
import { formatChampionshipDates, isMedal } from "@/lib/championships/domain";
import type { StudentCompetition } from "@/lib/data/championships";

import { categoryText } from "./athlete-row";
import { EntryStatusPill, PlacementPill } from "./pills";
import { countLabel } from "./view";

/** "2 medalhas (1 ouro, 1 bronze) em 3 eventos." */
export function medalSummary(items: readonly StudentCompetition[]): string {
  const events = new Set(items.map((i) => i.championshipId)).size;
  const gold = items.filter((i) => i.placement === "gold").length;
  const silver = items.filter((i) => i.placement === "silver").length;
  const bronze = items.filter((i) => i.placement === "bronze").length;
  const medals = gold + silver + bronze;
  const inEvents = `em ${countLabel(events, "evento", "eventos")}`;
  if (medals === 0) return `Nenhuma medalha ainda, ${inEvents}.`;
  const parts = [
    gold ? countLabel(gold, "ouro", "ouros") : null,
    silver ? countLabel(silver, "prata", "pratas") : null,
    bronze ? countLabel(bronze, "bronze", "bronzes") : null,
  ].filter(Boolean);
  return `${countLabel(medals, "medalha", "medalhas")} (${parts.join(", ")}) ${inEvents}.`;
}

/**
 * Seção "Campeonatos" da ficha do aluno (plano 4.2): os eventos dele, do mais recente ao mais
 * antigo, com a categoria, a situação e o resultado, e o resumo das medalhas (a mesma fonte do
 * quadro de medalhas, C4). O nome do evento leva à ficha do evento.
 */
export function StudentCompetitionsSection({
  items,
  hrefFor,
  listHref,
}: {
  items: readonly StudentCompetition[];
  hrefFor: (championshipId: string) => string;
  listHref: string;
}) {
  if (items.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Nenhum campeonato ainda.{" "}
        <Link
          href={listHref}
          className="text-action-ink inline-flex min-h-11 items-center font-bold underline underline-offset-4"
        >
          Ver os campeonatos
        </Link>
      </p>
    );
  }
  const sorted = [...items].sort(
    (a, b) =>
      b.startsOn.localeCompare(a.startsOn) || a.championshipName.localeCompare(b.championshipName),
  );
  const hasMedal = items.some((i) => isMedal(i.placement));
  return (
    <div className="grid gap-4">
      <p className={hasMedal ? "text-sm font-semibold" : "text-muted-foreground text-sm"}>
        {medalSummary(items)}
      </p>
      <ul className="divide-border/70 grid divide-y">
        {sorted.map((item) => (
          <li key={item.entryId} className="grid min-w-0 gap-1.5 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              {/* O nome leva à ficha do evento, com cara de link (UX-B4). */}
              <Link
                href={hrefFor(item.championshipId)}
                className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1 rounded-md font-bold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-3"
              >
                {item.championshipName}
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
              <span className="text-muted-foreground text-sm tabular-nums">
                {formatChampionshipDates(item.startsOn, item.endsOn)}
              </span>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <BeltChip belt={item.belt} />
              <span className="text-muted-foreground text-sm">{categoryText(item)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {item.placement ? (
                <PlacementPill placement={item.placement} />
              ) : (
                <EntryStatusPill status={item.status} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
