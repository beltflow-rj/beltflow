import { ArrowLeft, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ClassForm } from "@/components/classes/class-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveClassAction } from "@/features/classes/actions";
import { classFormDefaults } from "@/lib/classes/form-data";
import { classPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { getClass, listInstructorOptions } from "@/lib/data/classes";
import { can } from "@/lib/permissions/roles";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Editar turma" };

export default async function EditClassPage({
  params,
}: PageProps<"/app/[academySlug]/classes/[classId]/edit">) {
  const { academySlug, classId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de edição, a página não existe para o papel (404, sem revelar nada).
  if (!can.manageClasses(membership.role)) notFound();
  const id = uuidSchema.safeParse(classId);
  if (!id.success) notFound();

  const [cls, instructors] = await Promise.all([
    getClass(academy.id, id.data, { role: membership.role }),
    listInstructorOptions(academy.id),
  ]);
  if (!cls) notFound();

  const detailHref = classPath(academy.slug, cls.id);
  // Professor padrão inativo nunca entra no select (save_class recusaria): começa vazio, com aviso.
  const { values, inactiveDefaultInstructor } = classFormDefaults(cls);

  return (
    <div className="mt-2 grid gap-6">
      <Link
        href={detailHref}
        className="text-primary inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Turma
      </Link>

      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Editar turma</h1>
          <p className="text-muted-foreground mt-1 text-sm break-words">{cls.name}</p>
        </div>
      </div>

      {cls.archived ? (
        // Turma arquivada não aceita edição (save_class recusa com class_archived): sem formulário.
        <div
          role="status"
          className="bg-muted flex max-w-3xl items-start gap-2 rounded-lg p-3 text-sm"
        >
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Esta turma está arquivada. Desarquive a turma na página dela para editar os dados e a
            grade.
          </p>
        </div>
      ) : (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Dados da turma</h2>
            </CardTitle>
            <CardDescription>Os alunos ficam na página da turma.</CardDescription>
          </CardHeader>
          <CardContent>
            <ClassForm
              key={cls.id}
              mode="edit"
              action={saveClassAction.bind(null, academy.slug, cls.id)}
              defaults={values}
              instructors={instructors}
              inactiveDefaultInstructor={inactiveDefaultInstructor}
              instructorsHref={`/app/${academy.slug}/instructors`}
              cancelHref={detailHref}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
