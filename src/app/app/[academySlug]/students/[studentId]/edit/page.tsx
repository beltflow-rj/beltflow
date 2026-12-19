import { ArrowLeft, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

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
    <div className="mt-2 grid gap-6">
      <Link
        href={detailHref}
        className="text-primary inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Ficha do aluno
      </Link>

      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Editar aluno</h1>
          <p className="text-muted-foreground mt-1 text-sm break-words">
            {student.fullName}, matrícula {formatRegistration(student.registrationNumber)}
          </p>
        </div>
      </div>

      {student.archived ? (
        <div
          role="status"
          className="bg-muted flex max-w-2xl items-start gap-2 rounded-lg p-3 text-sm"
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

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Dados do aluno</h2>
          </CardTitle>
          <CardDescription>Status, responsáveis e foto ficam na ficha do aluno.</CardDescription>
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
