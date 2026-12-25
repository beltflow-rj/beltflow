import { ChevronDown, Clock, TriangleAlert, UserRound } from "lucide-react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { RowResults } from "@/components/app/row-results";
import { MissedRollActions } from "@/components/classes/missed-roll-actions";
import { TimeRange } from "@/components/classes/time-range";
import { formatDayHeading, formatTimeRange } from "@/lib/classes/format";
import { MISSED_ROLLS_ANCHOR } from "@/lib/classes/paths";
import { MISSED_ROLLS_DAYS } from "@/lib/classes/slots";
import type { MissedRoll } from "@/lib/data/attendance";
import type { SectionResult } from "@/lib/sections";

/** Quantas aulas ficam à vista; as demais ficam recolhidas. */
const VISIBLE = 6;

function MissedRollRow({ slug, item, today }: { slug: string; item: MissedRoll; today: string }) {
  const day = formatDayHeading(item.sessionDate, today);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4 has-[textarea]:items-start sm:px-6">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-bold wrap-anywhere">{item.className}</p>
        <p className="text-muted-foreground text-sm">
          {day}, <TimeRange start={item.startTime} end={item.endTime} />
        </p>
        <p className="text-muted-foreground mt-0.5 flex min-w-0 items-start gap-1.5 text-sm">
          <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 wrap-anywhere">
            {item.instructor ? `Professor: ${item.instructor.fullName}` : "Sem professor"}
          </span>
        </p>
        {item.action === "expired" ? (
          <p className="text-muted-foreground mt-1 flex items-start gap-1.5 text-sm">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Prazo do professor encerrado.
              <WritableOnly> Peça ao dono ou a um administrador para abrir.</WritableOnly>
            </span>
          </p>
        ) : null}
      </div>
      {item.action === "open" ? (
        <WritableOnly>
          <MissedRollActions
            slug={slug}
            rowId={item.key}
            classId={item.classId}
            scheduleId={item.scheduleId}
            sessionDate={item.sessionDate}
            context={`${item.className}, ${day}, ${formatTimeRange(item.startTime, item.endTime)}`}
          />
        </WritableOnly>
      ) : null}
    </li>
  );
}

/**
 * "Aulas sem chamada" (Sprint 15): as aulas da grade dos últimos dias em que ninguém abriu a chamada. Sem nenhuma,
 * a seção não aparece; se a leitura falhou, ela diz isso. O RowResults fica sempre na página: a última aula
 * resolvida leva a seção embora, e a resposta dela continua à vista.
 */
export function MissedRolls({
  slug,
  today,
  result,
}: {
  slug: string;
  today: string;
  result: SectionResult<MissedRoll[]>;
}) {
  const items = result.ok ? result.value : [];
  const rows = (part: readonly MissedRoll[]) =>
    part.map((item) => <MissedRollRow key={item.key} slug={slug} item={item} today={today} />);
  const more = items.slice(VISIBLE);

  return (
    <div className="min-w-0 empty:hidden">
      <RowResults present={items.map((item) => item.key)}>
        {!result.ok || items.length > 0 ? (
          <section
            id={MISSED_ROLLS_ANCHOR}
            aria-labelledby="missed-rolls-title"
            className="grid min-w-0 scroll-mt-6 gap-3"
          >
            <div>
              <h2 id="missed-rolls-title" className="text-xl font-extrabold tracking-[-0.02em]">
                Aulas sem chamada
              </h2>
              {result.ok ? (
                <p className="text-muted-foreground mt-1 text-sm text-pretty">
                  Aulas da grade dos últimos {MISSED_ROLLS_DAYS} dias em que ninguém abriu a
                  chamada. Elas não contam na frequência nem na graduação.
                  {items.some((item) => item.action === "open") ? (
                    <WritableOnly>
                      {" "}
                      Para fazer agora, copie do controle que vocês usam: quem ficar sem marcação
                      leva falta.
                    </WritableOnly>
                  ) : null}
                </p>
              ) : null}
            </div>
            {result.ok ? (
              <div className="bg-card shadow-card ring-foreground/[0.06] min-w-0 rounded-(--radius-card) ring-1">
                <ul className="divide-border/70 divide-y">{rows(items.slice(0, VISIBLE))}</ul>
                {more.length > 0 ? (
                  <details className="group/more border-border/70 border-t">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-bold sm:px-6 [&::-webkit-details-marker]:hidden">
                      {more.length === 1 ? "Mais 1 aula" : `Mais ${more.length} aulas`}
                      <ChevronDown
                        className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/more:rotate-180 motion-reduce:transition-none"
                        aria-hidden
                      />
                    </summary>
                    <ul className="divide-border/70 border-border/70 divide-y border-t">
                      {rows(more)}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : (
              <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
                <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Não foi possível carregar as aulas sem chamada agora. Recarregue a página para
                  tentar de novo.
                </span>
              </p>
            )}
          </section>
        ) : null}
      </RowResults>
    </div>
  );
}
