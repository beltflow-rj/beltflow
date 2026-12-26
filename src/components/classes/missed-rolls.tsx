import { TriangleAlert, UserRound } from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { RowResults } from "@/components/app/row-results";
import { MaybeDone } from "@/components/classes/maybe-done";
import { MissedRollActions } from "@/components/classes/missed-roll-actions";
import { MissedRollList } from "@/components/classes/missed-roll-list";
import { TimeRange } from "@/components/classes/time-range";
import { WindowExpired } from "@/components/classes/window-expired";
import { formatDayHeading, formatTimeRange } from "@/lib/classes/format";
import { MISSED_ROLLS_ANCHOR } from "@/lib/classes/paths";
import { MISSED_ROLLS_DAYS } from "@/lib/classes/slots";
import type { MissedRoll } from "@/lib/data/attendance";
import { noClassPath } from "@/lib/days/domain";
import type { SectionResult } from "@/lib/sections";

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
        {item.maybeDoneAt ? (
          <MaybeDone at={item.maybeDoneAt} className="mt-1">
            {item.action === "open" ? "Se for a mesma aula, toque em Não houve aula." : null}
          </MaybeDone>
        ) : null}
        {item.action === "expired" ? <WindowExpired className="mt-1" /> : null}
      </div>
      {item.action === "open" ? (
        <WritableOnly>
          <MissedRollActions
            slug={slug}
            rowId={item.key}
            classId={item.classId}
            scheduleId={item.scheduleId}
            extra={
              item.offGrid
                ? { startTime: item.startTime, durationMinutes: item.durationMinutes }
                : undefined
            }
            reason={item.maybeDoneAt ? `A aula deste dia foi às ${item.maybeDoneAt}.` : undefined}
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
  canRegisterOff = false,
}: {
  slug: string;
  today: string;
  result: SectionResult<MissedRoll[]>;
  /** Quem vê registra dias sem aula (can.manageNoClassDays): recesso e feriado saem de uma vez. */
  canRegisterOff?: boolean;
}) {
  const items = result.ok ? result.value : [];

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
              <h2
                id="missed-rolls-title"
                className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
              >
                Aulas sem chamada
                {result.ok ? (
                  <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                    {items.length}
                  </span>
                ) : null}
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
              {canRegisterOff && items.length > 1 ? (
                <WritableOnly>
                  <p className="mt-1 text-sm text-pretty">
                    Foi feriado ou recesso?{" "}
                    <Link
                      href={noClassPath(slug)}
                      className="text-action-ink focus-visible:ring-ring/50 -my-3 inline-flex min-h-11 items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
                    >
                      Registre os dias sem aula de uma vez
                    </Link>
                  </p>
                </WritableOnly>
              ) : null}
            </div>
            {result.ok ? (
              <MissedRollList
                rows={items.map((item) => ({
                  key: item.key,
                  row: <MissedRollRow slug={slug} item={item} today={today} />,
                }))}
              />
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
