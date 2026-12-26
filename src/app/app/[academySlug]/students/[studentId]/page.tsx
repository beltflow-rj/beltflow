import {
  Activity,
  ArrowLeft,
  Award,
  CalendarCheck2,
  CalendarDays,
  FileCheck2,
  HandCoins,
  History,
  IdCard,
  Info,
  ListChecks,
  MessageSquareText,
  NotebookPen,
  Pencil,
  TriangleAlert,
  Trophy,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AlertsPanel } from "@/components/actions/alerts-panel";
import { alertCardItem } from "@/components/actions/card-item";
import { OptOutSwitch } from "@/components/actions/opt-out-switch";
import { StudentCompetitionsSection } from "@/components/championships/student-competitions";
import { SectionCard } from "@/components/app/section-card";
import { PortalAccessSection } from "@/components/portal-access/portal-access-section";
import { portalInviteBlock } from "@/components/portal-access/view";
import { toStudentCertificates } from "@/components/certificates/view";
import { rollMarkOf } from "@/components/classes/class-view";
import { ReceivePanel } from "@/components/finance/receive/receive-panel";
import { planBrief, statusNotice } from "@/components/finance/student/view";
import { PlannedAbsencePanel } from "@/components/days/planned-absence";
import { PlannedAbsenceBadge } from "@/components/days/planned-absence-badge";
import { StudentMessagePanel } from "@/components/student-messages/message-panel";
import { BeltChip } from "@/components/students/belt-chip";
import {
  ActiveNotice,
  EnrollmentReceipt,
  ExperimentalNotice,
} from "@/components/students/enrollment-notices";
import { RecordAnchor } from "@/components/students/record-anchor";
import { StudentStatusBadge } from "@/components/students/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { setContactOptOutAction } from "@/features/actions/actions";
import { clearPlannedAbsenceAction, setPlannedAbsenceAction } from "@/features/days/actions";
import { actionsPath } from "@/lib/actions/domain";
import { championshipPath, championshipsPath } from "@/lib/championships/domain";
import { addDaysIso, enrollmentStartRange } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { studentCompetitions } from "@/lib/data/championships";
import { getMessageTemplates, studentAlerts } from "@/lib/data/actions";
import { missedRollsOfAlerts } from "@/lib/data/alert-missed-rolls";
import { getContactOptOut } from "@/lib/data/contact-opt-out";
import {
  certifiesDegrees,
  listCertificatesForGraduations,
  listStudentCertificateSteps,
} from "@/lib/data/certificates";
import { getStudentAttendance, openRollsOn } from "@/lib/data/attendance";
import {
  countJoinedClasses,
  ELIGIBLE_STUDENT_STATUSES,
  listEnrollableClasses,
  listStudentEnrollments,
} from "@/lib/data/classes";
import { getPlannedAbsence } from "@/lib/data/days";
import { getStudentFinance, listPlans } from "@/lib/data/finance";
import { STOP_PARAM } from "@/lib/finance/paths";
import {
  createPortalInvitationAction,
  revokePortalAccessAction,
  revokePortalInvitationAction,
} from "@/features/portal/actions";
import { getStudentPortalAccess, isFollowedByGuardian } from "@/lib/data/portal-access";
import { getEligibility, getStudentBelts, getStudentGraduations } from "@/lib/data/graduation";
import {
  getAcademySettings,
  getStudent,
  listGuardians,
  STUDENT_HISTORY_LIMIT,
} from "@/lib/data/students";
import { messageReaders, sentMessages } from "@/lib/data/student-messages";
import { initials } from "@/lib/people";
import {
  DEGREE_CERTIFICATE_TEXT,
  graduationNoticeText,
  isUncertifiedDegree,
  latestActiveGraduation,
} from "@/lib/graduation/student-view";
import {
  allowedStatusTargets,
  can,
  canApproveGraduation,
  canVoidGraduation,
  seesReceive,
} from "@/lib/permissions/roles";
import {
  ageOn,
  dataNoticeText,
  formatDateBR,
  formatDateTimeBR,
  formatRegistration,
  type GuardianOption,
  guardianOptionLabel,
  isMinor,
  minorCanActivate,
  STUDENT_STATUS_LABELS,
  type StudentStatus,
  todayIn,
} from "@/lib/students/domain";
import { readEnrollmentQuery } from "@/lib/students/enrollment";
import {
  activeSummary,
  enrollmentSummary,
  experimentalSummary,
  recordCards,
  type SummaryStudent,
} from "@/lib/students/enrollment-summary";
import { noLegalGuardianMessage } from "@/lib/students/guardian-messages";
import { emptySection, loadSection } from "@/lib/sections";
import { uuidSchema } from "@/lib/validations/schemas";
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from "@/lib/validations/students";
import { cn } from "@/lib/utils";

import { ArchiveControl } from "./archive-control";
import { AttendanceSection } from "./attendance-section";
import { ClassesSection } from "./classes-section";
import { EmailLink, PhoneLink } from "./contact-links";
import { CurrentBeltChip } from "./current-belt";
import { FinanceSection } from "./finance-section";
import { GraduationNotice } from "./graduation-notice";
import { GraduationSection } from "./graduation-section";
import { GuardiansSection } from "./guardians-section";
import { NoteForm } from "./note-form";
import { StatusForm } from "./status-form";
import { enrollmentControls } from "./student-classes";
import { StudentPhotoForm } from "./student-photo";

export const metadata: Metadata = { title: "Ficha do aluno" };

function StudentAvatar({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const shape =
    "size-20 shrink-0 rounded-full ring-4 ring-card shadow-[0_10px_24px_-14px_rgb(14_23_38/0.45)] sm:size-28";
  if (photoUrl) {
    // unoptimized: a foto sai por uma rota que confere o papel (photo/route.ts) e não pode passar
    // pelo cache do otimizador de imagens.
    return (
      <Image
        src={photoUrl}
        alt={`Foto de ${name}`}
        width={112}
        height={112}
        unoptimized
        loading="eager"
        className={cn("bg-muted object-cover", shape)}
      />
    );
  }
  return (
    <div
      aria-hidden
      className={cn(
        "bg-brand-soft text-brand flex items-center justify-center text-2xl font-extrabold tracking-[-0.02em] sm:text-[2rem]",
        shape,
      )}
    >
      {initials(name) || "?"}
    </div>
  );
}

function DataItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-[0.8125rem]">{label}</dt>
      <dd className="mt-1 text-[0.9375rem] font-semibold break-words">{children}</dd>
    </div>
  );
}

/** "Autor, data e hora" no fuso da academia. Sem autor visível (fora da equipe), só a data. */
function Byline({
  by,
  at,
  timeZone,
  className,
}: {
  by: string;
  at: string;
  timeZone: string;
  className?: string;
}) {
  const author = by && by !== "—" ? by : null;
  return (
    <p className={cn("text-muted-foreground text-xs wrap-anywhere", className)}>
      {author ? `${author}, ` : null}
      <time dateTime={at}>{formatDateTimeBR(at, timeZone)}</time>
    </p>
  );
}

/** Seção que não carregou (o resto da ficha continua): ícone + texto, sem botão inerte. */
function SectionUnavailable({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function Callout({ tone, children }: { tone: "info" | "warning"; children: ReactNode }) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm",
        tone === "info" ? "bg-info-soft" : "bg-warning-soft",
      )}
    >
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-info" : "text-warning")}
        aria-hidden
      />
      <p>{children}</p>
    </div>
  );
}

export default async function StudentPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/students/[studentId]">) {
  const { academySlug, studentId } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) notFound();

  // A interface só esconde o que o papel não pode usar; quem decide de fato são o RLS e as RPCs.
  const role = membership.role;
  const canEdit = can.editStudents(role);
  const canArchive = can.archiveStudents(role);
  const canEditGuardians = can.editGuardians(role);
  const canLink = can.linkGuardians(role);

  // Turmas e frequência (Sprint 03) vêm junto: o DAL devolve null ou [] para aluno de outra
  // academia, e a página responde notFound() logo abaixo. A frequência já chega cortada para o
  // papel (o financeiro recebe só o percentual, D-S3-10). As duas seções falham sozinhas
  // (loadSection): a ficha continua aparecendo, com a seção avisando que está indisponível.
  // Graduação (Sprint 04): a faixa atual (student_belts) vale para os quatro papéis; a seção
  // "Graduação" (elegibilidade e histórico) só para dono, admin e professor. Cada uma falha sozinha.
  const [
    settings,
    student,
    academyGuardians,
    attendance,
    enrollments,
    enrollOptions,
    belts,
    graduation,
    finance,
    portalAccess,
    followedByGuardian,
    alerts,
    optOut,
    competitions,
    planned,
    messages,
  ] = await Promise.all([
    getAcademySettings(academy.id),
    getStudent(academy.id, id.data, {
      withNotes: can.seeNotes(role),
      withPhoto: can.seePhotos(role) && { slug: academy.slug },
    }),
    canLink ? listGuardians(academy.id) : Promise.resolve([]),
    loadSection(getStudentAttendance(academy.id, id.data, { role })),
    loadSection(listStudentEnrollments(academy.id, id.data)),
    can.manageEnrollments(role)
      ? loadSection(listEnrollableClasses(academy.id, id.data))
      : emptySection([]),
    loadSection(getStudentBelts(academy.id)),
    can.seeGraduation(role)
      ? loadSection(
          Promise.all([
            getEligibility(academy.id, id.data),
            getStudentGraduations(academy.id, id.data),
          ]),
        )
      : emptySection(null),
    // Mensalidades (Sprint 05): só dono, admin e financeiro; o professor não vê dinheiro e a
    // página nem busca (o que o dono liberou pede em Receber, por uma ação). Os planos (seletor) só para quem grava (dono e financeiro).
    can.seeFinance(role)
      ? loadSection(
          Promise.all([
            getStudentFinance(academy.id, id.data),
            can.manageFinance(role) ? listPlans(academy.id) : Promise.resolve(null),
          ]),
        )
      : emptySection(null),
    // Acesso ao portal (Sprint 07a): dono, admin e professor veem a situação; só dono e admin
    // convidam e revogam. Falha sozinho, como as outras seções.
    can.seePortalAccess(role)
      ? loadSection(getStudentPortalAccess(academy.id, id.data))
      : emptySection(null),
    // Menor acompanhado por responsável conferido com acesso ativo: só muda a frase da situação.
    can.seePortalAccess(role)
      ? loadSection(isFollowedByGuardian(academy.id, id.data))
      : emptySection(false),
    // Ações (Sprint 08a): os avisos abertos dele que o papel vê, no topo da ficha; falham sozinhos.
    can.seeActions(role)
      ? loadSection(
          Promise.all([studentAlerts(academy.id, id.data), getMessageTemplates(academy.id)]),
        )
      : emptySection(null),
    // "Não quer mensagens": dono e admin. Sem leitura (coluna ausente, falha), sem a caixa.
    can.setContactOptOut(role)
      ? getContactOptOut(academy.id, "student", id.data).catch(() => null)
      : Promise.resolve(null),
    // Campeonatos (Sprint 08b): todos menos o financeiro; falha sozinho, como as outras seções.
    can.seeChampionships(role)
      ? loadSection(studentCompetitions(academy.id, id.data))
      : emptySection(null),
    // Ausência combinada (Sprint 19b): o financeiro não vê. Falha sozinha.
    can.managePlannedAbsence(role)
      ? loadSection(
          getAcademySettings(academy.id).then(({ timezone }) =>
            getPlannedAbsence(academy.id, id.data, todayIn(timezone)),
          ),
        )
      : null,
    // Recado para o aluno (Sprint 20c): o financeiro não vê nem escreve. Falha sozinho.
    can.writeStudentMessages(role)
      ? loadSection(
          Promise.all([
            messageReaders(id.data),
            sentMessages(academy.id, id.data, {
              userId: user.id,
              onlyOwn: role === "instructor",
            }),
          ]),
        )
      : null,
  ]);
  if (!student) notFound();

  const timeZone = settings.timezone;
  const today = todayIn(timeZone);
  // Quem saiu ou foi arquivado não combina ausência, e a que ficou de antes não diz mais nada.
  const canPlanAbsence =
    planned !== null &&
    !student.archived &&
    (ELIGIBLE_STUDENT_STATUSES as readonly StudentStatus[]).includes(student.status);
  const absence = canPlanAbsence && planned.ok ? planned.value : null;
  // Quem treinou depois de combinar já voltou: a ausência acabou, e a ficha diz quando.
  const returnedOn = absence?.returnedOn ?? null;
  const awayUntil = returnedOn ? null : (absence?.awayUntil ?? null);
  // Aviso de sumiço com aula da turma sem chamada: o cartão diz. Sem aviso de sumiço, nada é lido.
  const missedRolls = await loadSection(
    missedRollsOfAlerts(academy.id, (alerts.ok && alerts.value?.[0]) || [], today, { role }),
  );
  // O que já está marcado na chamada aberta de hoje, para a confirmação de "Remover da turma". Falha sozinha.
  const classIds =
    can.manageEnrollments(role) && !student.archived && enrollments.ok
      ? enrollments.value.map((e) => e.classId)
      : [];
  const openRolls = await loadSection(openRollsOn(academy.id, today, classIds));
  const rollMarks = Object.fromEntries(
    classIds.map((classId) => [
      classId,
      openRolls.ok ? rollMarkOf(openRolls.value, classId, student.id, student.status) : null,
    ]),
  );
  const age = ageOn(student.birthDate, today);
  const ageLabel = `${age} ${age === 1 ? "ano" : "anos"}`;
  const minor = isMinor(student.birthDate, today);
  const hasLegal = student.guardians.some((g) => g.isLegal);
  const activeBlocked = minor && !hasLegal;
  // Mesma regra do banco (unlink_guardian): menor ativo não fica sem responsável legal.
  const requiresLegalGuardian = minor && student.status === "active";
  const targets = student.archived ? [] : allowedStatusTargets(role, student.status);
  // O professor não vê dinheiro: o texto dele não diz se o aluno tem plano.
  const plans = finance.ok ? (finance.value?.[0] ?? null) : null;
  const planNotices = Object.fromEntries(
    targets.map((to) => [
      to,
      statusNotice(to, plans, {
        seesFinance: can.seeFinance(role),
        canManage: can.manageFinance(role),
      }),
    ]),
  );
  const canChangeStatus = targets.some((t) => !(t === "active" && activeBlocked));
  const suggestActive =
    targets.includes("active") &&
    minorCanActivate(
      { ...student, statusEvents: student.events.length, hasLegalGuardian: hasLegal },
      today,
    );
  const linkedIds = new Set(student.guardians.map((g) => g.id));
  // Para o navegador vai só id e rótulo (nome e telefone, ou e-mail mascarado), nunca o
  // cadastro inteiro dos responsáveis da academia com os e-mails.
  const guardianOptions: GuardianOption[] = academyGuardians
    .filter((g) => !linkedIds.has(g.id))
    .map((g) => ({ id: g.id, label: guardianOptionLabel(g) }));
  // Aluno arquivado: sem ação de matrícula. Inativo ou cancelado: só "Remover" (o banco recusaria
  // a matrícula nova com student_not_eligible). Sem as opções (falha ao carregar), sem matricular.
  const enrollment = enrollmentControls(role, student);
  const canEnrollNow = enrollment.canEnroll && enrollOptions.ok;

  const currentBelt = belts.ok ? (belts.value.get(student.id) ?? null) : null;
  const canApprove = canApproveGraduation(role, membership.permissions);
  const latest =
    graduation.ok && graduation.value ? latestActiveGraduation(graduation.value[1]) : null;
  const query = await searchParams;
  // Só na volta de "Aprovar graduação" e de "Confirmar faixa atual".
  const approved = graduationNoticeText(query.graduacao, latest);
  // Aprovado um grau, o mestre procurava o certificado, que esta academia não emite.
  const degrees =
    approved && latest?.kind === "promotion"
      ? await loadSection(certifiesDegrees(academy.id))
      : null;
  const graduationNotice =
    graduation.ok &&
    graduation.value &&
    isUncertifiedDegree(latest, graduation.value[1], degrees?.ok ? degrees.value : null)
      ? `${approved} ${DEGREE_CERTIFICATE_TEXT}`
      : approved;
  const voidableId =
    latest && canVoidGraduation(role, membership.permissions, latest.approvedBy, user.id)
      ? latest.id
      : null;

  // Certificados (Sprint 06a): os passos certificáveis do aluno e os certificados de cada um.
  // Falham sozinhos (a seção Graduação continua, sem os controles de certificado). O financeiro não
  // vê (nem recebe a seção Graduação).
  const certificates =
    graduation.ok && graduation.value && can.seeCertificates(role)
      ? await loadSection(
          listStudentCertificateSteps({ academy, membership, user }, student.id).then(
            async (steps) => {
              // Os certificados dos passos fora da lista de certificáveis (a graduação anulada
              // cancela o certificado): continuam no histórico, riscados, com o motivo.
              const stepIds = new Set(steps.map((s) => s.graduationId));
              const others = await listCertificatesForGraduations(
                { academy, membership, user },
                graduation.value![1].map((g) => g.id).filter((gid) => !stepIds.has(gid)),
              );
              return toStudentCertificates(steps, [...others.values()].flat());
            },
          ),
        )
      : null;

  // Os cartões do alto.
  const cards = recordCards(student, readEnrollmentQuery(query), { canEdit, today, timeZone });
  // Só quando falta turma das pedidas: a que entrou e alguém tirou não é a que não entrou.
  const joined =
    cards.receipt && enrollments.ok && cards.receipt.classes > enrollments.value.length
      ? await loadSection(countJoinedClasses(academy.id, student.id))
      : undefined;
  const summary: SummaryStudent = {
    slug: academy.slug,
    role,
    today,
    status: student.status,
    birthDate: student.birthDate,
    guardians: student.guardians,
    classes: enrollments,
    joined,
    plan: finance.ok ? { ok: true, value: plans && planBrief(plans) } : finance,
  };

  const active = cards.active ? activeSummary(summary) : null;

  const base = `/app/${academy.slug}`;
  const studentPath = `${base}/students/${student.id}`;
  // Arquivado volta para a lista de arquivados, e o link diz isso.
  const backHref = student.archived ? `${base}/students?archived=1` : `${base}/students`;

  const showAttendance = !attendance.ok || attendance.value !== null;
  const showGraduation = !(graduation.ok && graduation.value === null);
  const showFinance = !(finance.ok && finance.value === null);
  // Receber (19c): o professor que o dono liberou. A ficha não traz valor nenhum: ele pede.
  const showReceive = seesReceive(role, membership.permissions);
  const showNotes = student.notes !== null;
  const showPortal = can.seePortalAccess(role);
  const managePortal = can.managePortalAccess(role);
  // Navegação "Nesta ficha": só as seções que o papel vê, na ordem da página.
  const sections = [
    ...(alerts.ok && alerts.value && alerts.value[0].length > 0
      ? [{ id: "avisos", label: "Avisos" }]
      : []),
    { id: "dados", label: "Dados" },
    { id: "responsaveis", label: "Responsáveis" },
    ...(showPortal ? [{ id: "portal", label: "Portal" }] : []),
    ...(messages ? [{ id: "recado", label: "Recado" }] : []),
    { id: "turmas", label: "Turmas" },
    ...(showAttendance ? [{ id: "frequencia", label: "Frequência" }] : []),
    ...(showGraduation ? [{ id: "graduacao", label: "Graduação" }] : []),
    ...(showFinance ? [{ id: "mensalidades", label: "Mensalidades" }] : []),
    ...(showReceive ? [{ id: "receber", label: "Receber" }] : []),
    { id: "status", label: "Status" },
    ...(canPlanAbsence ? [{ id: "ausencia", label: "Ausência combinada" }] : []),
    ...(showNotes ? [{ id: "observacoes", label: "Observações" }] : []),
  ];

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={backHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {student.archived ? "Alunos arquivados" : "Alunos"}
      </Link>

      {student.archived ? (
        <Callout tone="warning">
          Aluno arquivado. Ele não aparece na lista principal e o status não pode ser mudado.
          {canEdit && !canArchive
            ? " Para desarquivar, fale com o dono ou um administrador."
            : null}
        </Callout>
      ) : null}

      {cards.receipt ? (
        <EnrollmentReceipt summary={enrollmentSummary(summary, cards.receipt)} />
      ) : null}
      {cards.experimental ? <ExperimentalNotice summary={experimentalSummary(summary)} /> : null}
      {active ? <ActiveNotice summary={active} /> : null}

      {/* Cabeçalho da ficha: foto (ou iniciais), nome, matrícula e idade, faixa e status, as ações
          e, embaixo, a navegação entre as seções. */}
      <Card className="gap-0 py-0">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-5 px-5 pt-5 pb-5 sm:px-8 sm:pt-8 sm:pb-6">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <StudentAvatar name={student.fullName} photoUrl={student.photoUrl} />
            <div className="grid min-w-0 gap-2">
              <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.5rem]">
                {student.fullName}
              </h1>
              <p className="text-muted-foreground text-sm tabular-nums sm:text-base">
                Matrícula {formatRegistration(student.registrationNumber)}, {ageLabel}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
                <CurrentBeltChip
                  current={currentBelt}
                  declaredBelt={student.declaredBelt}
                  declaredDegree={student.declaredDegree}
                />
                <StudentStatusBadge status={student.status} />
                {awayUntil ? <PlannedAbsenceBadge awayUntil={awayUntil} /> : null}
              </div>
            </div>
          </div>
          {canEdit || canArchive ? (
            <div className="flex flex-wrap items-start gap-3">
              {canEdit ? (
                <Button asChild variant="outline" className="h-11 rounded-full px-4">
                  <Link href={`${studentPath}/edit`}>
                    <Pencil aria-hidden />
                    Editar dados
                  </Link>
                </Button>
              ) : null}
              {canArchive ? (
                <ArchiveControl
                  slug={academy.slug}
                  studentId={student.id}
                  archived={student.archived}
                />
              ) : null}
            </div>
          ) : null}
        </div>
        <nav aria-label="Seções da ficha" className="border-border/70 border-t">
          {/* Rola dentro da própria faixa no celular: a página não rola na horizontal. */}
          <ul className="relative flex gap-1.5 overflow-x-auto px-3 py-2.5 sm:px-6">
            {sections.map((section) => (
              <li key={section.id} className="shrink-0">
                <a
                  href={`#${section.id}`}
                  className="text-muted-foreground hover:bg-brand-soft hover:text-brand focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors duration-150 outline-none focus-visible:ring-3"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </Card>

      {alerts.ok && alerts.value ? (
        <AlertsPanel
          actionsHref={actionsPath(academy.slug)}
          items={alerts.value[0].map((alert) =>
            alertCardItem({
              slug: academy.slug,
              alert,
              templates: alerts.value![1],
              academyName: academy.name,
              today,
              timeZone,
              withLink: false,
              missedRolls: missedRolls.ok ? missedRolls.value.get(alert.id) : undefined,
              canPlanAbsence: can.managePlannedAbsence(role),
            }),
          )}
        />
      ) : !alerts.ok ? (
        <AlertsPanel actionsHref={actionsPath(academy.slug)} items={[]} failed />
      ) : null}

      {/*
        Celular: uma coluna, na ordem dados, responsáveis, turmas, frequência, graduação,
        mensalidades, status, observações, histórico e ciência. Telas grandes: dados do aluno e o
        que é de cada frente à esquerda; status, observações, histórico e ciência à direita.
      */}
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="grid min-w-0 gap-6 lg:gap-8">
          <SectionCard
            id="dados"
            title="Dados do aluno"
            icon={<IdCard />}
            contentClassName="grid gap-5"
          >
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-6">
              <DataItem label="Data de nascimento">
                {formatDateBR(student.birthDate)} ({ageLabel})
              </DataItem>
              <DataItem label="Data de matrícula">{formatDateBR(student.enrolledOn)}</DataItem>
              {/* Mesmos rótulos do formulário: no menor, o contato principal é o do responsável. */}
              <DataItem label={minor ? "Telefone do aluno" : "Telefone"}>
                {student.phone ? (
                  <PhoneLink phone={student.phone} />
                ) : (
                  <span className="text-muted-foreground font-normal">Não informado</span>
                )}
              </DataItem>
              <DataItem label={minor ? "E-mail do aluno" : "E-mail"}>
                {student.email ? (
                  <EmailLink email={student.email} />
                ) : (
                  <span className="text-muted-foreground font-normal">Não informado</span>
                )}
              </DataItem>
              <DataItem label="Faixa atual">
                <CurrentBeltChip
                  current={currentBelt}
                  declaredBelt={student.declaredBelt}
                  declaredDegree={student.declaredDegree}
                />
              </DataItem>
              {currentBelt ? (
                <DataItem label="Faixa declarada no cadastro">
                  <BeltChip belt={student.declaredBelt} degree={student.declaredDegree} />
                </DataItem>
              ) : null}
            </dl>
            {minor ? (
              <Callout tone="info">
                Menor de 18 anos: o contato principal é o do responsável.
              </Callout>
            ) : null}
            {optOut !== null ? (
              <div className="border-border/70 grid gap-2 border-t pt-5">
                <h3 className="text-base font-bold">Mensagens da academia</h3>
                <OptOutSwitch
                  optedOut={optOut}
                  who={student.fullName}
                  action={setContactOptOutAction.bind(null, academy.slug, "student", student.id)}
                />
                {minor ? (
                  <p className="text-muted-foreground text-sm">
                    Para menor de 18 anos, as mensagens vão ao responsável legal: a caixa dele fica
                    na ficha do responsável.
                  </p>
                ) : null}
              </div>
            ) : null}
            {canEdit ? (
              <div className="border-border/70 border-t pt-5">
                {/* Arquivado ou menor sem responsável legal: o banco recusa a foto (student_archived e
                    minor_photo_requires_guardian), então a tela não oferece o envio e diz o que falta. */}
                <StudentPhotoForm
                  slug={academy.slug}
                  studentId={student.id}
                  hasPhoto={student.photoUrl !== null}
                  uploadBlocked={
                    student.archived ? "archived" : minor && !hasLegal ? "minor" : null
                  }
                  maxBytes={PHOTO_MAX_BYTES}
                  accept={PHOTO_TYPES.join(",")}
                />
              </div>
            ) : null}
          </SectionCard>

          <SectionCard
            id="responsaveis"
            title="Responsáveis"
            icon={<UsersRound />}
            contentClassName="grid gap-4"
          >
            {activeBlocked ? (
              <Callout tone="warning">
                {noLegalGuardianMessage(
                  canLink,
                  student.guardians.map((g) => g.fullName),
                )}
              </Callout>
            ) : null}
            {suggestActive ? (
              <Callout tone="info">
                Este aluno entrou como Inativo e já tem responsável legal. Se ele está treinando,{" "}
                <a
                  href="#status"
                  className="-my-3 inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                >
                  mude o status para Ativo
                </a>
                .
              </Callout>
            ) : null}
            <GuardiansSection
              slug={academy.slug}
              studentId={student.id}
              guardians={student.guardians}
              options={guardianOptions}
              canEdit={canEditGuardians}
              canLink={canLink}
              requiresLegalGuardian={requiresLegalGuardian}
              returnTo={studentPath}
            />
            {canEditGuardians && !canLink ? (
              <p className="text-muted-foreground text-sm">
                Para vincular ou desvincular responsáveis, fale com o dono ou um administrador.
              </p>
            ) : null}
          </SectionCard>

          {showPortal ? (
            <PortalAccessSection
              academyName={academy.name}
              kind="student"
              access={portalAccess.ok ? portalAccess.value : null}
              timeZone={timeZone}
              block={portalInviteBlock({
                kind: "student",
                email: student.email,
                minor,
                inactive: student.archived || student.status === "cancelled",
              })}
              editHref={canEdit ? `${studentPath}/edit` : undefined}
              email={student.email}
              followedByGuardian={followedByGuardian.ok && followedByGuardian.value}
              actions={
                managePortal
                  ? {
                      invite: createPortalInvitationAction.bind(
                        null,
                        academy.slug,
                        "student",
                        student.id,
                      ),
                      revokeInvitation: revokePortalInvitationAction.bind(null, academy.slug),
                      revokeAccess: revokePortalAccessAction.bind(
                        null,
                        academy.slug,
                        "student",
                        student.id,
                      ),
                    }
                  : null
              }
            />
          ) : null}

          {messages ? (
            <SectionCard
              id="recado"
              title="Recado para o aluno"
              icon={<MessageSquareText />}
              tone="green"
              description="Ele lê no portal. Do menor de 18 anos, quem lê é o responsável legal."
            >
              {messages.ok ? (
                <StudentMessagePanel
                  slug={academy.slug}
                  studentId={student.id}
                  studentName={student.fullName}
                  readers={messages.value[0]}
                  sent={messages.value[1]}
                  timeZone={timeZone}
                />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar os recados agora. Recarregue a página para tentar de
                  novo.
                </SectionUnavailable>
              )}
            </SectionCard>
          ) : null}

          <SectionCard id="turmas" title="Turmas" icon={<CalendarDays />}>
            {enrollments.ok ? (
              <ClassesSection
                slug={academy.slug}
                studentId={student.id}
                studentName={student.fullName}
                rollMarks={rollMarks}
                enrollments={enrollments.value}
                // Para o navegador vão só as opções que a pessoa pode usar.
                options={canEnrollNow && enrollOptions.ok ? enrollOptions.value : []}
                canEnroll={canEnrollNow}
                canUnenroll={enrollment.canUnenroll}
                startRange={
                  can.backdateEnrollments(role)
                    ? enrollmentStartRange(today, student.enrolledOn)
                    : null
                }
                blockedReason={
                  enrollment.canEnroll && !enrollOptions.ok
                    ? "Não foi possível carregar as turmas para matricular. Recarregue a página para tentar de novo."
                    : enrollment.blockedReason
                }
              />
            ) : (
              <SectionUnavailable>
                Não foi possível carregar as turmas do aluno agora. Recarregue a página para tentar
                de novo.
              </SectionUnavailable>
            )}
          </SectionCard>

          {showAttendance ? (
            <SectionCard id="frequencia" title="Frequência" icon={<ListChecks />} tone="green">
              {attendance.ok && attendance.value ? (
                <AttendanceSection slug={academy.slug} attendance={attendance.value} />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar a frequência agora. Recarregue a página para tentar de
                  novo.
                </SectionUnavailable>
              )}
            </SectionCard>
          ) : null}

          {showGraduation ? (
            <SectionCard id="graduacao" title="Graduação" icon={<Award />} tone="purple">
              {graduationNotice ? <GraduationNotice text={graduationNotice} /> : null}
              {graduation.ok && graduation.value ? (
                <GraduationSection
                  slug={academy.slug}
                  studentId={student.id}
                  status={student.status}
                  rows={graduation.value[0]}
                  history={graduation.value[1]}
                  current={currentBelt}
                  declaredBelt={student.declaredBelt}
                  declaredDegree={student.declaredDegree}
                  today={today}
                  timeZone={timeZone}
                  canApprove={canApprove}
                  voidableId={voidableId}
                  certificates={certificates?.ok ? certificates.value : null}
                />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar a graduação agora. Recarregue a página para tentar de
                  novo.
                </SectionUnavailable>
              )}
            </SectionCard>
          ) : null}

          {competitions.ok && competitions.value === null ? null : (
            <SectionCard id="campeonatos" title="Campeonatos" icon={<Trophy />} tone="amber">
              {competitions.ok && competitions.value ? (
                <StudentCompetitionsSection
                  items={competitions.value}
                  hrefFor={(championshipId) => championshipPath(academy.slug, championshipId)}
                  listHref={championshipsPath(academy.slug)}
                />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar os campeonatos agora. Recarregue a página para tentar de
                  novo.
                </SectionUnavailable>
              )}
            </SectionCard>
          )}

          {showFinance ? (
            <SectionCard id="mensalidades" title="Mensalidades" icon={<Wallet />} tone="orange">
              {finance.ok && finance.value?.[0] ? (
                <FinanceSection
                  slug={academy.slug}
                  studentId={student.id}
                  finance={finance.value[0]}
                  // Para o navegador vão só id, nome e valor dos planos ativos.
                  plans={(finance.value[1]?.active ?? []).map((p) => ({
                    id: p.id,
                    name: p.name,
                    amountCents: p.amountCents,
                  }))}
                  timeZone={timeZone}
                  canManage={can.manageFinance(role)}
                  stopping={query[STOP_PARAM] === "1"}
                />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar as mensalidades agora. Recarregue a página para tentar
                  de novo.
                </SectionUnavailable>
              )}
            </SectionCard>
          ) : null}

          {showReceive ? (
            <SectionCard
              id="receber"
              title="Receber"
              icon={<HandCoins />}
              tone="orange"
              description="Registre a mensalidade que este aluno, ou o responsável, pagou a você."
            >
              <ReceivePanel
                slug={academy.slug}
                today={today}
                yesterday={addDaysIso(today, -1)}
                timezone={timeZone}
                studentId={student.id}
              />
            </SectionCard>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-6 lg:gap-8">
          <SectionCard
            id="status"
            title="Status"
            icon={<Activity />}
            tone="amber"
            contentClassName="grid gap-4"
          >
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Status atual:</span>
              <StudentStatusBadge status={student.status} />
            </div>
            {canChangeStatus ? (
              <StatusForm
                slug={academy.slug}
                studentId={student.id}
                current={student.status}
                targets={targets}
                activeBlocked={activeBlocked}
                planNotices={planNotices}
              />
            ) : null}
            {role === "instructor" && !student.archived ? (
              <p className="text-muted-foreground text-sm">
                Para cancelar um aluno, ou reativar um cancelado, fale com o dono ou um
                administrador.
              </p>
            ) : null}
          </SectionCard>

          {canPlanAbsence ? (
            <SectionCard id="ausencia" title="Ausência combinada" icon={<CalendarCheck2 />}>
              {planned.ok ? (
                <PlannedAbsencePanel
                  who={student.fullName}
                  awayUntil={awayUntil}
                  returnedOn={returnedOn}
                  today={today}
                  save={setPlannedAbsenceAction.bind(null, academy.slug, student.id)}
                  clear={clearPlannedAbsenceAction.bind(null, academy.slug, student.id)}
                />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar a ausência combinada agora. Recarregue a página para
                  tentar de novo.
                </SectionUnavailable>
              )}
            </SectionCard>
          ) : null}

          {student.notes !== null ? (
            <SectionCard
              id="observacoes"
              title="Observações da equipe"
              icon={<NotebookPen />}
              description="O aluno nunca vê. Só dono, administradores e professores."
              contentClassName="grid gap-5"
            >
              <NoteForm slug={academy.slug} studentId={student.id} />
              {student.notes.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Nenhuma observação registrada ainda.
                </p>
              ) : (
                <ul className="grid gap-3">
                  {student.notes.map((n) => (
                    <li key={n.id} className="bg-muted/60 rounded-2xl px-4 py-3">
                      <p className="text-sm wrap-anywhere whitespace-pre-line">{n.body}</p>
                      <Byline by={n.by} at={n.at} timeZone={timeZone} className="mt-2" />
                    </li>
                  ))}
                </ul>
              )}
              {student.notes.length >= STUDENT_HISTORY_LIMIT ? (
                <p className="text-muted-foreground text-xs">
                  Mostrando as {STUDENT_HISTORY_LIMIT} observações mais recentes.
                </p>
              ) : null}
            </SectionCard>
          ) : null}

          <SectionCard id="historico" title="Histórico de status" icon={<History />}>
            {student.events.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Nenhuma mudança de status registrada ainda.
              </p>
            ) : (
              <ol className="grid gap-4">
                {student.events.map((e) => (
                  <li
                    key={e.id}
                    className="before:bg-brand relative pl-5 before:absolute before:top-[0.45rem] before:left-0 before:size-2 before:rounded-full before:content-['']"
                  >
                    <p className="font-bold">
                      {e.from
                        ? `${STUDENT_STATUS_LABELS[e.from]} para ${STUDENT_STATUS_LABELS[e.to]}`
                        : `Cadastro como ${STUDENT_STATUS_LABELS[e.to]}`}
                    </p>
                    {/*
                      No cadastro o motivo é gerado pelo sistema ("Cadastro"): não repete.
                      Texto livre usa wrap-anywhere (e não break-words): dentro de grid, break-words
                      não reduz a largura mínima, e um link comprido esticava o item além do cartão.
                    */}
                    {e.from && e.reason ? (
                      <p className="mt-0.5 text-sm wrap-anywhere">Motivo: {e.reason}</p>
                    ) : null}
                    <Byline by={e.by} at={e.at} timeZone={timeZone} className="mt-1" />
                  </li>
                ))}
              </ol>
            )}
            {student.events.length >= STUDENT_HISTORY_LIMIT ? (
              <p className="text-muted-foreground mt-3 text-xs">
                Mostrando as {STUDENT_HISTORY_LIMIT} mudanças mais recentes.
              </p>
            ) : null}
          </SectionCard>

          <SectionCard
            id="ciencia"
            title="Ciência de uso dos dados"
            icon={<FileCheck2 />}
            tone="green"
            description="Registro, feito no cadastro, de que o aluno ou o responsável foi informado sobre o uso dos dados."
            contentClassName="grid gap-3 text-sm"
          >
            <p>
              Registrada em{" "}
              <time dateTime={student.dataNoticeConfirmedAt}>
                {formatDateTimeBR(student.dataNoticeConfirmedAt, timeZone)}
              </time>
              .
            </p>
            <p className="break-words">Versão do texto: {student.dataNoticeVersion}.</p>
            {dataNoticeText(student.dataNoticeVersion) ? (
              <details className="border-border/80 rounded-2xl border">
                <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold">
                  Ver texto
                </summary>
                <p className="border-border/80 border-t p-4">
                  {dataNoticeText(student.dataNoticeVersion)}
                </p>
              </details>
            ) : null}
          </SectionCard>
        </div>
      </div>
      <RecordAnchor />
    </div>
  );
}
