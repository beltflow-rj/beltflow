import { ArrowLeft, CalendarOff, ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { NoClassDesk, NoClassRows } from "@/components/days/no-class-desk";
import { NoClassForm } from "@/components/days/no-class-form";
import { UndoNoClass } from "@/components/days/undo-no-class";
import { addNoClassDaysAction, removeNoClassDaysAction } from "@/features/days/actions";
import { addDaysIso, todayIn } from "@/lib/classes/domain";
import { classesPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { listClassOptions } from "@/lib/data/classes";
import { listNoClassPeriods, noClassGrid } from "@/lib/data/days";
import { getAcademySettings } from "@/lib/data/students";
import {
  longRangeText,
  NO_CLASS_PAST_DAYS,
  noClassBounds,
  type NoClassPeriod,
} from "@/lib/days/domain";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Dias sem aula" };

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);

function PeriodRow({
  slug,
  period,
  classNames,
  canManage,
}: {
  slug: string;
  period: NoClassPeriod;
  classNames: ReadonlyMap<string, string>;
  canManage: boolean;
}) {
  const names = period.classIds?.flatMap((id) => classNames.get(id) ?? []) ?? [];
  // A turma arquivada depois não está na lista de nomes.
  const archived = (period.classIds?.length ?? 0) - names.length;
  const who =
    period.classIds === null
      ? "Toda a academia"
      : [
          ...names,
          archived > 0
            ? archived === 1
              ? "1 turma arquivada"
              : `${archived} turmas arquivadas`
            : null,
        ]
          .filter(Boolean)
          .join(", ");
  return (
    <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
        <p className="font-bold text-pretty">
          {capitalize(longRangeText(period.startsOn, period.endsOn))}
        </p>
        <p className="text-sm wrap-anywhere">{who}</p>
        {period.reason ? (
          <p className="text-muted-foreground text-sm wrap-anywhere">{period.reason}</p>
        ) : null}
      </div>
      {canManage ? (
        <WritableOnly>
          <UndoNoClass
            period={period}
            action={removeNoClassDaysAction.bind(null, slug, period.id)}
          />
        </WritableOnly>
      ) : null}
    </li>
  );
}

/**
 * Dias sem aula (Sprint 19b): feriado, recesso ou viagem do professor, de um dia a outro, para a academia toda ou
 * algumas turmas. Dono e administrador registram e desfazem; a equipe inteira vê o que foi registrado. O dia sai da
 * agenda, das aulas sem chamada, do prazo do aviso de sumiço e do próximo treino do portal.
 */
export default async function NoClassDaysPage({
  params,
}: PageProps<"/app/[academySlug]/classes/no-class-days">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const slug = academy.slug;
  const canManage = can.manageNoClassDays(membership.role);
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const [periods, classes, preview] = await Promise.all([
    listNoClassPeriods(academy.id, { from: addDaysIso(today, -NO_CLASS_PAST_DAYS) }),
    listClassOptions(academy.id),
    canManage ? noClassGrid(academy.id, today) : null,
  ]);
  const classNames = new Map(classes.map((c) => [c.id, c.name]));
  const ahead = periods.filter((period) => period.endsOn >= today);
  const past = periods.filter((period) => period.endsOn < today).reverse();
  const row = (period: NoClassPeriod) => (
    <PeriodRow
      key={period.id}
      slug={slug}
      period={period}
      classNames={classNames}
      canManage={canManage}
    />
  );

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <Link
        href={classesPath(slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Turmas
        <LinkPending />
      </Link>
      <PageHeader
        title="Dias sem aula"
        description="Feriado, recesso ou viagem. Esses dias saem da agenda, das aulas sem chamada e do próximo treino no portal, e não contam no aviso de sumiço."
      />

      <NoClassDesk>
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {preview ? (
            <SectionCard icon={<CalendarOff />} title="Registrar">
              <NoClassForm
                action={addNoClassDaysAction.bind(null, slug)}
                classes={classes}
                bounds={noClassBounds(today)}
                today={today}
                grid={preview.grid}
                held={preview.held}
                periods={periods}
              />
            </SectionCard>
          ) : null}

          <SectionCard icon={<CalendarOff />} tone="green" title="Registrados">
            <NoClassRows present={periods.map((period) => period.id)}>
              {ahead.length === 0 ? (
                <p className="text-muted-foreground text-sm text-pretty">
                  Nenhum dia sem aula daqui para a frente.
                  {canManage ? null : " Quem registra é o dono ou um administrador."}
                </p>
              ) : (
                <ul className="divide-border/70 min-w-0 divide-y">{ahead.map(row)}</ul>
              )}
              {past.length > 0 ? (
                <details className="group/past border-border/70 mt-4 border-t pt-1">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
                    {`Já passaram (${past.length})`}
                    <ChevronDown
                      className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open/past:rotate-180 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </summary>
                  <ul className="divide-border/70 min-w-0 divide-y pt-3">{past.map(row)}</ul>
                </details>
              ) : null}
            </NoClassRows>
          </SectionCard>
        </div>
      </NoClassDesk>
    </div>
  );
}
