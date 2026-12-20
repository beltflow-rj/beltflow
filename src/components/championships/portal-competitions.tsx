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

type PortalEvent = {
  key: string;
  name: string;
  startsOn: string;
  endsOn: string;
  city: string | null;
  state: string | null;
  officialUrl: string | null;
  entries: PortalCompetition[];
};

/**
 * Junta as inscrições do mesmo evento (peso e absoluto, por exemplo) num cartão só (UX-B3). O
 * portal não recebe o id do evento: o evento é o nome com as datas e o local.
 */
export function groupPortalCompetitions(items: readonly PortalCompetition[]): PortalEvent[] {
  const groups = new Map<string, PortalEvent>();
  for (const item of items) {
    const key = JSON.stringify([item.name, item.startsOn, item.endsOn, item.city, item.state]);
    const group = groups.get(key);
    if (group) {
      group.entries.push(item);
      group.officialUrl ??= item.officialUrl;
    } else {
      groups.set(key, {
        key,
        name: item.name,
        startsOn: item.startsOn,
        endsOn: item.endsOn,
        city: item.city,
        state: item.state,
        officialUrl: item.officialUrl,
        entries: [item],
      });
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.startsOn.localeCompare(a.startsOn) || a.name.localeCompare(b.name, "pt-BR"),
  );
}

/**
 * Campeonatos no portal (D-S8-10): só os eventos com resultado ou com a inscrição confirmada, do
 * mais recente ao mais antigo, um cartão por evento com as datas, o local e cada categoria (faixa,
 * divisão e o nome da categoria de peso, nunca o peso medido) com o resultado. O link oficial abre
 * numa aba nova. Nada de nota interna nem de outros alunos: o banco só devolve isto.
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
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {groupPortalCompetitions(items).map((event) => {
        const place = placeText(event.city, event.state);
        const medal = event.entries.some((e) => e.placement);
        return (
          <li key={event.key} className="min-w-0">
            <Card className="h-full gap-4 px-5 sm:px-6">
              <div className="flex min-w-0 items-start gap-3">
                <StatIcon tone={medal ? "amber" : "navy"}>
                  <Trophy />
                </StatIcon>
                <div className="grid min-w-0 gap-1 pt-0.5">
                  <h2 className="text-lg leading-tight font-extrabold tracking-[-0.01em] break-words">
                    {event.name}
                  </h2>
                  <p className="text-muted-foreground flex items-center gap-1.5 text-sm tabular-nums">
                    <CalendarDays className="size-4 shrink-0" aria-hidden />
                    {formatChampionshipDates(event.startsOn, event.endsOn)}
                  </p>
                  {place ? (
                    <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
                      <MapPin className="size-4 shrink-0" aria-hidden />
                      {place}
                    </p>
                  ) : null}
                </div>
              </div>
              <ul className="divide-border/70 grid divide-y">
                {event.entries.map((item, index) => (
                  <li
                    key={`${categoryText(item)}-${index}`}
                    className="grid min-w-0 gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <BeltChip belt={item.belt} />
                      <span className="text-muted-foreground text-sm">{categoryText(item)}</span>
                    </div>
                    <div>
                      {item.placement ? (
                        <PlacementPill placement={item.placement} />
                      ) : (
                        <span className="text-sm font-semibold">Inscrição confirmada</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {event.officialUrl ? (
                <div className="mt-auto">
                  <OfficialLink url={event.officialUrl} eventName={event.name} />
                </div>
              ) : null}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
