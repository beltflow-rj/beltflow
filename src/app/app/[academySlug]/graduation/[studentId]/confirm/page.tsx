import { BadgeCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmStartingBeltAction } from "@/features/graduation/actions";
import { studentPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import {
  getApproverProfile,
  getBeltSystems,
  getEligibility,
  getStudentGraduations,
} from "@/lib/data/graduation";
import { getAcademySettings, getStudent } from "@/lib/data/students";
import { translateDbError } from "@/lib/errors";
import { studentMetaLine } from "@/lib/graduation/list-view";
import { approveGraduationPath } from "@/lib/graduation/paths";
import { canApproveGraduation } from "@/lib/permissions/roles";
import { STUDENT_STATUS_LABELS, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

import { BackLink, Notice } from "../parts";
import { ConfirmBeltForm, type TrackLevels } from "./confirm-form";

export const metadata: Metadata = { title: "Confirmar faixa atual" };

export default async function ConfirmBeltPage({
  params,
}: PageProps<"/app/[academySlug]/graduation/[studentId]/confirm">) {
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

  const [rows, systems, profile, history] = await Promise.all([
    getEligibility(academy.id, student.id),
    getBeltSystems(academy.id),
    getApproverProfile(academy.id, membership.id),
    getStudentGraduations(academy.id, student.id),
  ]);

  const today = todayIn(settings.timezone);
  const back = studentPath(academy.slug, student.id);
  const situation = rows[0]?.situation;

  const header = (
    <>
      <BackLink href={back}>Ficha do aluno</BackLink>
      <div className="min-w-0">
        <h1 className="text-3xl break-words">Confirmar faixa atual</h1>
        <p className="mt-1 text-sm font-semibold break-words">{student.fullName}</p>
        <p className="text-muted-foreground text-sm tabular-nums">
          {studentMetaLine(student.registrationNumber, student.birthDate, today)}
        </p>
      </div>
    </>
  );

  if (situation === "not_graduable" || student.archived) {
    return (
      <div className="mt-2 grid max-w-2xl gap-6">
        {header}
        <Notice tone="warning">
          <p>
            {student.archived
              ? "Aluno arquivado: a faixa não pode ser confirmada."
              : `Aluno ${STUDENT_STATUS_LABELS[student.status].toLowerCase()}: a faixa não pode ser confirmada agora.`}
          </p>
        </Notice>
      </div>
    );
  }

  if (situation !== "to_confirm") {
    return (
      <div className="mt-2 grid max-w-2xl gap-6">
        {header}
        <Notice>
          <p>{translateDbError({ message: "belt_already_confirmed" })}</p>
        </Notice>
        <Button asChild className="h-11 w-fit px-4">
          <Link href={approveGraduationPath(academy.slug, student.id)}>
            <BadgeCheck aria-hidden />
            Aprovar graduação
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

  // Só as faixas ligadas de cada trilha (o banco recusa faixa desligada: belt_level_inactive).
  const levels: TrackLevels = { kids: [], adults: [] };
  for (const system of systems) {
    levels[system.track] = system.levels
      .filter((l) => l.active)
      .map((l) => ({ id: l.id, belt: l.belt, maxDegrees: l.maxDegrees }));
  }

  return (
    <div className="mt-2 grid max-w-2xl gap-6">
      {header}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Ponto de partida do histórico</h2>
          </CardTitle>
          <CardDescription>
            Isto não é uma graduação: registra a faixa que o aluno já tem hoje, a partir da qual o
            BeltFlow passa a contar o tempo. Depois da confirmação, a faixa declarada no cadastro
            não muda mais.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ConfirmBeltForm
            action={confirmStartingBeltAction.bind(null, academy.slug, student.id)}
            studentName={student.fullName}
            birthDate={student.birthDate}
            declaredBelt={student.declaredBelt}
            declaredDegree={student.declaredDegree}
            hasHistory={history.length > 0}
            levels={levels}
            today={today}
            approver={{ belt: profile.belt, degree: profile.degree }}
            cancelHref={back}
          />
        </CardContent>
      </Card>
    </div>
  );
}
