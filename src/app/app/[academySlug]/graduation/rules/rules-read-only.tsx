import { CircleCheck, CircleMinus } from "lucide-react";

import { BeltInfo } from "@/components/students/belt-chip";
import type { BeltLevel } from "@/lib/data/graduation";
import type { BeltTrack } from "@/lib/graduation/official-rules";
import {
  classesValueText,
  degreeLimit,
  degreesValueText,
  inactiveBeltText,
  isRegistrationOnly,
  monthsValueText,
  officialRule,
} from "@/lib/graduation/rules-form";

import { KidsSuggestionNote, OfficialRuleList } from "./rules-parts";

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

/** Critérios de uma trilha só para leitura (admin e professor): um cartão por faixa. */
export function BeltSystemReadOnly({
  track,
  levels,
}: {
  track: BeltTrack;
  levels: readonly BeltLevel[];
}) {
  return (
    <ol className="grid gap-4 lg:grid-cols-2">
      {levels.map((level) => {
        const rule = officialRule(track, level.belt);
        const registrationOnly = isRegistrationOnly(track, level.belt);
        return (
          <li
            key={level.id}
            className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-4 rounded-(--radius-card) p-5 ring-1 sm:p-6"
          >
            <h3 className="text-base font-bold">
              <BeltInfo belt={level.belt} />
            </h3>
            {rule ? <OfficialRuleList rule={rule} /> : null}
            {track === "kids" ? <KidsSuggestionNote belt={level.belt} /> : null}
            <div className="grid gap-2">
              <p className="text-sm font-semibold">Critério da academia</p>
              <p className="flex items-center gap-2 text-sm">
                {level.active ? (
                  <CircleCheck className="text-success size-4 shrink-0" aria-hidden />
                ) : (
                  <CircleMinus className="text-muted-foreground size-4 shrink-0" aria-hidden />
                )}
                {level.active ? "Faixa em uso" : `Fora de uso: ${inactiveBeltText(track)}`}
              </p>
              {registrationOnly ? (
                <p className="text-muted-foreground text-sm">
                  Da preta em diante, o BeltFlow só registra a graduação: tempo na faixa e idade
                  aparecem como informação.
                </p>
              ) : null}
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {degreeLimit(track, level.belt) > 0 ? (
                  <Item label="Graus nesta faixa" value={degreesValueText(level.maxDegrees)} />
                ) : null}
                {!registrationOnly ? (
                  <>
                    <Item
                      label="Tempo nesta faixa antes da próxima"
                      value={monthsValueText(level.minMonthsInBelt)}
                    />
                    <Item
                      label="Tempo entre graus"
                      value={monthsValueText(level.degreeMinMonths)}
                    />
                    <Item
                      label="Aulas nesta faixa"
                      value={classesValueText(level.beltMinClasses)}
                    />
                    <Item
                      label="Aulas entre graus"
                      value={classesValueText(level.degreeMinClasses)}
                    />
                    <Item
                      label="Exige todos os graus"
                      value={level.requireAllDegrees ? "Sim" : "Não"}
                    />
                  </>
                ) : null}
              </dl>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
