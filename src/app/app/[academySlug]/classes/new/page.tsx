import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { ClassForm } from "@/components/classes/class-form";
import { nextScheduleRow } from "@/components/classes/class-schedule-rows";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveClassAction } from "@/features/classes/actions";
import type { ClassFormValues } from "@/lib/classes/form-data";
import { classesPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { listInstructorOptions } from "@/lib/data/classes";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Nova turma" };

export default async function NewClassPage({
  params,
}: PageProps<"/app/[academySlug]/classes/new">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de cadastro, a página não existe para o papel (404, sem revelar nada).
  if (!can.manageClasses(membership.role)) notFound();

  const instructors = await listInstructorOptions(academy.id);
  const listHref = classesPath(academy.slug);
  // Turma nova já começa com um horário na grade: o caso comum é ter aula na semana.
  const defaults: ClassFormValues = {
    name: "",
    audience: "all",
    minAge: "",
    maxAge: "",
    defaultInstructorId: "",
    capacity: "",
    schedules: [nextScheduleRow([])],
  };

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-action-ink focus-visible:ring-ring/50 -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3 lg:-mb-4"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Turmas
      </Link>

      <PageHeader
        title="Nova turma"
        description={"A grade da semana define as aulas que aparecem na Frequência."}
      />

      <Card className="max-w-3xl sm:px-1">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg font-extrabold tracking-[-0.02em]">Dados da turma</h2>
          </CardTitle>
          <CardDescription>Os alunos entram depois, na página da turma.</CardDescription>
        </CardHeader>
        <CardContent>
          <ClassForm
            mode="create"
            action={saveClassAction.bind(null, academy.slug, null)}
            defaults={defaults}
            instructors={instructors}
            instructorsHref={`/app/${academy.slug}/instructors`}
            cancelHref={listHref}
          />
        </CardContent>
      </Card>
    </div>
  );
}
