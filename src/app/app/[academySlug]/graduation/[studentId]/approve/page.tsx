import { BadgeCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { BeltChip } from "@/components/students/belt-chip";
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
  type CurrentRank,
  defaultDestinationFor,
  destinationOptions,
  stepInfos,
} from "@/lib/graduation/approval";
import { criterionText, type EligibilityRow } from "@/lib/graduation/domain";
import { confirmBeltPath } from "@/lib/graduation/paths";
import { canApproveGraduation } from "@/lib/permissions/roles";
import { formatDateBR, STUDENT_STATUS_LABELS, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

import { BackLink, Notice } from "../parts";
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

/** Aulas da faixa e desde o último grau, como o banco contou (criteria das linhas). */
function classLines(rows: readonly EligibilityRow[]): string[] {
  const out = new Map<string, string>();
  for (const row of rows) {
    for (const c of row.criteria) {
      if ((c.key === "classes_in_belt" || c.key === "classes_since_degree") && !out.has(c.key)) {
        out.set(c.key, criterionText(c));
      }
    }
  }
  return [...out.values()];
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
    <>
      <BackLink href={back}>Ficha do aluno</BackLink>
      <div className="min-w-0">
        <h1 className="text-3xl break-words">Aprovar graduação</h1>
        <p className="text-muted-foreground mt-1 text-sm break-words">{student.fullName}</p>
      </div>
    </>
  );

  if (first?.situation === "not_graduable" || student.archived) {
    return (
      <div className="mt-2 grid max-w-2xl gap-6">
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
      <div className="mt-2 grid max-w-2xl gap-6">
        {header}
        <Notice tone="warning">
          <p>Confirme a faixa atual do aluno antes de registrar uma graduação.</p>
        </Notice>
        <Button asChild className="h-11 w-fit px-4">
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
      <div className="mt-2 grid max-w-2xl gap-6">
        {header}
        <Notice tone="warning">
          <p>{translateDbError({ message: "approver_profile_required" })}</p>
          <p>Peça ao dono para revisar a sua ficha em Professores.</p>
        </Notice>
        <Button asChild variant="outline" className="h-11 w-fit px-4">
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
  const classes = classLines(rows);

  return (
    <div className="mt-2 grid max-w-2xl gap-6">
      {header}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Resumo</h2>
          </CardTitle>
          <CardDescription>
            O tempo conta da graduação registrada na academia. A IBJJF conta do registro na
            federação.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <SummaryItem label="Faixa atual">
              <BeltChip belt={current.belt} degree={current.degree} />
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
            {classes.length > 0 ? (
              <SummaryItem label="Aulas">
                {classes.map((line) => (
                  <span key={line} className="block font-normal">
                    {line}
                  </span>
                ))}
              </SummaryItem>
            ) : null}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Graduação</h2>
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
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
