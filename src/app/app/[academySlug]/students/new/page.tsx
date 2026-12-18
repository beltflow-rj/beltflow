import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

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
    <div className="mt-2 grid gap-6">
      <Link
        href={listHref}
        className="text-primary inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Alunos
      </Link>

      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Cadastrar aluno</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            A matrícula é gerada automaticamente.
          </p>
        </div>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Dados do aluno</h2>
          </CardTitle>
          <CardDescription>Responsáveis e foto entram depois, na ficha do aluno.</CardDescription>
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
