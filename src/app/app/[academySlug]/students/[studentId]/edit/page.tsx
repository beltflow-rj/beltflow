import { ArrowLeft, IdCard, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import { StudentForm } from "@/components/students/student-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateStudentAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getStudentBelts, getStudentGraduations } from "@/lib/data/graduation";
import { getAcademySettings, getStudent } from "@/lib/data/students";
import {
  BIRTH_DATE_HISTORY_HINT,
  beltLockText,
  exactDegreeValue,
} from "@/lib/graduation/student-view";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { formatPhoneBR, formatRegistration, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Editar aluno" };

export default async function EditStudentPage({
  params,
}: PageProps<"/app/[academySlug]/students/[studentId]/edit">) {
  const { academySlug, studentId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de edição, a página não existe para o papel (404, sem revelar nada).
  if (!can.editStudents(membership.role)) notFound();
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) notFound();

  // Histórico de graduação (Sprint 04): com qualquer linha, mesmo anulada, a faixa declarada
  // trava (update_student recusa a mudança com belt_already_confirmed). Se o histórico não
  // carregar, o formulário segue como antes e o banco continua barrando a mudança.
  const [settings, student, history, belts] = await Promise.all([
    getAcademySettings(academy.id),
    getStudent(academy.id, id.data, { withNotes: false, withPhoto: false }),
    loadSection(getStudentGraduations(academy.id, id.data)),
    loadSection(getStudentBelts(academy.id)),
  ]);
  if (!student) notFound();
  const hasHistory = history.ok && history.value.length > 0;
  const current = belts.ok ? (belts.value.get(student.id) ?? null) : null;

  const today = todayIn(settings.timezone);
  const detailHref = `/app/${academy.slug}/students/${student.id}`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={detailHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Ficha do aluno
      </Link>

      <PageHeader
        title="Editar aluno"
        description={
          <>
            {student.fullName}, matrícula {formatRegistration(student.registrationNumber)}
          </>
        }
      />

      {student.archived ? (
        <div
          role="status"
          className="bg-warning-soft flex max-w-3xl items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
        >
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Aluno arquivado. Você pode corrigir os dados aqui.
            {/* Só dono e admin desarquivam: o professor não recebe uma orientação que não consegue seguir. */}
            {can.archiveStudents(membership.role)
              ? " Para mudar o status, desarquive o aluno na ficha."
              : " Para mudar o status, o aluno precisa ser desarquivado: fale com o dono ou um administrador."}
          </p>
        </div>
      ) : null}

      <Card className="max-w-3xl sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <div className="flex min-w-0 items-center gap-3">
            <StatIcon>
              <IdCard />
            </StatIcon>
            <div className="grid min-w-0 gap-0.5">
              <CardTitle>
                <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em]">
                  Dados do aluno
                </h2>
              </CardTitle>
              <CardDescription>
                Status, responsáveis e foto ficam na ficha do aluno.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <StudentForm
            key={student.id}
            mode="edit"
            action={updateStudentAction.bind(null, academy.slug, student.id)}
            today={today}
            cancelHref={detailHref}
            defaults={{
              fullName: student.fullName,
              birthDate: student.birthDate,
              email: student.email ?? "",
              phone: formatPhoneBR(student.phone),
              enrolledOn: student.enrolledOn,
              declaredBelt: student.declaredBelt ?? "",
              // 0 e null significam "Sem grau" no formulário. Travada, a faixa volta exatamente
              // como está gravada (0 não vira vazio), senão o banco veria uma mudança.
              declaredDegree: hasHistory
                ? exactDegreeValue(student.declaredDegree)
                : student.declaredDegree
                  ? String(student.declaredDegree)
                  : "",
            }}
            beltLock={
              hasHistory
                ? beltLockText(current, {
                    belt: student.declaredBelt,
                    degree: student.declaredDegree,
                  })
                : undefined
            }
            birthDateHint={hasHistory ? BIRTH_DATE_HISTORY_HINT : undefined}
          />
        </CardContent>
      </Card>
    </div>
  );
}
