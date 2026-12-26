import { CalendarOff, ChevronDown } from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { LinkPending } from "@/components/app/link-pending";
import { DaySlotOpenForm } from "@/components/classes/day-slot-open-form";
import { TimeRange } from "@/components/classes/time-range";
import { formatTimeRange } from "@/lib/classes/format";
import type { DaySlots } from "@/lib/data/attendance";
import { noClassPath, offDayLines } from "@/lib/days/domain";

const linkClass =
  "text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center rounded-full text-sm font-bold underline underline-offset-4 outline-none focus-visible:ring-3";

/**
 * O dia sem aula na tela Frequência (Sprint 19b): o que foi registrado e, recolhidos, os horários que a grade teria. Se
 * houve treino mesmo assim, a chamada abre por aqui, com o aviso antes (openSessionAction).
 */
export function OffDay({ slug, day }: { slug: string; day: Pick<DaySlots, "off" | "offPeriods"> }) {
  if (day.off.length === 0) return null;
  const open = day.off.filter((slot) => slot.action === "open" && slot.scheduleId);
  return (
    <div className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-(--radius-card) p-5 ring-1 sm:p-6">
      <div className="flex min-w-0 items-start gap-3">
        <CalendarOff className="text-info mt-0.5 size-5 shrink-0" aria-hidden />
        <div className="grid min-w-0 gap-1">
          {offDayLines(day.off, day.offPeriods).map((line) => (
            <p key={line} className="text-pretty wrap-anywhere">
              {line}
            </p>
          ))}
          <Link href={noClassPath(slug)} className={linkClass}>
            Ver dias sem aula
            <LinkPending />
          </Link>
        </div>
      </div>
      {open.length > 0 ? (
        <WritableOnly>
          <details className="group/off border-border/70 border-t pt-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
              Houve treino mesmo assim?
              <ChevronDown
                className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open/off:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <ul className="divide-border/70 divide-y">
              {open.map((slot) => (
                <li
                  key={slot.key}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                >
                  <p className="min-w-0 flex-1 basis-40 wrap-anywhere">
                    <span className="font-bold">{slot.className}</span>{" "}
                    <span className="text-muted-foreground text-sm">
                      <TimeRange start={slot.startTime} end={slot.endTime} />
                    </span>
                  </p>
                  <DaySlotOpenForm
                    slug={slug}
                    rowId={slot.key}
                    classId={slot.classId}
                    scheduleId={slot.scheduleId!}
                    extra={
                      slot.offGrid
                        ? { startTime: slot.startTime, durationMinutes: slot.durationMinutes }
                        : undefined
                    }
                    sessionDate={slot.date}
                    context={`${slot.className}, ${formatTimeRange(slot.startTime, slot.endTime)}`}
                    className="has-[[role=alert]]:basis-full"
                  />
                </li>
              ))}
            </ul>
          </details>
        </WritableOnly>
      ) : null}
    </div>
  );
}
