import { ArrowLeft, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { loadEnrollmentSetup } from "@/components/students/enrollment-setup";
import { StudentForm } from "@/components/students/student-form";
import { createStudentAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Novo aluno" };

export default async function NewStudentPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/students/new">) {
  const { academySlug } = await params;
  // Da chamada (newTrialStudentPath): a pessoa que ninguém conhece vem experimentar.
  const trial = (await searchParams).situation === "trial";
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de cadastro, a página não existe para o papel (404, sem revelar nada).
  if (!can.editStudents(membership.role)) notFound();

  const [settings, enrollment] = await Promise.all([
    getAcademySettings(academy.id),
    loadEnrollmentSetup(academy.id, membership.role, null),
  ]);
  const today = todayIn(settings.timezone);
  const listHref = `/app/${academy.slug}/students`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Alunos
      </Link>

      <PageHeader
        title="Novo aluno"
        description="O número de matrícula é gerado automaticamente."
      />

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<UserPlus />}
        title="Dados do aluno"
        description="A foto entra depois, na ficha do aluno."
      >
        <StudentForm
          mode="create"
          action={createStudentAction.bind(null, academy.slug)}
          today={today}
          defaults={trial ? { situation: "trial" } : undefined}
          enrollment={enrollment}
          cancelHref={listHref}
        />
      </SectionCard>
    </div>
  );
}
