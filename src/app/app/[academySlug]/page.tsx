import { ArrowUpRight, UserCog, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { GROUP_ORDER, readyText } from "@/components/actions/view";
import { DoneNotice } from "@/components/app/done-notice";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { RowResults } from "@/components/app/row-results";
import { StatCard } from "@/components/app/stat-card";
import { DaySlotSummary } from "@/components/classes/day-slot-card";
import { DaySlotOpenForm } from "@/components/classes/day-slot-open-form";
import { RollNotice } from "@/components/classes/roll-notice";
import { AcademyDashboard } from "@/components/finance/dashboard/dashboard-cards";
import { LeadsHomeCard, LeadsSpamNotice } from "@/components/leads/home-card";
import { WeekHomeCard, WeekHomeCardLoading } from "@/components/days/week-home-card";
import { DismissOnboardingForm } from "@/components/onboarding/dismiss-form";
import { OnboardingCard } from "@/components/onboarding/onboarding-card";
import { PortalWaitingNotice } from "@/components/portal-access/waiting-notice";
import { hasDashboard } from "@/components/finance/dashboard/model";
import { ReceiveShortcut } from "@/components/finance/receive/home-shortcut";
import { ToCompleteNotice } from "@/components/students/to-complete-notice";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { alertPath } from "@/lib/actions/domain";
import { dismissOnboardingAction } from "@/features/onboarding/actions";
import {
  addDaysIso,
  formatTimeInZone,
  minutesOfDay,
  sessionEndsAt,
  sessionWindowEndsAt,
  todayIn,
} from "@/lib/classes/domain";
import { formatDateLong, formatTimeRange, formatWeekdayDate } from "@/lib/classes/format";
import { attendancePath, classesPath, missedRollsPath, rollPath } from "@/lib/classes/paths";
import { pickHomeSlots, zonedInstant } from "@/lib/classes/slots";
import { CONTRACT_DONE_PARAM, CONTRACT_DONE_TEXT } from "@/lib/contract/domain";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { alertCounts, linkedInstructorId, listAlerts, refreshAlerts } from "@/lib/data/actions";
import {
  type DaySlot,
  listDaySlots,
  listMissedRolls,
  listOpenSessionsBefore,
} from "@/lib/data/attendance";
import { getLeadsSummary } from "@/lib/data/leads";
import { noticeInviteText } from "@/lib/data/notices";
import { academyOnboarding, onboardingVisible } from "@/lib/data/onboarding";
import { countGuardiansWaiting } from "@/lib/data/portal-access";
import { countStudents, countToComplete, getAcademySettings } from "@/lib/data/students";
import { isAcademyReadOnly } from "@/lib/data/subscription";
import { NoticeInvite } from "@/components/notices/notice-invite";
import { teamNoticesPath } from "@/lib/notices/domain";
import { offDayLines } from "@/lib/days/domain";
import { financePath } from "@/lib/finance/paths";
import { graduationPath } from "@/lib/graduation/paths";
import {
  type AcademyRole,
  can,
  canManageTeam,
  canRecordPayments,
  seesReceive,
} from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

import { formatWindowDeadline } from "./attendance/day-view";
import { GraduationHomeCard, GraduationHomeCardLoading } from "./graduation/home-card";
import { homeHighlight, type MissedBefore } from "./home-highlight";

export const metadata: Metadata = { title: "Visão geral" };

/** Quantas aulas de hoje o card "Agenda de hoje" mostra (as demais ficam na tela Frequência). */
const HOME_SLOTS = 4;

/** A aula mais comprida que a grade aceita (class_schedules_duration_range): depois disso, nenhuma de ontem continua. */
const LONGEST_CLASS_MINUTES = 300;

/** Quantos dias para trás cabem no prazo do professor: 72 h depois do fim de uma aula que pode virar a noite. */
const MISSED_WINDOW_DAYS = 4;

/**
 * As aulas do professor, de outros dias, sem chamada e ainda no prazo dele (72 h), a de prazo mais curto antes. As de
 * dono e administrador, que não têm prazo, ficam na "Agenda de hoje". Falha sozinha: sem elas, o destaque segue.
 */
async function missedInWindow(
  academyId: string,
  instructorId: string,
  now: Date,
): Promise<MissedBefore[]> {
  const { timezone } = await getAcademySettings(academyId);
  const missed = await listMissedRolls(academyId, todayIn(timezone, now), {
    role: "instructor",
    now,
    days: MISSED_WINDOW_DAYS,
  });
  const inWindow = missed
    // A que pode já ter chamada em outra hora fica só em "Aulas sem chamada", que diz a dúvida.
    .filter(
      (item) => item.action === "open" && item.instructor?.id === instructorId && !item.maybeDoneAt,
    )
    .map((item) => {
      const startsAt = zonedInstant(item.sessionDate, item.startTime, timezone);
      return { item, startsAt, until: sessionWindowEndsAt(startsAt, item.durationMinutes) };
    })
    // A de ontem à noite que ainda não acabou não foi esquecida.
    .filter(({ item, startsAt }) => sessionEndsAt(startsAt, item.durationMinutes) <= now)
    .sort((a, b) => a.until.getTime() - b.until.getTime());
  if (inWindow.length === 0 || (await isAcademyReadOnly(academyId))) return [];
  return inWindow.map(({ item, until }) => ({
    className: item.className,
    startTime: item.startTime,
    day: formatWeekdayDate(item.sessionDate),
    until: formatWindowDeadline(until.toISOString(), timezone),
  }));
}

/**
 * Aulas de hoje no fuso da academia, com a ação de cada uma para o papel, e, só para quem abre e fecha a
 * chamada de qualquer dia, quantas de outros dias ninguém fechou (as mesmas de "Chamadas em aberto") e quantas
 * aulas ficaram sem chamada (as de "Aulas sem chamada"; null quando não deu para conferir). Na academia
 * somente leitura o banco recusa abrir e fechar: o Início não pede (0). De madrugada, também as aulas de ontem
 * (`overnight`): a que passou da meia-noite ainda pode estar acontecendo.
 */
async function todaySlots(
  academyId: string,
  role: AcademyRole,
  now: Date,
): Promise<{
  date: string;
  slots: DaySlot[];
  /** Hoje, no todo ou em parte, é dia sem aula: uma frase por registro. */
  off: string[];
  overnight: DaySlot[];
  shown: DaySlot[];
  openBefore: number;
  missed: number | null;
  readOnly: boolean;
}> {
  const { timezone } = await getAcademySettings(academyId);
  const date = todayIn(timezone, now);
  const manages = can.manageClasses(role);
  const early =
    can.takeAttendance(role) &&
    minutesOfDay(formatTimeInZone(now.toISOString(), timezone)) < LONGEST_CLASS_MINUTES;
  const [{ slots, off, offPeriods }, yesterday, openBefore, missedRolls] = await Promise.all([
    listDaySlots(academyId, timezone, date, { role, now }),
    early
      ? loadSection(listDaySlots(academyId, timezone, addDaysIso(date, -1), { role, now }))
      : null,
    // Falha sozinha: sem elas, o cartão de destaque segue como antes.
    manages ? loadSection(listOpenSessionsBefore(academyId, date, { role, now })) : null,
    manages ? loadSection(listMissedRolls(academyId, date, { role, now })) : null,
  ]);
  const open = openBefore?.ok ? openBefore.value.length : 0;
  const overnight = yesterday?.ok ? yesterday.value.slots : [];
  const missed = missedRolls?.ok === false ? null : (missedRolls?.value.length ?? 0);
  // Só pergunta quando o texto depende disso: há chamada por abrir, por continuar ou por fechar.
  const readOnly =
    (open > 0 ||
      missed !== 0 ||
      [...slots, ...overnight].some(({ action }) => action === "open" || action === "continue")) &&
    (await isAcademyReadOnly(academyId));
  // No card, primeiro o que pede ação agora (chamada aberta, aula acontecendo ou esquecida) e o que
  // está por vir; as já feitas e as canceladas ficam para o "Ver todas" quando não cabem.
  return {
    date,
    slots,
    off: offDayLines(off, offPeriods),
    overnight,
    shown: pickHomeSlots(slots, now, HOME_SLOTS),
    openBefore: readOnly ? 0 : open,
    missed: readOnly ? 0 : missed,
    readOnly,
  };
}

/**
 * Visão geral (design v2): cabeçalho com a ação principal, o cartão de destaque com a saudação e a
 * ação do momento, a agenda de hoje, o painel da academia (dono, admin e financeiro) e os cards de
 * graduação e equipe. Mesmos dados e permissões de antes: só a apresentação mudou. Para dono e
 * admin, os "Primeiros passos" (Sprint 10a) enquanto houver passo por fazer: abaixo do cabeçalho ou, com aula hoje,
 * abaixo do destaque e da agenda.
 */
export default async function AcademyHomePage({ params }: PageProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const role = membership.role;
  const slug = academy.slug;
  // Painel da academia (Sprint 05): dono, admin e financeiro. Decidido aqui, no servidor; com o
  // painel, o card "Alunos" dele substitui o "Alunos ativos" de baixo. O professor fica com os
  // cards de antes.
  const dashboard = hasDashboard(role);
  const now = new Date();
  // Interessados (Sprint 07b): só quem vê o CRM (dono e admin, D-S7-11); falha sozinho.
  const seeLeads = can.seeLeads(role);
  // Ações (Sprint 08a): a Visão geral também atualiza os avisos (no máximo a cada 10 minutos, o
  // banco decide; D-S8-1) e o destaque mostra o mais urgente. Falha sozinha: sem avisos, o
  // destaque segue com as aulas de hoje.
  // Só o mais urgente: o primeiro tipo da ordem das Ações (GROUP_ORDER) com aviso aberto e, nele,
  // o fato mais antigo (a ordem do banco dentro do tipo). Duas leituras pequenas, não a lista. Os prontos para
  // avaliação ficam fora dele e da conta: são dezenas, não têm pressa, e têm a frase deles.
  const alerts = can.seeActions(role)
    ? loadSection(
        refreshAlerts(academy.id)
          .then(() => alertCounts(academy.id))
          .then(async (counts) => {
            const kind = GROUP_ORDER.find((k) => k !== "graduation_ready" && counts.byKind[k] > 0);
            const [urgent] = kind ? await listAlerts(academy.id, { kind, limit: 1 }) : [];
            const ready = counts.byKind.graduation_ready ?? 0;
            return { urgent: urgent ?? null, total: counts.total - ready, ready };
          }),
      )
    : null;
  // Convidar para o portal (Sprint 16): quem já entrou e espera a conferência do vínculo. Falha sozinho.
  const waiting = can.verifyGuardianLink(role)
    ? loadSection(countGuardiansWaiting(academy.id, user))
    : null;
  // Alunos para completar (Sprint 18): dono e administrador; do plano, só o dono fica sabendo. Falha sozinho.
  const toComplete = can.seeToComplete(role)
    ? loadSection(countToComplete(academy.id, { plan: can.manageFinance(role) }))
    : null;
  // A ficha de professor de quem faz chamada, também a do dono que dá aula: as dele vêm primeiro no destaque. Sem
  // ligação, ou se não carregou, todas valem igual.
  const profile = can.takeAttendance(role)
    ? loadSection(linkedInstructorId(academy.id, membership.id))
    : null;
  const missedBefore =
    role === "instructor" && profile
      ? loadSection(
          profile.then((own) =>
            own.ok && own.value ? missedInWindow(academy.id, own.value, now) : [],
          ),
        )
      : null;
  // Primeiros passos (Sprint 10a): dono e admin. academyOnboarding nunca lança (null: some).
  const [team, activeStudents, experimentalStudents, today, leads, openAlerts, onboarding] =
    await Promise.all([
      getTeam(academy.id),
      dashboard ? 0 : countStudents(academy.id, "active"),
      dashboard ? 0 : countStudents(academy.id, "experimental"),
      todaySlots(academy.id, role, now),
      seeLeads ? loadSection(getLeadsSummary(academy.id)) : null,
      alerts,
      can.seeOnboarding(role) ? academyOnboarding(academy.id) : null,
    ]);
  const ownProfile = await profile;
  const ownMissed = await missedBefore;
  const studentsHref = `/app/${slug}/students`;
  // A turma que mudou de hora hoje, com a chamada já feita, aparece nas duas horas, e a aula é uma só.
  const lessons = today.slots.filter((slot) => !slot.sameAs).length;
  const showOnboarding = onboarding !== null && onboardingVisible(onboarding);
  const activeTeam = team.filter((m) => m.status === "active").length;
  const graduation = can.seeGraduation(role);

  const offText = today.off.join(" ");
  const highlight = homeHighlight({
    role,
    fullName: user.fullName,
    slots: today.slots,
    overnight: today.overnight,
    now,
    paths: {
      roll: (sessionId) => rollPath(slug, sessionId),
      attendance: attendancePath(slug),
      missedRolls: missedRollsPath(slug),
      classes: classesPath(slug),
      students: studentsHref,
      finance: financePath(slug),
      alert: (alertId) => alertPath(slug, alertId),
    },
    alerts: openAlerts?.ok ? openAlerts.value : null,
    openSessions: today.openBefore,
    readOnly: today.readOnly,
    instructorId: ownProfile?.ok ? ownProfile.value : null,
    missedBefore: ownMissed?.ok ? ownMissed.value : [],
    offToday: offText || null,
  });
  // O dia inteiro sem aula já está escrito no destaque: a agenda não repete.
  const offInAgenda = highlight.description === offText ? "" : offText;
  const ready = openAlerts?.ok ? openAlerts.value.ready : 0;
  /** O horário da aula que o destaque abre. */
  const opens = highlight.action?.kind === "open" ? highlight.action.slot.scheduleId : null;
  const mainAction =
    highlight.action?.kind === "open" && opens ? (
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
    ) : highlight.action?.kind === "link" ? (
      <HighlightLink href={highlight.action.href}>{highlight.action.label}</HighlightLink>
    ) : null;
  // Dois caminhos (o aviso ao lado da chamada, Sprint 18; o financeiro com aviso urgente, Sprint 10c, A6; chamadas de
  // outros dias): um na frente e o outro a um toque, num link discreto (uma ação de destaque só).
  const highlightAction = (
    <>
      {highlight.secondary ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {mainAction}
          <Link
            href={highlight.secondary.href}
            className="text-brand decoration-brand/40 hover:decoration-brand focus-visible:ring-ring/50 -ml-2 inline-flex min-h-11 items-center rounded-full px-2 text-base font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
          >
            {highlight.secondary.label}
          </Link>
        </div>
      ) : (
        mainAction
      )}
      {highlight.note ? (
        <p className="text-muted-foreground mt-3 text-sm text-pretty">{highlight.note}</p>
      ) : null}
      {ready > 0 ? (
        <p className="text-muted-foreground mt-3 text-sm text-pretty">
          {readyText(ready)}{" "}
          <Link
            href={graduationPath(slug)}
            className="focus-visible:ring-ring/50 -my-3 inline-flex min-h-11 items-center rounded-full font-semibold underline underline-offset-4 outline-none focus-visible:ring-3"
          >
            Ver a lista
          </Link>
        </p>
      ) : null}
    </>
  );

  const notices = (
    <Fragment key="notices">
      {user.fullName ? null : (
        <p className="border-border/80 bg-card rounded-2xl border p-4 text-base text-pretty">
          Falta o seu nome. Sem ele, a equipe não sabe quem é você no app.{" "}
          <Link
            href="/account"
            className="text-brand focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
          >
            Preencher em Minha conta
          </Link>
        </p>
      )}

      {leads?.ok ? (
        <LeadsSpamNotice
          slug={slug}
          count={leads.value.spamCount}
          canReview={can.deleteLead(role)}
        />
      ) : null}

      <PortalWaitingNotice slug={slug} result={await waiting} />

      <ToCompleteNotice slug={slug} result={await toComplete} plan={can.manageFinance(role)} />
    </Fragment>
  );

  const firstSteps = showOnboarding ? (
    <OnboardingCard
      key="first-steps"
      slug={slug}
      onboarding={onboarding}
      canSaveRules={can.manageGraduationRules(role)}
      dismiss={<DismissOnboardingForm action={dismissOnboardingAction.bind(null, slug)} />}
    />
  ) : null;

  // Destaque e agenda lado a lado no computador largo; um embaixo do outro antes disso.
  const momentCards = (
    <div
      key="moment"
      data-class-time={highlight.classTime}
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
    >
      {/* A turma mudou de hora com a tela aberta: a aula sai do destaque, e a resposta fica no lugar. */}
      <div className="flex min-w-0 flex-col xl:min-h-full">
        <RowResults present={opens ? [opens] : []}>
          <HighlightCard
            eyebrow={formatDateLong(today.date)}
            title={highlight.title}
            description={highlight.description}
            action={highlightAction}
            brief={highlight.classTime}
            beltinho={{ pose: highlight.pose, decorative: true }}
            className="grow"
          />
        </RowResults>
      </div>

      <Card className="min-w-0 xl:min-h-full">
        <CardHeader>
          <CardTitle>
            <h2 className="text-xl font-extrabold tracking-[-0.02em]">Agenda de hoje</h2>
          </CardTitle>
          <CardDescription>
            {lessons === 0
              ? today.off.length > 0
                ? "Hoje não tem aula."
                : "Nenhuma aula na grade para hoje."
              : lessons === 1
                ? "1 aula hoje."
                : `${lessons} aulas hoje.`}
          </CardDescription>
          <CardAction>
            <Link
              href={attendancePath(slug)}
              className="text-action-ink focus-visible:ring-ring/50 -mr-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-bold outline-none hover:underline focus-visible:ring-3"
            >
              {lessons === 0 ? (
                "Ir para a Frequência"
              ) : (
                <>
                  Ver todas<span className="sr-only"> as aulas de hoje</span>
                  {lessons > HOME_SLOTS ? ` (${lessons})` : null}
                </>
              )}
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </CardAction>
        </CardHeader>
        {/* A turma mudou de hora com a tela aberta: a aula sai daqui, e a resposta fica. */}
        <CardContent className="empty:hidden">
          <RowResults present={today.shown.map((slot) => slot.key)}>
            {today.shown.length > 0 ? (
              <ul className="divide-border/70 divide-y">
                {today.shown.map((slot) => (
                  <DaySlotSummary key={slot.key} slug={slug} slot={slot} />
                ))}
              </ul>
            ) : null}
          </RowResults>
        </CardContent>
        {offInAgenda ? (
          <CardContent>
            <RollNotice tone="info">{offInAgenda}</RollNotice>
          </CardContent>
        ) : null}
        {today.missed === 0 ? null : (
          <CardContent>
            <RollNotice tone="warning">
              {today.missed === null ? (
                "Não foi possível conferir as aulas sem chamada agora. Recarregue a página para tentar de novo."
              ) : (
                <>
                  {today.missed === 1
                    ? "1 aula de outro dia ficou sem chamada."
                    : `${today.missed} aulas de outros dias ficaram sem chamada.`}{" "}
                  <Link
                    href={missedRollsPath(slug)}
                    className="text-action-ink focus-visible:ring-ring/50 -my-3 inline-flex min-h-11 items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
                  >
                    {today.missed === 1 ? "Ver qual foi" : "Ver quais foram"}
                  </Link>
                </>
              )}
            </RollNotice>
          </CardContent>
        )}
      </Card>
    </div>
  );

  // Receber (19c): só o professor que o dono liberou. Depois do destaque: na hora da aula, a chamada vem antes.
  const receive = seesReceive(role, membership.permissions) ? (
    <ReceiveShortcut key="receive" slug={slug} />
  ) : null;

  // Avisos no celular (20b): hoje só quem dá baixa recebe algum. Só aparece no aplicativo instalado.
  const inviteText = canRecordPayments(role, membership.permissions)
    ? await noticeInviteText(slug, true)
    : null;
  const invite = inviteText ? (
    <WritableOnly key="notice-invite">
      <NoticeInvite slug={slug} settingsHref={teamNoticesPath(slug)} text={inviteText} />
    </WritableOnly>
  ) : null;

  return (
    // Na hora da aula, no celular de menos de 360 px, menos espaço entre os blocos: folga para o botão da chamada.
    <div className={cn("grid gap-6 lg:gap-8", highlight.classTime && "max-[359px]:gap-4")}>
      <PageHeader
        title="Visão geral"
        action={
          can.editStudents(role) ? (
            <ActionLink href={`${studentsHref}/new`}>Novo aluno</ActionLink>
          ) : null
        }
      />
      {can.seeAcademySubscription(role) ? (
        <DoneNotice param={CONTRACT_DONE_PARAM} text={CONTRACT_DONE_TEXT} />
      ) : null}

      {/* Na hora da aula, e quando uma ficou sem chamada, ela vem antes dos avisos: no celular pequeno, o botão cabe na
          primeira tela. Com aula hoje, o dia vem antes dos "Primeiros passos"; sem aula, a lista é o mais útil. A ordem é a do documento, a
          mesma do teclado e do leitor de tela, e a chave guarda o que está na tela quando ela muda. */}
      {highlight.classTime || highlight.missedRoll
        ? [momentCards, receive, invite, notices, firstSteps]
        : lessons > 0
          ? [notices, momentCards, receive, invite, firstSteps]
          : [notices, invite, firstSteps, momentCards, receive]}

      {/* O professor sem a ficha ligada não tem aulas suas para mostrar. */}
      {can.seeAbsentAll(role) && (role !== "instructor" || (ownProfile?.ok && ownProfile.value)) ? (
        <Suspense fallback={<WeekHomeCardLoading slug={slug} today={today.date} />}>
          <WeekHomeCard
            academyId={academy.id}
            slug={slug}
            today={today.date}
            instructorId={role === "instructor" && ownProfile?.ok ? ownProfile.value : null}
            money={can.seeFinance(role)}
          />
        </Suspense>
      ) : null}

      {dashboard ? <AcademyDashboard academyId={academy.id} slug={slug} role={role} /> : null}

      <div
        className={cn(
          "grid items-start gap-6",
          graduation
            ? "lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
            : "sm:grid-cols-2 xl:grid-cols-3",
        )}
      >
        {/* Graduação: carrega e falha sozinha (Suspense + loadSection), sem segurar o início. */}
        {graduation ? (
          <Suspense fallback={<GraduationHomeCardLoading />}>
            <GraduationHomeCard academyId={academy.id} slug={slug} />
          </Suspense>
        ) : null}

        <div
          className={cn(
            "grid min-w-0 content-start gap-4",
            graduation && "sm:grid-cols-2 lg:grid-cols-1",
          )}
        >
          {dashboard ? null : (
            <StatCard
              title="Alunos ativos"
              icon={<Users />}
              tone="navy"
              value={activeStudents}
              support={
                experimentalStudents > 0
                  ? `${experimentalStudents} em período experimental`
                  : undefined
              }
              actions={
                <>
                  <Button asChild variant="outline" className="h-11 px-4">
                    <Link href={`${studentsHref}?status=active`}>Ver alunos</Link>
                  </Button>
                  {can.editStudents(role) ? (
                    <WritableOnly>
                      <Button asChild className="h-11 px-4">
                        <Link href={`${studentsHref}/new`}>
                          <UserPlus aria-hidden />
                          Novo aluno
                        </Link>
                      </Button>
                    </WritableOnly>
                  ) : null}
                </>
              }
            />
          )}

          {leads?.ok ? <LeadsHomeCard slug={slug} summary={leads.value} now={now} /> : null}

          <StatCard
            title="Equipe ativa"
            icon={<UserCog />}
            tone="purple"
            value={activeTeam}
            actions={
              <Button asChild variant="outline" className="h-11 px-4">
                <Link href={`/app/${slug}/team`}>Ver equipe</Link>
              </Button>
            }
          />

          {/* Com os "Primeiros passos" à vista, o convite à equipe já é um dos passos (UX-M8). */}
          {canManageTeam(role) && team.length === 1 && !showOnboarding ? (
            <Card className="ring-action/30 px-5 sm:px-6">
              <h2 className="text-lg font-bold">Próximo passo: convide sua equipe</h2>
              <p className="text-muted-foreground text-sm">
                Gere um link de convite para professores, administradores e financeiro.
              </p>
              <div>
                <Button asChild className="h-11 px-4">
                  <Link href={`/app/${slug}/team`}>Convidar</Link>
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
