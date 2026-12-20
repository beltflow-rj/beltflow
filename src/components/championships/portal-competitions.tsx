import { CalendarDays, MapPin, Trophy } from "lucide-react";

import { StatIcon } from "@/components/app/stat-card";
import { PortalEmptyState } from "@/components/portal/portal-empty";
import { BeltChip } from "@/components/students/belt-chip";
import { Card } from "@/components/ui/card";
import { formatChampionshipDates } from "@/lib/championships/domain";
import type { PortalCompetition } from "@/lib/data/portal";

import { categoryText } from "./athlete-row";
import { OfficialLink } from "./official-link";
import { PlacementPill } from "./pills";
import { placeText } from "./view";

/**
 * Campeonatos no portal (D-S8-10): só os eventos com resultado ou com a inscrição confirmada, do
 * mais recente ao mais antigo, com as datas, o local, a categoria (faixa, divisão e o nome da
 * categoria de peso, nunca o peso medido) e o resultado. O link oficial abre numa aba nova. Nada de
 * nota interna nem de outros alunos: o banco só devolve isto.
 */
export function PortalCompetitions({ items }: { items: readonly PortalCompetition[] }) {
  if (items.length === 0) {
    return (
      <PortalEmptyState
        title="Nenhum campeonato ainda"
        description="Quando a academia confirmar uma inscrição ou lançar um resultado, ele aparece aqui."
      />
    );
  }
  const sorted = [...items].sort(
    (a, b) => b.startsOn.localeCompare(a.startsOn) || a.name.localeCompare(b.name, "pt-BR"),
  );
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {sorted.map((item, index) => {
        const place = placeText(item.city, item.state);
        return (
          <li key={`${item.name}-${item.startsOn}-${index}`} className="min-w-0">
            <Card className="h-full gap-4 px-5 sm:px-6">
              <div className="flex min-w-0 items-start gap-3">
                <StatIcon tone={item.placement ? "amber" : "navy"}>
                  <Trophy />
                </StatIcon>
                <div className="grid min-w-0 gap-1 pt-0.5">
                  <h2 className="text-lg leading-tight font-extrabold tracking-[-0.01em] break-words">
                    {item.name}
                  </h2>
                  <p className="text-muted-foreground flex items-center gap-1.5 text-sm tabular-nums">
                    <CalendarDays className="size-4 shrink-0" aria-hidden />
                    {formatChampionshipDates(item.startsOn, item.endsOn)}
                  </p>
                  {place ? (
                    <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
                      <MapPin className="size-4 shrink-0" aria-hidden />
                      {place}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <BeltChip belt={item.belt} />
                <span className="text-muted-foreground text-sm">{categoryText(item)}</span>
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                {item.placement ? (
                  <PlacementPill placement={item.placement} />
                ) : (
                  <span className="text-sm font-semibold">Inscrição confirmada</span>
                )}
                {item.officialUrl ? (
                  <OfficialLink url={item.officialUrl} eventName={item.name} />
                ) : null}
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
