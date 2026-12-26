import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Info,
  MailPlus,
  Pencil,
  TriangleAlert,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { ClassArchiveControl } from "@/components/classes/class-archive-control";
import {
  ageRangeWarning,
  formatEnrollmentCount,
  formatSessionCounts,
  instructorName,
  notTrainingNote,
  toEnrollListItems,
} from "@/components/classes/class-view";
import { EnrollList } from "@/components/classes/enroll-list";
import { EnrollSearch } from "@/components/classes/enroll-search";
import { SessionStatusBadge } from "@/components/classes/session-status-badge";
import { ScheduleSummary, TimeRange } from "@/components/classes/time-range";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { enrollmentStartRange, WEEKDAY_LABELS } from "@/lib/classes/domain";
import {
  ARCHIVED_CLASS_TEXT,
  formatClassAudience,
  formatDayHeading,
  formatStudentCount,
  formatTimeRange,
} from "@/lib/classes/format";
import { attendancePath, classesPath, editClassPath, rollPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { openRollsOn } from "@/lib/data/attendance";
import {
  CLASS_RECENT_SESSIONS,
  type ClassSessionSummary,
  ELIGIBLE_STUDENT_STATUSES,
  getClass,
} from "@/lib/data/classes";
import { listPlannedAbsences } from "@/lib/data/days";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import type { StudentStatus } from "@/lib/students/domain";
import { portalInvitesPath } from "@/lib/students/portal-people";
import { cn } from "@/lib/utils";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Turma" };

/** Âncora do cartão "Matricular aluno" (atalho no topo da página quando a lista é longa). */
const ENROLL_ANCHOR = "matricular-aluno";

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <CardTitle>
      <h2 className="text-lg font-extrabold tracking-[-0.02em]">{children}</h2>
    </CardTitle>
  );
}

function Callout({ tone, children }: { tone: "info" | "warning"; children: ReactNode }) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div role="status" className="bg-muted flex items-start gap-2 rounded-2xl p-3.5 text-sm">
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-info" : "text-warning")}
        aria-hidden
      />
      <p>{children}</p>
    </div>
  );
}

/** Dados de uma linha de "Últimas aulas": data, horário, professor, estado e (staff) marcações. */
function SessionSummary({ session, today }: { session: ClassSessionSummary; today: string }) {
  const instructor = instructorName(session.instructor);
  const details = [
    session.isExtra ? "aula extra" : null,
    instructor ? `Professor: ${instructor}` : "Sem professor",
  ].filter((part): part is string => part !== null);
  return (
    <span className="grid min-w-0 flex-1 gap-1">
      <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <span className="font-semibold">{formatDayHeading(session.sessionDate, today)}</span>
        <SessionStatusBadge
          status={session.status}
          detail={session.status === "cancelled" ? session.cancelReason : null}
        />
      </span>
      <span className="text-muted-foreground text-sm tabular-nums">
        <TimeRange start={session.startTime} end={session.endTime} />, {details.join(", ")}
      </span>
      {session.counts && session.status !== "cancelled" ? (
        <span className="text-sm tabular-nums">{formatSessionCounts(session.counts)}</span>
      ) : null}
    </span>
  );
}

export default async function ClassPage({
  params,
}: PageProps<"/app/[academySlug]/classes/[classId]">) {
  const { academySlug, classId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const id = uuidSchema.safeParse(classId);
  if (!id.success) notFound();

  // A interface só esconde o que o papel não pode usar; quem decide de fato são o RLS e as RPCs.
  const role = membership.role;
  const cls = await getClass(academy.id, id.data, { role });
  if (!cls) notFound();

  const slug = academy.slug;
  const canManage = can.manageClasses(role);
  // Turma arquivada é só consulta: sem matrícula nova nem remoção (só dono e admin desarquivam).
  const canEnroll = can.manageEnrollments(role) && !cls.archived;
  // Quem já está marcado na chamada aberta de hoje: a confirmação de remover não manda marcar de novo. Falha sozinha.
  const openRolls = canEnroll
    ? await loadSection(openRollsOn(academy.id, cls.today, [cls.id]))
    : null;
  // Ausência combinada (Sprint 19b): o financeiro não vê. Falha sozinha.
  const planned = can.managePlannedAbsence(role)
    ? await loadSection(
        listPlannedAbsences(
          academy.id,
          cls.today,
          cls.enrollments.map((e) => e.studentId),
        ),
      )
    : null;
  // Sprint 10c (D-10c-1): dono e admin escolhem "A partir de", até 30 dias para trás.
  const startRange = can.backdateEnrollments(role) ? enrollmentStartRange(cls.today) : null;
  const seeDetails = can.seeAttendanceDetails(role);
  const ageWarning = ageRangeWarning(cls.minAge, cls.maxAge);
  const eligible: readonly StudentStatus[] = ELIGIBLE_STUDENT_STATUSES;
  // Mesma contagem da lista de turmas: quem pode treinar (não arquivado; experimental, ativo ou afastado).
  const training = cls.enrollments.filter(
    (e) => !e.archived && eligible.includes(e.studentStatus),
  ).length;
  const notTraining = notTrainingNote(cls.enrollments.length - training);
  const instructor = instructorName(cls.defaultInstructor);
  const listHref = cls.archived ? `${classesPath(slug)}?archived=1` : classesPath(slug);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-action-ink focus-visible:ring-ring/50 -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3 lg:-mb-4"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {cls.archived ? "Turmas arquivadas" : "Turmas"}
      </Link>

      {cls.archived ? (
        <Callout tone="warning">
          {ARCHIVED_CLASS_TEXT}
          {canManage ? null : " Para desarquivar, fale com o dono ou um administrador."}
        </Callout>
      ) : null}

      <div className="grid min-w-0 gap-4">
        <PageHeader
          title={cls.name}
          description={formatClassAudience(cls.audience, cls.minAge, cls.maxAge)}
          action={
            canEnroll && cls.enrollments.length > 0 ? (
              <ActionLink href={`#${ENROLL_ANCHOR}`} icon={<UserPlus aria-hidden />}>
                Matricular aluno
              </ActionLink>
            ) : null
          }
        />
        {/* Ações secundárias numa linha própria: no celular, quebram sem alargar a página. */}
        {canManage ? (
          <div className="flex min-w-0 flex-wrap items-start gap-3">
            {cls.archived ? null : (
              <Button asChild variant="outline" className="h-11 px-4">
                <Link href={editClassPath(slug, cls.id)}>
                  <Pencil aria-hidden />
                  Editar turma
                </Link>
              </Button>
            )}
            {can.managePortalAccess(role) && !cls.archived && training > 0 ? (
              <WritableOnly>
                <Button asChild variant="outline" className="h-11 px-4">
                  <Link href={portalInvitesPath(slug, cls.id)}>
                    <MailPlus aria-hidden />
                    Convidar para o portal
                  </Link>
                </Button>
              </WritableOnly>
            ) : null}
            <ClassArchiveControl slug={slug} classId={cls.id} archived={cls.archived} />
          </div>
        ) : null}
        <ul className="flex min-w-0 flex-wrap gap-2 text-sm">
          <li className="bg-card shadow-card ring-foreground/[0.06] flex min-w-0 items-start gap-2 rounded-2xl px-3.5 py-2 ring-1">
            <CalendarDays className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="min-w-0 tabular-nums">
              <ScheduleSummary schedules={cls.schedules} />
            </span>
          </li>
          <li className="bg-card shadow-card ring-foreground/[0.06] flex min-w-0 items-start gap-2 rounded-2xl px-3.5 py-2 ring-1">
            <User className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              {instructor ? `Professor padrão: ${instructor}` : "Sem professor padrão"}
            </span>
          </li>
          <li className="bg-card shadow-card ring-foreground/[0.06] flex items-start gap-2 rounded-2xl px-3.5 py-2 ring-1">
            <Users className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="tabular-nums">{formatEnrollmentCount(training, cls.capacity)}</span>
          </li>
        </ul>
      </div>

      {/*
        Celular: uma coluna, na ordem alunos, matrícula, grade e últimas aulas.
        Telas grandes: alunos, matrícula e últimas aulas à esquerda; a grade à direita, ocupando as
        duas linhas (a linha 2 é 1fr, então a coluna da direita não abre espaço entre os cartões).
      */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="grid min-w-0 gap-6 lg:col-start-1 lg:row-start-1">
          <Card>
            <CardHeader>
              <SectionTitle>Alunos matriculados</SectionTitle>
              {cls.enrollments.length > 0 ? (
                <CardDescription>{formatStudentCount(cls.enrollments.length)}</CardDescription>
              ) : null}
            </CardHeader>
            <CardContent className="grid gap-4">
              <EnrollList
                slug={slug}
                classId={cls.id}
                enrollments={toEnrollListItems(
                  cls.id,
                  cls.enrollments,
                  openRolls?.ok ? openRolls.value : new Map(),
                  planned?.ok ? planned.value : undefined,
                )}
                canRemove={canEnroll}
                ageWarning={ageWarning}
              />
              {notTraining ? <p className="text-muted-foreground text-sm">{notTraining}</p> : null}
            </CardContent>
          </Card>

          {canEnroll ? (
            <Card id={ENROLL_ANCHOR} className="scroll-mt-6">
              <CardHeader>
                <SectionTitle>Matricular aluno</SectionTitle>
                <CardDescription>
                  {startRange
                    ? "A matrícula vale a partir da data escolhida."
                    : "A matrícula vale a partir de hoje e o aluno já entra na chamada."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <EnrollSearch
                  slug={slug}
                  classId={cls.id}
                  ageWarning={ageWarning}
                  startRange={startRange}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-6 lg:col-start-2 lg:row-[1/span_2]">
          <Card>
            <CardHeader>
              <SectionTitle>Grade</SectionTitle>
              <CardDescription>Horário local da academia.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {cls.schedules.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Sem horários na grade. A turma só entra na chamada como aula extra.
                </p>
              ) : (
                <ul className="divide-y">
                  {cls.schedules.map((s) => (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0"
                    >
                      <span className="font-semibold">
                        {WEEKDAY_LABELS[s.weekday] ?? s.weekday}
                      </span>
                      <span className="text-sm tabular-nums">
                        {formatTimeRange(s.startTime, s.endTime)}{" "}
                        <span className="text-muted-foreground">({s.durationMinutes} min)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {canManage && !cls.archived ? (
                <Link
                  href={editClassPath(slug, cls.id)}
                  className="text-action-ink inline-flex min-h-11 w-fit items-center text-sm font-bold underline underline-offset-4"
                >
                  Mudar a grade
                </Link>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="grid min-w-0 gap-6 lg:col-start-1 lg:row-start-2">
          <Card>
            <CardHeader>
              <SectionTitle>Últimas aulas</SectionTitle>
              {seeDetails && cls.recentSessions.length > 0 ? (
                <CardDescription>Abra uma aula para ver a chamada.</CardDescription>
              ) : null}
            </CardHeader>
            <CardContent className="grid gap-3">
              {cls.recentSessions.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Nenhuma aula registrada ainda. A aula entra aqui quando alguém abre a chamada.
                </p>
              ) : (
                <ul className="grid min-w-0 divide-y">
                  {cls.recentSessions.map((s) => (
                    <li key={s.id} className="min-w-0 py-1 first:pt-0 last:pb-0">
                      {seeDetails ? (
                        <Link
                          href={rollPath(slug, s.id)}
                          className="hover:bg-muted/60 focus-visible:bg-muted/60 -mx-2 flex min-w-0 items-center gap-3 rounded-lg px-2 py-2.5"
                        >
                          <SessionSummary session={s} today={cls.today} />
                          <ChevronRight
                            className="text-muted-foreground size-4 shrink-0"
                            aria-hidden
                          />
                        </Link>
                      ) : (
                        <div className="flex min-w-0 py-2.5">
                          <SessionSummary session={s} today={cls.today} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {cls.recentSessions.length >= CLASS_RECENT_SESSIONS ? (
                <p className="text-muted-foreground text-xs">
                  Mostrando as {CLASS_RECENT_SESSIONS} aulas mais recentes.
                </p>
              ) : null}
              {can.takeAttendance(role) && !cls.archived ? (
                <Link
                  href={attendancePath(slug)}
                  className="text-action-ink inline-flex min-h-11 w-fit items-center text-sm font-bold underline underline-offset-4"
                >
                  Ir para a Frequência de hoje
                </Link>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
