import { ArrowLeft, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import { StudentForm } from "@/components/students/student-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createStudentAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Cadastrar aluno" };

export default async function NewStudentPage({
  params,
}: PageProps<"/app/[academySlug]/students/new">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de cadastro, a página não existe para o papel (404, sem revelar nada).
  if (!can.editStudents(membership.role)) notFound();

  const settings = await getAcademySettings(academy.id);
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
        title="Cadastrar aluno"
        description={<>A matrícula é gerada automaticamente.</>}
      />

      <Card className="max-w-3xl sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <div className="flex min-w-0 items-center gap-3">
            <StatIcon>
              <UserPlus />
            </StatIcon>
            <div className="grid min-w-0 gap-0.5">
              <CardTitle>
                <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em]">
                  Dados do aluno
                </h2>
              </CardTitle>
              <CardDescription>
                Responsáveis e foto entram depois, na ficha do aluno.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <StudentForm
            mode="create"
            action={createStudentAction.bind(null, academy.slug)}
            today={today}
            cancelHref={listHref}
          />
        </CardContent>
      </Card>
    </div>
  );
}
