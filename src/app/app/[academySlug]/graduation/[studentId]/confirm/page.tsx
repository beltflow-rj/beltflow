import { BadgeCheck } from "lucide-react";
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
  getDeclaredBeltDates,
  getEligibility,
  getStudentGraduations,
} from "@/lib/data/graduation";
import { getAcademySettings, getStudent } from "@/lib/data/students";
import { translateDbError } from "@/lib/errors";
import { signerHelp } from "@/lib/graduation/approval";
import { studentMetaLine } from "@/lib/graduation/list-view";
import { approveGraduationPath, startingBeltsPath } from "@/lib/graduation/paths";
import { pageParam, usableSheetDates } from "@/lib/graduation/starting-belts";
import { canApproveGraduation } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { STUDENT_STATUS_LABELS, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

import { ApproverProfileNotice, Notice, StudentPageHeader } from "../parts";
import { ConfirmBeltForm, type TrackLevels } from "./confirm-form";

export const metadata: Metadata = { title: "Confirmar faixa atual" };

export default async function ConfirmBeltPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/graduation/[studentId]/confirm">) {
  const { academySlug, studentId } = await params;
  // ?lista=2: a pessoa veio da página 2 de "Conferir faixas" e volta para ela.
  const listPage = pageParam((await searchParams).lista);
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

  // As datas da planilha só adiantam o preenchimento: se a leitura falhar, os campos ficam vazios.
  const [rows, systems, profile, history, sheetDates] = await Promise.all([
    getEligibility(academy.id, student.id),
    getBeltSystems(academy.id),
    getApproverProfile(academy.id, membership.id),
    getStudentGraduations(academy.id, student.id),
    loadSection(getDeclaredBeltDates(academy.id, student.id)),
  ]);

  const today = todayIn(settings.timezone);
  const back = listPage
    ? startingBeltsPath(academy.slug, listPage)
    : studentPath(academy.slug, student.id);
  const situation = rows[0]?.situation;

  const header = (
    <StudentPageHeader
      backHref={back}
      backLabel={listPage ? "Conferir faixas" : undefined}
      title="Confirmar faixa atual"
      name={student.fullName}
      meta={studentMetaLine(student.registrationNumber, student.birthDate, today)}
    />
  );

  if (situation === "not_graduable" || student.archived) {
    return (
      <div className="grid max-w-2xl gap-6">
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
      <div className="grid max-w-2xl gap-6">
        {header}
        <Notice>
          <p>{translateDbError({ message: "belt_already_confirmed" })}</p>
        </Notice>
        {situation === "no_step" ? null : (
          <Button asChild className="h-11 w-fit rounded-full px-5">
            <Link href={approveGraduationPath(academy.slug, student.id)}>
              <BadgeCheck aria-hidden />
              Aprovar graduação
            </Link>
          </Button>
        )}
      </div>
    );
  }

  if (!profile || !profile.active || !profile.belt) {
    return (
      <div className="grid max-w-2xl gap-6">
        {header}
        <ApproverProfileNotice slug={academy.slug} role={membership.role} />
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
    <div className="grid max-w-2xl gap-6">
      {header}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-xl font-extrabold tracking-[-0.02em]">
              Ponto de partida do histórico
            </h2>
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
            sheetDates={usableSheetDates(
              sheetDates.ok ? sheetDates.value : null,
              student.birthDate,
              today,
            )}
            hasHistory={history.length > 0}
            levels={levels}
            today={today}
            approver={{ name: profile.fullName, belt: profile.belt, degree: profile.degree }}
            signerHelp={signerHelp(membership.role)}
            cancelHref={back}
            listPage={listPage}
          />
        </CardContent>
      </Card>
    </div>
  );
}
