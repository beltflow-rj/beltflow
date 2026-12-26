import { Archive, ArrowLeft, CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { RollPill } from "@/components/classes/roll-badges";
import { RollCloseTeacher } from "@/components/classes/roll-close-teacher";
import { RollInstructorForm } from "@/components/classes/roll-instructor-form";
import { RollNotice } from "@/components/classes/roll-notice";
import { RollWorkspace } from "@/components/classes/roll-workspace";
import { SessionStartHint } from "@/components/classes/session-start-hint";
import { SessionStatusBadge } from "@/components/classes/session-status-badge";
import { TimeRange } from "@/components/classes/time-range";
import { formatDayHeading, formatRollName } from "@/lib/classes/format";
import { attendancePath, classPath, newTrialStudentPath } from "@/lib/classes/paths";
import { enrollFromRollAllowed } from "@/lib/classes/roll";
import { isAttendanceDateAllowed } from "@/lib/classes/slots";
import { requireAcademy } from "@/lib/data/academies";
import { linkedInstructorId } from "@/lib/data/actions";
import { getSessionRoll, type SessionRoll } from "@/lib/data/attendance";
import { listDayTrials, listPlannedAbsences } from "@/lib/data/days";
import { trialText } from "@/lib/days/domain";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";

import { attendanceDayHref, formatWindowDeadline } from "../day-view";

export const metadata: Metadata = { title: "Chamada da aula" };

/** "Feriado municipal." → "Feriado municipal" (a frase do aviso já termina com ponto). */
function withoutFinalPunctuation(text: string): string {
  return text.trim().replace(/[.!?…]+$/u, "");
}

/** Aviso do topo: por que a chamada está só leitura (null quando dá para mexer nela). */
function ReadOnlyNotice({ roll, role }: { roll: SessionRoll; role: AcademyRole }) {
  switch (roll.readOnlyReason) {
    case "cancelled": {
      // O motivo inteiro aqui: no selo do status ele pode quebrar, mas é aqui que se lê com calma.
      const reason = roll.session.cancelReason
        ? withoutFinalPunctuation(roll.session.cancelReason)
        : "";
      return (
        <>
          <RollNotice tone="warning">
            {reason ? `Aula cancelada: ${reason}.` : "Aula cancelada."} A chamada fica só para
            consulta e não conta na frequência.
          </RollNotice>
          {/* O professor fora do prazo não tem o "Reabrir aula": diz a quem pedir. */}
          {can.takeAttendance(role) && !roll.canReopen ? (
            <RollNotice tone="info">
              O prazo de 72 horas para o professor terminou. O dono ou um administrador ainda podem
              reabrir a aula.
            </RollNotice>
          ) : null}
        </>
      );
    }
    case "correction_window_expired":
      return (
        <RollNotice tone="warning">
          O prazo de 72 horas para o professor terminou. O dono ou um administrador ainda podem
          corrigir.
        </RollNotice>
      );
    case "forbidden":
      return (
        <RollNotice tone="info">
          Você pode consultar esta chamada. Quem registra presença é a equipe do tatame.
        </RollNotice>
      );
    case null:
      return null;
  }
}

/**
 * Aviso de quem pode mexer na chamada: até quando o professor corrige, ou que a chamada fechada
 * ainda aceita correção. Vai depois da lista (antes de "Fechar chamada"): no celular, o topo da
 * tela fica para os alunos.
 */
function EditNotice({ roll, role }: { roll: SessionRoll; role: AcademyRole }) {
  if (roll.readOnlyReason !== null) return null;
  const deadline = formatWindowDeadline(roll.correctionWindowEndsAt, roll.timezone);
  // Professor: prazo de 72 h depois do fim da aula; dono e admin, sem prazo.
  const instructor = role === "instructor";
  if (roll.session.status === "closed") {
    return (
      <RollNotice tone="info">
        {instructor
          ? `Chamada fechada. Você ainda pode corrigir as marcações até ${deadline}.`
          : "Chamada fechada. Você ainda pode corrigir as marcações."}
      </RollNotice>
    );
  }
  return instructor ? (
    <RollNotice tone="info">Você pode registrar e corrigir esta chamada até {deadline}.</RollNotice>
  ) : null;
}

export default async function RollPage({
  params,
}: PageProps<"/app/[academySlug]/attendance/[sessionId]">) {
  const { academySlug, sessionId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  // O financeiro não vê o detalhe das presenças (D-S3-10): para ele esta página não existe.
  if (!can.seeAttendanceDetails(role)) notFound();
  const roll = await getSessionRoll(academy.id, sessionId, { role });
  if (!roll) notFound();

  // A ficha de professor de quem abriu, também a do dono que dá aula: na hora de fechar a aula de outro, a tela pergunta
  // quem a deu. Falha sozinha: sem ela, fecha como sempre.
  const own =
    roll.canClose && roll.canChangeInstructor
      ? await loadSection(linkedInstructorId(academy.id, membership.id))
      : null;
  const self = own?.ok ? roll.instructorOptions.find((option) => option.id === own.value) : null;

  const slug = academy.slug;
  const { session } = roll;
  // Ausência combinada e experimental do dia (Sprint 19b): as duas falham sozinhas, e a chamada segue sem elas.
  const [planned, trials] = await Promise.all([
    can.managePlannedAbsence(role)
      ? loadSection(
          listPlannedAbsences(
            academy.id,
            session.sessionDate,
            [...roll.main, ...roll.onLeave].map((s) => s.studentId),
          ),
        )
      : null,
    can.seeDayTrials(role) && session.status !== "cancelled"
      ? loadSection(listDayTrials(roll.class.id, session.sessionDate))
      : null,
  ]);
  const trialNames = trials?.ok ? trials.value.map(trialText) : [];
  // Volta para o dia da aula na tela Frequência (ou para hoje, se a aula é de antes da janela).
  const backHref = isAttendanceDateAllowed(session.sessionDate, roll.today)
    ? attendanceDayHref(slug, session.sessionDate, roll.today)
    : attendancePath(slug);

  // Celular primeiro: o cabeçalho é enxuto para "Marcar todos presentes" e o primeiro aluno
  // aparecerem sem rolar a tela (375 × 812 e 390 × 664), inclusive com o aviso "Esta aula começa
  // às 19:00." (espaços menores no celular; no computador, os de sempre).
  const aside = (
    <>
      {/* No computador, os dados da aula ficam num cartão à esquerda da lista; no celular, sem a
          moldura, para "Marcar todos presentes" e o primeiro aluno aparecerem sem rolar. */}
      <header className="lg:bg-card lg:shadow-card lg:ring-foreground/[0.06] grid min-w-0 gap-2 sm:gap-3 lg:rounded-(--radius-card) lg:p-6 lg:ring-1">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-extrabold tracking-[-0.025em] break-words sm:text-[2rem] sm:leading-[1.1]">
            {roll.class.name}
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm tabular-nums sm:mt-1.5">
            {formatDayHeading(session.sessionDate, roll.today)},{" "}
            <TimeRange start={session.startTime} end={session.endTime} />
          </p>
          {/* Aula aberta antes do início: só um aviso (UX-25), nunca um bloqueio. */}
          {session.startsLater ? (
            <SessionStartHint startsAt={session.startsAt} startTime={session.startTime} />
          ) : null}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <SessionStatusBadge
            status={session.status}
            detail={session.status === "cancelled" ? session.cancelReason : null}
          />
          {session.isExtra ? <RollPill icon={CalendarPlus}>Aula extra</RollPill> : null}
          {roll.class.archived ? <RollPill icon={Archive}>Turma arquivada</RollPill> : null}
        </div>
        <RollInstructorForm
          key={session.id}
          slug={slug}
          sessionId={session.id}
          instructor={session.instructor}
          options={roll.instructorOptions}
          canChange={roll.canChangeInstructor}
        />
      </header>
      <ReadOnlyNotice roll={roll} role={role} />
      {trialNames.length > 0 ? (
        <RollNotice tone="info">
          <span className="font-bold">
            {session.sessionDate === roll.today ? "Experimental hoje" : "Experimental neste dia"}:{" "}
            {trialNames.join("; ")}.
          </span>{" "}
          Ainda sem cadastro, por isso não está na lista.
        </RollNotice>
      ) : null}
    </>
  );

  // Celular primeiro: o cabeçalho é enxuto para "Marcar todos presentes" e o primeiro aluno
  // aparecerem sem rolar a tela (375 × 812 e 390 × 664), inclusive com o aviso "Esta aula começa
  // às 19:00." (espaços menores no celular; no computador, os de sempre).
  return (
    <div className="grid min-w-0 gap-3 sm:gap-6">
      {/* Links com 44 px de área de toque, mas a linha ocupa só a altura do texto (-my-2.5). */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
        <Link
          href={backHref}
          className="text-action-ink focus-visible:ring-ring/50 -my-2.5 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Frequência
        </Link>
        <Link
          href={classPath(slug, roll.class.id)}
          className="text-action-ink focus-visible:ring-ring/50 -my-2.5 inline-flex min-h-11 items-center rounded-full text-sm font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
        >
          Ver turma
        </Link>
      </div>

      <RollWorkspace
        key={session.id}
        slug={slug}
        sessionId={session.id}
        title={formatRollName(roll.class.name, session.sessionDate)}
        startTime={session.startTime}
        endsAt={session.endsAt}
        endTime={session.endTime}
        renderedAt={roll.renderedAt}
        changedAt={session.changedAt}
        status={session.status}
        canEdit={roll.canEdit}
        canClose={roll.canClose}
        canCancel={roll.canCancel}
        canReopen={roll.canReopen}
        main={roll.main}
        onLeave={roll.onLeave}
        dropIns={roll.dropIns}
        others={roll.others}
        enrollHref={
          enrollFromRollAllowed(role, {
            classArchived: roll.class.archived,
            sessionStatus: session.status,
            sessionDate: session.sessionDate,
            today: roll.today,
          })
            ? classPath(slug, roll.class.id)
            : null
        }
        notice={<EditNotice roll={roll} role={role} />}
        registerHref={can.editStudents(role) ? newTrialStudentPath(slug) : null}
        awayUntil={planned?.ok ? Object.fromEntries(planned.value) : {}}
        closeQuestion={
          self ? (
            <RollCloseTeacher
              slug={slug}
              sessionId={session.id}
              instructor={session.instructor}
              self={{ id: self.id, fullName: self.fullName }}
            />
          ) : null
        }
        aside={aside}
      />
    </div>
  );
}
