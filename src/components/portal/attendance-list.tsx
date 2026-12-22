import { CalendarCheck2, CircleCheck, CircleSlash, CircleX, ListChecks } from "lucide-react";

import { SectionCard } from "@/components/app/section-card";
import { StatCard } from "@/components/app/stat-card";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { ATTENDANCE_STATUS_LABELS, type AttendanceStatus } from "@/lib/classes/domain";
import { formatDateLong } from "@/lib/classes/format";
import type { PortalAttendanceEntry } from "@/lib/data/portal";

import { PortalEmptyState } from "./portal-empty";
import { formatClassCount, formatMonthHeading, formatRate, hhmm } from "./view";

export type AttendancePeriod = { rate: number | null; present: number; total: number };

/**
 * Cor de cada marcação, como na chamada da equipe (design v2): Presente em verde, Falta em laranja
 * (não em vermelho: falta não é erro) e Justificada em azul. Sempre com ícone e texto.
 */
const STATUS_STYLE: Record<
  AttendanceStatus,
  { tone: StatusTone; icon: typeof CircleCheck; className?: string }
> = {
  present: { tone: "active", icon: CircleCheck },
  absent: { tone: "danger", icon: CircleX, className: "bg-action-soft text-action-ink" },
  excused: { tone: "info", icon: CircleSlash },
};

function PeriodCard({ title, period }: { title: string; period: AttendancePeriod }) {
  const rate = formatRate(period.rate);
  return (
    <StatCard
      headingLevel={2}
      title={title}
      icon={<ListChecks />}
      tone="green"
      value={rate ?? undefined}
      unit={rate ? "de presença" : undefined}
      support={
        period.total
          ? `${period.present} ${period.present === 1 ? "presença" : "presenças"} em ${formatClassCount(period.total).toLocaleLowerCase("pt-BR")}`
          : "Nenhuma presença ou falta em chamada fechada no período."
      }
    />
  );
}

/** Frequência: o percentual de 30 e de 90 dias e as aulas dos últimos 90 dias, por mês. */
export function PortalAttendance({
  last30,
  last90,
  entries,
}: {
  last30: AttendancePeriod;
  last90: AttendancePeriod;
  entries: readonly PortalAttendanceEntry[];
}) {
  const sorted = [...entries].sort(
    (a, b) => b.date.localeCompare(a.date) || b.startsAt.localeCompare(a.startsAt),
  );
  const months = new Map<string, PortalAttendanceEntry[]>();
  for (const entry of sorted) {
    const key = entry.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), entry]);
  }
  return (
    <div className="grid gap-5 lg:gap-6">
      <div className="grid gap-5 sm:grid-cols-2 lg:gap-6">
        <PeriodCard title="Últimos 30 dias" period={last30} />
        <PeriodCard title="Últimos 90 dias" period={last90} />
      </div>
      {sorted.length === 0 ? (
        <PortalEmptyState
          title="Nenhuma aula nos últimos 90 dias"
          description="Quando a academia fizer a chamada de uma aula da turma, ela aparece aqui."
        />
      ) : (
        <SectionCard
          title="Aulas"
          icon={<CalendarCheck2 />}
          description="Últimos 90 dias, da mais recente para a mais antiga"
          contentClassName="grid gap-6"
        >
          {[...months.entries()].map(([month, list]) => (
            <section key={month} aria-label={formatMonthHeading(month)} className="grid gap-2">
              <h3 className="text-muted-foreground text-sm font-bold">
                {formatMonthHeading(month)}
              </h3>
              <ul className="divide-border/80 grid divide-y">
                {list.map((entry) => {
                  const style = STATUS_STYLE[entry.status];
                  return (
                    <li
                      key={`${entry.date}-${entry.startsAt}-${entry.className}`}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3"
                    >
                      <div className="grid min-w-0">
                        <p className="font-semibold first-letter:uppercase">
                          <time dateTime={entry.date}>{formatDateLong(entry.date)}</time>
                        </p>
                        <p className="text-muted-foreground text-sm break-words">
                          {entry.className}, {hhmm(entry.startsAt)}
                        </p>
                      </div>
                      <StatusPill tone={style.tone} icon={style.icon} className={style.className}>
                        {ATTENDANCE_STATUS_LABELS[entry.status]}
                      </StatusPill>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </SectionCard>
      )}
    </div>
  );
}
