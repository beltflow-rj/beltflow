import { CalendarDays, ClipboardList, Clock, Eye, Plus } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { Beltinho } from "@/components/app/beltinho";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { FormPending, LinkPending } from "@/components/app/link-pending";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { RowResults } from "@/components/app/row-results";
import { AttendanceWeekStrip } from "@/components/classes/attendance-week-strip";
import { DaySlotCard } from "@/components/classes/day-slot-card";
import { DaySlotOpenForm } from "@/components/classes/day-slot-open-form";
import { MissedRolls } from "@/components/classes/missed-rolls";
import { NoClassLink } from "@/components/days/no-class-link";
import { OffDay } from "@/components/days/off-day";
import { RollLinkLabel } from "@/components/classes/roll-link-label";
import { RollNotice } from "@/components/classes/roll-notice";
import { TimeRange } from "@/components/classes/time-range";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CORRECTION_WINDOW_HOURS, todayIn } from "@/lib/classes/domain";
import {
  formatDateLong,
  formatDayHeading,
  formatTimeRange,
  WINDOW_EXPIRED_ASK_CLOSE,
  WINDOW_EXPIRED_TEXT,
} from "@/lib/classes/format";
import {
  attendancePath,
  classesPath,
  EXTRA_SESSION_ANCHOR,
  MISSED_ROLLS_ANCHOR,
  newClassPath,
  rollPath,
} from "@/lib/classes/paths";
import { ATTENDANCE_LOOKBACK_DAYS } from "@/lib/classes/slots";
import { requireAcademy } from "@/lib/data/academies";
import {
  listDaySlots,
  listMissedRolls,
  listOpenSessionsBefore,
  type OpenSessionItem,
} from "@/lib/data/attendance";
import { listClassOptions } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { isAcademyReadOnly } from "@/lib/data/subscription";
import { can } from "@/lib/permissions/roles";
import { emptySection, loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

import { dayHighlight, missedAround } from "./day-highlight";
import { attendanceDayHref, attendanceDayView, weekStripDays } from "./day-view";
import { ExtraSessionForm } from "./extra-session-form";

export const metadata: Metadata = { title: "Frequência" };

/** Quantos dias para trás a seção "Chamadas em aberto" olha. */
const OPEN_SESSIONS_DAYS = 7;

/** Âncora das chamadas em aberto. As outras, a Visão geral também usa (paths.ts). */
const OPEN_SESSIONS_ANCHOR = "chamadas-em-aberto";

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
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4 sm:px-6">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-bold wrap-anywhere">{item.className}</p>
        <p className="text-muted-foreground text-sm">
          {day}, <TimeRange start={item.startTime} end={item.endTime} />
        </p>
        {item.action === "view" ? (
          <p className="text-muted-foreground mt-1 flex items-start gap-1.5 text-sm">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
            {WINDOW_EXPIRED_TEXT} {WINDOW_EXPIRED_ASK_CLOSE}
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
            <RollLinkLabel>
              {item.action === "continue" ? "Continuar chamada" : "Ver chamada"}
            </RollLinkLabel>
            <span className="sr-only">
              : {item.className}, {when}
            </span>
            <LinkPending />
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
  // Um relógio só: as aulas do dia e o destaque precisam concordar sobre qual já acabou.
  const now = new Date();
  const today = todayIn(timezone, now);
  const view = attendanceDayView(sp.date, today);
  const isToday = view.date === today;
  // Pendências, para quem faz a chamada: as listas ficam na tela de hoje; nos outros dias, só o destaque fala delas, e a
  // falha das leituras não derruba a tela do dia.
  const openRolls = takesAttendance
    ? listOpenSessionsBefore(academy.id, today, { role, days: OPEN_SESSIONS_DAYS })
    : Promise.resolve([]);
  const [day, openBefore, missedRolls, classOptions, readOnly] = await Promise.all([
    listDaySlots(academy.id, timezone, view.date, { role, now }),
    isToday ? openRolls.then(emptySection) : loadSection(openRolls),
    // Falha sozinha também hoje: a seção diz que não carregou, e a chamada do dia continua.
    takesAttendance ? loadSection(listMissedRolls(academy.id, today, { role })) : null,
    takesAttendance ? listClassOptions(academy.id) : Promise.resolve([]),
    takesAttendance ? isAcademyReadOnly(academy.id) : false,
  ]);
  const openSessions = openBefore.ok ? openBefore.value : [];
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

  const highlight = dayHighlight({
    slots,
    openSessions: openSessions.filter((item) => item.sessionDate !== view.date).length,
    // Sem uma das duas leituras, não dá para dizer que está em dia.
    missed: openBefore.ok && missedRolls?.ok ? missedAround(missedRolls.value, view.date) : null,
    isToday,
    takesAttendance,
    readOnly,
    now,
  });
  /** O horário da aula que o destaque abre. */
  const opens = highlight?.action?.kind === "open" ? highlight.action.slot.scheduleId : null;
  /** Uma seção da tela de hoje, a partir de qualquer dia. */
  const onToday = (anchor: string) => `${isToday ? "" : attendancePath(slug)}#${anchor}`;
  const highlightAction =
    highlight?.action?.kind === "openSessions" ? (
      <HighlightLink href={onToday(OPEN_SESSIONS_ANCHOR)}>Ver as chamadas</HighlightLink>
    ) : highlight?.action?.kind === "missedRolls" ? (
      <HighlightLink href={onToday(MISSED_ROLLS_ANCHOR)}>
        {highlight.action.count === 1 ? "Ver qual foi" : "Ver quais foram"}
      </HighlightLink>
    ) : highlight?.action?.kind === "open" && opens ? (
      <DaySlotOpenForm
        key={opens}
        slug={slug}
        rowId={opens}
        classId={highlight.action.slot.classId}
        scheduleId={opens}
        sessionDate={highlight.action.slot.date}
        context={`${highlight.action.slot.className}, ${formatTimeRange(highlight.action.slot.startTime, highlight.action.slot.endTime)}`}
        tone="highlight"
      />
    ) : highlight?.action?.kind === "continue" ? (
      <HighlightLink href={rollPath(slug, highlight.action.sessionId)}>
        <RollLinkLabel>Continuar chamada</RollLinkLabel>
        <span className="sr-only">: {highlight.action.context}</span>
      </HighlightLink>
    ) : null;
  const extraSession = takesAttendance && classOptions.length > 0;
  // Sem dizer o prazo do professor, a dica mandava escolher um dia que o banco recusa.
  const extraDateHint = managesClasses ? (
    `Hoje ou até ${ATTENDANCE_LOOKBACK_DAYS} dias atrás.`
  ) : (
    <>
      Hoje ou até {CORRECTION_WINDOW_HOURS} horas depois do fim da aula.
      <WritableOnly> Passou disso, peça ao dono ou a um administrador.</WritableOnly>
    </>
  );

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Frequência"
        description={
          takesAttendance
            ? "Abra a aula, marque quem treinou e feche a chamada no fim. Cada toque já fica salvo."
            : "Aulas do dia e a situação de cada chamada. Só a equipe do tatame registra presença."
        }
        action={
          extraSession ? (
            <ActionLink href={`#${EXTRA_SESSION_ANCHOR}`} icon={<Plus aria-hidden />}>
              Nova aula extra
            </ActionLink>
          ) : null
        }
      />

      {/* Celular: a faixa dos dias vem antes, fora do cartão (os 7 dias cabem com 44 px cada).
          Computador largo: o dia à esquerda e o destaque à direita. */}
      <div
        className={cn(
          "grid items-start gap-6",
          highlight && "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)]",
        )}
      >
        <Card className="min-w-0 gap-5 max-sm:overflow-visible max-sm:bg-transparent max-sm:py-0 max-sm:shadow-none max-sm:ring-0 sm:px-6 xl:min-h-full">
          <nav aria-label="Escolher o dia" className="grid min-w-0 gap-5">
            <div className="flex items-center justify-between gap-3 max-sm:sr-only">
              <p className="text-lg font-extrabold tracking-[-0.02em]">Últimos 7 dias</p>
              <CalendarDays className="text-muted-foreground size-5" aria-hidden />
            </div>
            <AttendanceWeekStrip
              days={weekStripDays(view)}
              hrefFor={(date) => attendanceDayHref(slug, date, today)}
            />
            <Form action={attendancePath(slug)} className="flex flex-wrap items-end gap-2">
              <FormPending />
              <div className="grid min-w-0 flex-1 basis-40 gap-1.5">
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
                  className="h-11"
                />
              </div>
              <Button type="submit" variant="outline" className="h-11 px-4">
                <CalendarDays aria-hidden />
                Ver dia
              </Button>
            </Form>
          </nav>
        </Card>

        {/* A turma mudou de hora com a tela aberta: a aula sai do destaque, e a resposta fica no lugar. */}
        <div className="flex min-w-0 flex-col empty:hidden xl:min-h-full">
          <RowResults key={view.date} present={opens ? [opens] : []}>
            {highlight ? (
              <HighlightCard
                eyebrow={formatDateLong(view.date)}
                title={highlight.title}
                description={highlight.description}
                action={highlightAction}
                beltinho={{ pose: highlight.pose, decorative: true }}
                className="grow"
              />
            ) : null}
          </RowResults>
        </div>
      </div>

      {view.rejected ? (
        <RollNotice tone="warning">
          Escolha um dia entre hoje e {ATTENDANCE_LOOKBACK_DAYS} dias atrás. Mostrando hoje.
        </RollNotice>
      ) : null}

      {/* Chamada aberta de outro dia vem antes do dia: num dia cheio, ficaria escondida no fim. */}
      {isToday && openSessions.length > 0 ? (
        <section
          id={OPEN_SESSIONS_ANCHOR}
          aria-labelledby="open-sessions-title"
          className="grid min-w-0 scroll-mt-6 gap-3"
        >
          <div>
            <h2 id="open-sessions-title" className="text-xl font-extrabold tracking-[-0.02em]">
              Chamadas em aberto
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Aulas dos últimos {OPEN_SESSIONS_DAYS} dias que ainda não foram fechadas.
            </p>
          </div>
          <ul className="bg-card shadow-card ring-foreground/[0.06] divide-border/70 min-w-0 divide-y rounded-(--radius-card) ring-1">
            {openSessions.map((item) => (
              <OpenSessionRow key={item.sessionId} slug={slug} item={item} today={today} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="day-title" className="grid min-w-0 gap-3">
        <h2 id="day-title" className="text-xl font-extrabold tracking-[-0.02em]">
          {formatDayHeading(view.date, today)}
        </h2>
        {/* A turma mudou de hora com a tela aberta: a aula sai daqui, e a resposta fica. */}
        <RowResults key={view.date} present={slots.map((slot) => slot.key)}>
          {emptyReason === "no_class" ? null : slots.length === 0 ? (
            <div className="bg-card shadow-card ring-foreground/[0.06] grid justify-items-center gap-1 rounded-(--radius-card) p-8 text-center ring-1">
              <Beltinho pose="duvida" decorative small className="[--beltinho-size:7.5rem]" />
              <p className="mt-2 font-bold">
                {emptyReason === "schedules_start_later" && !noClasses
                  ? "Nenhuma aula registrada neste dia."
                  : "Nenhuma aula neste dia."}
              </p>
              <p className="text-muted-foreground max-w-[50ch] text-sm text-pretty">{emptyText}</p>
              {managesClasses ? (
                <Button asChild variant="outline" className="mt-4 h-11 px-4">
                  <Link href={noClasses ? newClassPath(slug) : classesPath(slug)}>
                    {noClasses ? "Cadastrar turma" : "Ver turmas"}
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="grid min-w-0 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {slots.map((slot) => (
                <DaySlotCard key={`${view.date}:${slot.key}`} slug={slug} slot={slot} />
              ))}
            </ul>
          )}
        </RowResults>
        <OffDay slug={slug} day={day} />
        {/* Depois das aulas: no alto, empurrava o botão da chamada para fora da primeira tela do celular. */}
        {day.off.length > 0 ? null : (
          <NoClassLink slug={slug} canManage={can.manageNoClassDays(role)} />
        )}
      </section>

      {/* A aula de hoje vem primeiro: na hora do treino, é ela que o professor procura. O destaque e a Visão geral
          trazem até aqui. */}
      {missedRolls && isToday ? (
        <MissedRolls
          slug={slug}
          today={today}
          result={missedRolls}
          canRegisterOff={can.manageNoClassDays(role)}
        />
      ) : null}

      {extraSession ? (
        <Card id={EXTRA_SESSION_ANCHOR} className="scroll-mt-6 sm:px-1">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg font-extrabold tracking-[-0.02em]">Aula extra</h2>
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
              dateHint={extraDateHint}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
