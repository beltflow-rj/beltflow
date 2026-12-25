import { ArrowLeft, IdCard, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { emailChangeNote } from "@/components/portal-access/view";
import { StudentForm } from "@/components/students/student-form";
import { updateStudentAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getStudentBelts, getStudentGraduations } from "@/lib/data/graduation";
import { getStudentPortalAccess } from "@/lib/data/portal-access";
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
  const [settings, student, history, belts, portal] = await Promise.all([
    getAcademySettings(academy.id),
    getStudent(academy.id, id.data, { withNotes: false, withPhoto: false }),
    loadSection(getStudentGraduations(academy.id, id.data)),
    loadSection(getStudentBelts(academy.id)),
    can.seePortalAccess(membership.role)
      ? loadSection(getStudentPortalAccess(academy.id, id.data))
      : null,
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

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<IdCard />}
        title="Dados do aluno"
        description="Status, responsáveis e foto ficam na ficha do aluno."
      >
        <StudentForm
          key={student.id}
          mode="edit"
          action={updateStudentAction.bind(null, academy.slug, student.id)}
          today={today}
          updatedAt={student.updatedAt}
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
          emailHint={
            portal ? emailChangeNote({ access: portal.ok ? portal.value : null }) : undefined
          }
        />
      </SectionCard>
    </div>
  );
}
