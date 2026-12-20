import { ArrowLeft, Info, Pencil, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { toStudentCertificates } from "@/components/certificates/view";
import { BeltChip } from "@/components/students/belt-chip";
import { StudentStatusBadge } from "@/components/students/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAcademy } from "@/lib/data/academies";
import {
  listCertificatesForGraduations,
  listStudentCertificateSteps,
} from "@/lib/data/certificates";
import { getStudentAttendance } from "@/lib/data/attendance";
import { listEnrollableClasses, listStudentEnrollments } from "@/lib/data/classes";
import { getStudentFinance, listPlans } from "@/lib/data/finance";
import { getEligibility, getStudentBelts, getStudentGraduations } from "@/lib/data/graduation";
import {
  getAcademySettings,
  getStudent,
  listGuardians,
  STUDENT_HISTORY_LIMIT,
} from "@/lib/data/students";
import { latestActiveGraduation } from "@/lib/graduation/student-view";
import {
  allowedStatusTargets,
  can,
  canApproveGraduation,
  canVoidGraduation,
} from "@/lib/permissions/roles";
import {
  ageOn,
  DATA_NOTICE_TEXT,
  DATA_NOTICE_VERSION,
  formatDateBR,
  formatDateTimeBR,
  formatRegistration,
  type GuardianOption,
  guardianOptionLabel,
  isMinor,
  STUDENT_STATUS_LABELS,
  todayIn,
} from "@/lib/students/domain";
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
import { GraduationSection } from "./graduation-section";
import { GuardiansSection } from "./guardians-section";
import { NoteForm } from "./note-form";
import { StatusForm } from "./status-form";
import { enrollmentControls } from "./student-classes";
import { StudentPhotoForm } from "./student-photo";

export const metadata: Metadata = { title: "Ficha do aluno" };

/** Iniciais do primeiro e do último nome, ignorando o que não começa com letra ("(fictício)"). */
function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("pt-BR");
}

function StudentAvatar({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const shape = "size-20 shrink-0 rounded-full sm:size-24";
  if (photoUrl) {
    // unoptimized: a URL assinada dura poucos minutos e não há remotePatterns configurado.
    return (
      <Image
        src={photoUrl}
        alt={`Foto de ${name}`}
        width={96}
        height={96}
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
        "bg-muted text-muted-foreground flex items-center justify-center text-2xl font-bold",
        shape,
      )}
    >
      {initials(name)}
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <CardTitle>
      <h2 className="text-lg">{children}</h2>
    </CardTitle>
  );
}

function DataItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-0.5 font-medium break-words">{children}</dd>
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
    <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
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
  ] = await Promise.all([
    getAcademySettings(academy.id),
    getStudent(academy.id, id.data, {
      withNotes: can.seeNotes(role),
      withPhoto: can.seePhotos(role),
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
    // página nem busca. Os planos (seletor) só para quem grava (dono e financeiro).
    can.seeFinance(role)
      ? loadSection(
          Promise.all([
            getStudentFinance(academy.id, id.data),
            can.manageFinance(role) ? listPlans(academy.id) : Promise.resolve(null),
          ]),
        )
      : emptySection(null),
  ]);
  if (!student) notFound();

  const timeZone = settings.timezone;
  const today = todayIn(timeZone);
  const age = ageOn(student.birthDate, today);
  const ageLabel = `${age} ${age === 1 ? "ano" : "anos"}`;
  const minor = isMinor(student.birthDate, today);
  const hasLegal = student.guardians.some((g) => g.isLegal);
  const activeBlocked = minor && !hasLegal;
  // Mesma regra do banco (unlink_guardian): menor ativo não fica sem responsável legal.
  const requiresLegalGuardian = minor && student.status === "active";
  const targets = student.archived ? [] : allowedStatusTargets(role, student.status);
  const canChangeStatus = targets.some((t) => !(t === "active" && activeBlocked));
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

  const base = `/app/${academy.slug}`;
  const studentPath = `${base}/students/${student.id}`;
  // Arquivado volta para a lista de arquivados, e o link diz isso.
  const backHref = student.archived ? `${base}/students?archived=1` : `${base}/students`;

  return (
    <div className="mt-2 grid gap-6">
      <Link
        href={backHref}
        className="text-primary inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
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

      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <StudentAvatar name={student.fullName} photoUrl={student.photoUrl} />
          <div className="min-w-0">
            <h1 className="text-3xl break-words">{student.fullName}</h1>
            <p className="text-muted-foreground mt-1 text-sm tabular-nums">
              Matrícula {formatRegistration(student.registrationNumber)}, {ageLabel}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <StudentStatusBadge status={student.status} />
              <CurrentBeltChip
                current={currentBelt}
                declaredBelt={student.declaredBelt}
                declaredDegree={student.declaredDegree}
              />
            </div>
          </div>
        </div>
        {canEdit || canArchive ? (
          <div className="flex flex-wrap items-start gap-3">
            {canEdit ? (
              <Button asChild variant="outline" className="h-11 px-4">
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

      {/*
        Celular: uma coluna, na ordem dados, turmas, frequência, graduação, responsáveis, status,
        histórico, ciência e observações. Telas grandes: dados, turmas, frequência, graduação,
        responsáveis e observações
        à esquerda; status, histórico e ciência à direita, ocupando as duas linhas (a linha 2 é
        1fr, então a coluna da direita não abre espaço entre os cartões da esquerda).
      */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="grid min-w-0 gap-6 lg:col-start-1 lg:row-start-1">
          <Card>
            <CardHeader>
              <SectionTitle>Dados do aluno</SectionTitle>
            </CardHeader>
            <CardContent className="grid gap-5">
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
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
              {canEdit ? (
                <div className="border-t pt-5">
                  {/* Menor sem responsável legal: o banco recusa a foto (minor_photo_requires_guardian),
                      então a tela não oferece o envio e explica o que falta. */}
                  <StudentPhotoForm
                    slug={academy.slug}
                    studentId={student.id}
                    hasPhoto={student.photoUrl !== null}
                    uploadBlocked={minor && !hasLegal}
                    maxBytes={PHOTO_MAX_BYTES}
                    accept={PHOTO_TYPES.join(",")}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionTitle>Turmas</SectionTitle>
            </CardHeader>
            <CardContent>
              {enrollments.ok ? (
                <ClassesSection
                  slug={academy.slug}
                  studentId={student.id}
                  studentName={student.fullName}
                  enrollments={enrollments.value}
                  // Para o navegador vão só as opções que a pessoa pode usar.
                  options={canEnrollNow && enrollOptions.ok ? enrollOptions.value : []}
                  canEnroll={canEnrollNow}
                  canUnenroll={enrollment.canUnenroll}
                  blockedReason={
                    enrollment.canEnroll && !enrollOptions.ok
                      ? "Não foi possível carregar as turmas para matricular. Recarregue a página para tentar de novo."
                      : enrollment.blockedReason
                  }
                />
              ) : (
                <SectionUnavailable>
                  Não foi possível carregar as turmas do aluno agora. Recarregue a página para
                  tentar de novo.
                </SectionUnavailable>
              )}
            </CardContent>
          </Card>

          {!attendance.ok || attendance.value ? (
            <Card>
              <CardHeader>
                <SectionTitle>Frequência</SectionTitle>
              </CardHeader>
              <CardContent>
                {attendance.ok && attendance.value ? (
                  <AttendanceSection slug={academy.slug} attendance={attendance.value} />
                ) : (
                  <SectionUnavailable>
                    Não foi possível carregar a frequência agora. Recarregue a página para tentar de
                    novo.
                  </SectionUnavailable>
                )}
              </CardContent>
            </Card>
          ) : null}

          {graduation.ok && graduation.value === null ? null : (
            <Card>
              <CardHeader>
                <SectionTitle>Graduação</SectionTitle>
              </CardHeader>
              <CardContent>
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
              </CardContent>
            </Card>
          )}

          {finance.ok && finance.value === null ? null : (
            <Card id="mensalidades" className="scroll-mt-4">
              <CardHeader>
                <SectionTitle>Mensalidades</SectionTitle>
              </CardHeader>
              <CardContent>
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
                  />
                ) : (
                  <SectionUnavailable>
                    Não foi possível carregar as mensalidades agora. Recarregue a página para tentar
                    de novo.
                  </SectionUnavailable>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <SectionTitle>Responsáveis</SectionTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {activeBlocked ? (
                <Callout tone="warning">
                  Menor de 18 anos sem responsável legal. Ele só fica ativo depois de ter um
                  responsável legal vinculado.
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
            </CardContent>
          </Card>
        </div>

        <div className="grid min-w-0 gap-6 lg:col-start-2 lg:row-[1/span_2]">
          <Card>
            <CardHeader>
              <SectionTitle>Status</SectionTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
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
                />
              ) : null}
              {role === "instructor" && !student.archived ? (
                <p className="text-muted-foreground text-sm">
                  Para cancelar um aluno, ou reativar um cancelado, fale com o dono ou um
                  administrador.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionTitle>Histórico de status</SectionTitle>
            </CardHeader>
            <CardContent>
              {student.events.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Nenhuma mudança de status registrada ainda.
                </p>
              ) : (
                <ol className="grid gap-4">
                  {student.events.map((e) => (
                    <li key={e.id} className="border-l-2 pl-3">
                      <p className="font-semibold">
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionTitle>Ciência de uso dos dados</SectionTitle>
              <CardDescription>
                Registro, feito no cadastro, de que o aluno ou o responsável foi informado sobre o
                uso dos dados.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p>
                Registrada em{" "}
                <time dateTime={student.dataNoticeConfirmedAt}>
                  {formatDateTimeBR(student.dataNoticeConfirmedAt, timeZone)}
                </time>
                .
              </p>
              <p className="break-words">Versão do texto: {student.dataNoticeVersion}.</p>
              {student.dataNoticeVersion === DATA_NOTICE_VERSION ? (
                <details className="rounded-lg border">
                  <summary className="cursor-pointer px-4 py-3 font-semibold">Ver texto</summary>
                  <p className="border-t p-4">{DATA_NOTICE_TEXT}</p>
                </details>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {student.notes !== null ? (
          <div className="grid min-w-0 gap-6 lg:col-start-1 lg:row-start-2">
            <Card>
              <CardHeader>
                <SectionTitle>Observações</SectionTitle>
                <CardDescription>
                  Visíveis só para dono, administradores e professores.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-5">
                <NoteForm slug={academy.slug} studentId={student.id} />
                {student.notes.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Nenhuma observação registrada ainda.
                  </p>
                ) : (
                  <ul className="grid gap-3">
                    {student.notes.map((n) => (
                      <li key={n.id} className="rounded-lg border p-3">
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
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
