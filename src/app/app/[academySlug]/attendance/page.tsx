import { CalendarDays, ClipboardList, Clock, Eye } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";

import { DaySlotCard } from "@/components/classes/day-slot-card";
import { RollNotice } from "@/components/classes/roll-notice";
import { TimeRange } from "@/components/classes/time-range";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayIn } from "@/lib/classes/domain";
import { formatDayHeading, formatTimeRange } from "@/lib/classes/format";
import { attendancePath, classesPath, newClassPath, rollPath } from "@/lib/classes/paths";
import { ATTENDANCE_LOOKBACK_DAYS } from "@/lib/classes/slots";
import { requireAcademy } from "@/lib/data/academies";
import { listDaySlots, listOpenSessionsBefore, type OpenSessionItem } from "@/lib/data/attendance";
import { listClassOptions } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { cn } from "@/lib/utils";

import { attendanceDayHref, attendanceDayView } from "./day-view";
import { ExtraSessionForm } from "./extra-session-form";

export const metadata: Metadata = { title: "Chamada" };

/** Quantos dias para trás a seção "Chamadas em aberto" olha. */
const OPEN_SESSIONS_DAYS = 7;

function DayLink({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: string;
}) {
  return (
    <Button
      asChild
      variant={current ? "default" : "outline"}
      className={cn("h-11 px-4", current && "font-semibold")}
    >
      <Link href={href} aria-current={current ? "page" : undefined}>
        {children}
      </Link>
    </Button>
  );
}

function OpenSessionRow({
  slug,
  item,
  today,
}: {
  slug: string;
  item: OpenSessionItem;
  today: string;
}) {
  const day = formatDayHeading(item.sessionDate, today);
  const when = `${day}, ${formatTimeRange(item.startTime, item.endTime)}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold wrap-anywhere">{item.className}</p>
        <p className="text-muted-foreground text-sm">
          {day}, <TimeRange start={item.startTime} end={item.endTime} />
        </p>
        {item.action === "view" ? (
          <p className="text-muted-foreground mt-1 flex items-start gap-1.5 text-sm">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
            Prazo do professor encerrado. Peça ao dono ou a um administrador para fechar.
          </p>
        ) : null}
      </div>
      {item.action === "none" ? null : (
        <Button
          asChild
          variant={item.action === "continue" ? "default" : "outline"}
          className="h-11 w-full px-4 sm:w-fit"
        >
          <Link href={rollPath(slug, item.sessionId)}>
            {item.action === "continue" ? <ClipboardList aria-hidden /> : <Eye aria-hidden />}
            {item.action === "continue" ? "Continuar chamada" : "Ver chamada"}
            <span className="sr-only">
              : {item.className}, {when}
            </span>
          </Link>
        </Button>
      )}
    </li>
  );
}

export default async function AttendancePage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/attendance">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  const slug = academy.slug;
  // A interface só esconde o que o papel não usa; quem decide de fato são o RLS e as RPCs.
  const takesAttendance = can.takeAttendance(role);
  const managesClasses = can.manageClasses(role);

  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const view = attendanceDayView(sp.date, today);
  const [day, openSessions, classOptions] = await Promise.all([
    listDaySlots(academy.id, timezone, view.date, { role }),
    // Pendências: só na tela de hoje, para quem faz a chamada.
    takesAttendance && view.date === today
      ? listOpenSessionsBefore(academy.id, today, { role, days: OPEN_SESSIONS_DAYS })
      : Promise.resolve([]),
    takesAttendance ? listClassOptions(academy.id) : Promise.resolve([]),
  ]);
  const { slots, emptyReason } = day;
  const noClasses = takesAttendance && classOptions.length === 0;
  // Dia vazio: o texto diz o motivo certo. Horário cadastrado depois desta data não vale para ela.
  const emptyText = noClasses
    ? managesClasses
      ? "Cadastre as turmas e a grade semanal para as aulas aparecerem aqui."
      : "Ainda não há turmas cadastradas. Fale com o dono ou um administrador."
    : emptyReason === "schedules_start_later"
      ? takesAttendance
        ? "Os horários da grade só valem a partir do dia em que foram cadastrados. Se houve treino, abra uma aula extra."
        : "Os horários da grade só valem a partir do dia em que foram cadastrados."
      : takesAttendance
        ? "Nenhuma turma tem aula na grade neste dia da semana. Se houve treino fora da grade, abra uma aula extra."
        : "Nenhuma turma tem aula na grade neste dia da semana.";

  return (
    <div className="mt-2 grid gap-6">
      <div className="min-w-0">
        <h1 className="text-3xl break-words">Chamada</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {takesAttendance
            ? "Abra a aula e marque quem treinou. Cada toque já fica salvo."
            : "Aulas do dia e a situação de cada chamada. Só a equipe do tatame registra presença."}
        </p>
      </div>

      <nav aria-label="Escolher o dia" className="flex flex-wrap items-end gap-2">
        <DayLink
          href={attendanceDayHref(slug, view.yesterday, today)}
          current={view.current === "yesterday"}
        >
          Ontem
        </DayLink>
        <DayLink href={attendanceDayHref(slug, today, today)} current={view.current === "today"}>
          Hoje
        </DayLink>
        <Form action={attendancePath(slug)} className="flex items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="attendance-day">Outro dia</Label>
            <Input
              key={view.date}
              id="attendance-day"
              name="date"
              type="date"
              min={view.bounds.min}
              max={view.bounds.max}
              defaultValue={view.date}
              required
              className="h-11 w-44"
            />
          </div>
          <Button type="submit" variant="outline" className="h-11 px-4">
            <CalendarDays aria-hidden />
            Ver dia
          </Button>
        </Form>
      </nav>

      {view.rejected ? (
        <RollNotice tone="warning">
          Escolha um dia entre hoje e {ATTENDANCE_LOOKBACK_DAYS} dias atrás. Mostrando hoje.
        </RollNotice>
      ) : null}

      {/* Pendências de dias anteriores vêm antes do dia: num dia cheio, ficariam escondidas no fim. */}
      {openSessions.length > 0 ? (
        <section aria-labelledby="open-sessions-title" className="grid min-w-0 gap-3">
          <div>
            <h2 id="open-sessions-title" className="text-xl">
              Chamadas em aberto
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Aulas dos últimos {OPEN_SESSIONS_DAYS} dias que ainda não foram fechadas.
            </p>
          </div>
          <ul className="bg-card min-w-0 divide-y rounded-xl border">
            {openSessions.map((item) => (
              <OpenSessionRow key={item.sessionId} slug={slug} item={item} today={today} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="day-title" className="grid min-w-0 gap-3">
        <h2 id="day-title" className="text-xl">
          {formatDayHeading(view.date, today)}
        </h2>
        {slots.length === 0 ? (
          <div className="bg-card rounded-xl border p-8 text-center">
            <p className="font-semibold">
              {emptyReason === "schedules_start_later" && !noClasses
                ? "Nenhuma aula registrada neste dia."
                : "Nenhuma aula neste dia."}
            </p>
            <p className="text-muted-foreground mt-1 text-sm">{emptyText}</p>
            {managesClasses ? (
              <Button asChild variant="outline" className="mt-4 h-11 px-4">
                <Link href={noClasses ? newClassPath(slug) : classesPath(slug)}>
                  {noClasses ? "Cadastrar turma" : "Ver turmas"}
                </Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="grid min-w-0 gap-3 md:grid-cols-2">
            {slots.map((slot) => (
              <DaySlotCard key={`${view.date}:${slot.key}`} slug={slug} slot={slot} />
            ))}
          </ul>
        )}
      </section>

      {takesAttendance && classOptions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Aula extra</h2>
            </CardTitle>
            <CardDescription>
              Treino fora da grade (aulão, reposição): abra a chamada com turma, dia e horário.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ExtraSessionForm
              key={view.date}
              slug={slug}
              classes={classOptions}
              defaultDate={view.date}
              bounds={view.bounds}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
