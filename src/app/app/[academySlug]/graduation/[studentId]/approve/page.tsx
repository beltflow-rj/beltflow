import { BadgeCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { BeltInfo } from "@/components/graduation/belt-graphic";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { approveGraduationAction } from "@/features/graduation/actions";
import { studentPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import {
  getApproverProfile,
  getBeltSystems,
  getEligibility,
  getStudentBelts,
} from "@/lib/data/graduation";
import { getAcademySettings, getStudent } from "@/lib/data/students";
import { translateDbError } from "@/lib/errors";
import {
  classSummaryItems,
  type CurrentRank,
  defaultDestinationFor,
  destinationOptions,
  stepInfos,
} from "@/lib/graduation/approval";
import { rulesPathForTrack, studentMetaLine } from "@/lib/graduation/list-view";
import { confirmBeltPath } from "@/lib/graduation/paths";
import { can, canApproveGraduation } from "@/lib/permissions/roles";
import { formatDateBR, STUDENT_STATUS_LABELS, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

import { Notice, StudentPageHeader } from "../parts";
import { ApproveForm } from "./approve-form";
import { checkGraduationDateAction } from "./check-date";

export const metadata: Metadata = { title: "Aprovar graduação" };

function SummaryItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-0.5 font-medium break-words">{children}</dd>
    </div>
  );
}

export default async function ApproveGraduationPage({
  params,
}: PageProps<"/app/[academySlug]/graduation/[studentId]/approve">) {
  const { academySlug, studentId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só o aprovador (dono, ou professor com a marca) vê esta página; os outros recebem 404.
  if (!canApproveGraduation(membership.role, membership.permissions)) notFound();
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) notFound();

  const [settings, student] = await Promise.all([
    getAcademySettings(academy.id),
    getStudent(academy.id, id.data, { withNotes: false, withPhoto: false }),
  ]);
  if (!student) notFound();

  const [rows, systems, profile] = await Promise.all([
    getEligibility(academy.id, student.id),
    getBeltSystems(academy.id),
    getApproverProfile(academy.id, membership.id),
  ]);

  const today = todayIn(settings.timezone);
  const back = studentPath(academy.slug, student.id);
  const first = rows[0];

  const header = (
    <StudentPageHeader
      backHref={back}
      title="Aprovar graduação"
      name={student.fullName}
      meta={studentMetaLine(student.registrationNumber, student.birthDate, today)}
    />
  );

  if (first?.situation === "not_graduable" || student.archived) {
    return (
      <div className="grid max-w-2xl gap-6">
        {header}
        <Notice tone="warning">
          <p>
            {student.archived
              ? "Aluno arquivado: não pode ser graduado."
              : `Aluno ${STUDENT_STATUS_LABELS[student.status].toLowerCase()}: não pode ser graduado agora.`}
          </p>
        </Notice>
      </div>
    );
  }

  if (first?.situation === "to_confirm") {
    return (
      <div className="grid max-w-2xl gap-6">
        {header}
        <Notice tone="warning">
          <p>Confirme a faixa atual do aluno antes de registrar uma graduação.</p>
        </Notice>
        <Button asChild className="h-11 w-fit rounded-full px-5">
          <Link href={confirmBeltPath(academy.slug, student.id)}>
            <BadgeCheck aria-hidden />
            Confirmar faixa atual
          </Link>
        </Button>
      </div>
    );
  }

  if (!profile || !profile.active || !profile.belt) {
    return (
      <div className="grid max-w-2xl gap-6">
        {header}
        <Notice tone="warning">
          <p>{translateDbError({ message: "approver_profile_required" })}</p>
          <p>Peça ao dono para revisar a sua ficha em Professores.</p>
        </Notice>
        <Button asChild variant="outline" className="h-11 w-fit rounded-full px-5">
          <Link href={`/app/${academy.slug}/instructors`}>
            <Users aria-hidden />
            Professores
          </Link>
        </Button>
      </div>
    );
  }

  // Faixa atual: vem nas linhas da elegibilidade; sem passo calculado (fim da trilha infantil
  // antes dos 16, por exemplo), vem de student_belts.
  let current: CurrentRank | null =
    first?.track && first.belt
      ? { track: first.track, belt: first.belt, degree: first.degree ?? 0 }
      : null;
  if (!current) current = (await getStudentBelts(academy.id)).get(student.id) ?? null;
  if (!current) notFound();

  const options = destinationOptions(rows, systems, current);
  const steps = stepInfos(rows);
  const classes = classSummaryItems(rows);

  return (
    <div className="grid gap-6 lg:gap-8">
      {header}

      {/* No computador largo, o formulário à esquerda e o resumo ao lado; no celular, o resumo
          vem antes (é o que se confere primeiro). */}
      <div className="grid max-w-2xl items-start gap-6 xl:max-w-none xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <Card className="xl:sticky xl:top-6 xl:order-2">
          <CardHeader>
            <CardTitle>
              <h2 className="text-xl font-extrabold tracking-[-0.02em]">Resumo</h2>
            </CardTitle>
            <CardDescription>
              O tempo conta da graduação registrada na academia. A IBJJF conta do registro na
              federação.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-1">
              <SummaryItem label="Faixa atual">
                <BeltInfo belt={current.belt} degree={current.degree} className="mt-1" />
              </SummaryItem>
              <SummaryItem label="Na faixa desde">
                {first?.beltSince ? formatDateBR(first.beltSince) : "Não informado"}
              </SummaryItem>
              <SummaryItem label="Última graduação">
                {first?.lastGraduatedOn ? formatDateBR(first.lastGraduatedOn) : "Não informada"}
              </SummaryItem>
              <SummaryItem label="Idade no ano">
                {first ? `${first.yearAge} anos` : "Não informada"}
              </SummaryItem>
              {classes.map((item) => (
                <SummaryItem key={item.label} label={item.label}>
                  {item.value}
                </SummaryItem>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card className="xl:order-1">
          <CardHeader>
            <CardTitle>
              <h2 className="text-xl font-extrabold tracking-[-0.02em]">Graduação</h2>
            </CardTitle>
            <CardDescription>
              A decisão é sua. O BeltFlow mostra os critérios; nada é aprovado sozinho.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {options.length === 0 ? (
              <Notice>
                <p>Não há passo à frente para registrar nesta trilha.</p>
              </Notice>
            ) : (
              <ApproveForm
                action={approveGraduationAction.bind(null, academy.slug, student.id)}
                checkDate={checkGraduationDateAction.bind(null, academy.slug, student.id)}
                studentName={student.fullName}
                current={current}
                options={options}
                initialSteps={steps}
                defaultDestination={defaultDestinationFor(options, steps)}
                today={today}
                minDate={first?.lastGraduatedOn ?? student.birthDate}
                approver={{ belt: profile.belt, degree: profile.degree }}
                cancelHref={back}
                rulesHref={
                  can.manageGraduationRules(membership.role)
                    ? rulesPathForTrack(academy.slug, current.track)
                    : null
                }
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
