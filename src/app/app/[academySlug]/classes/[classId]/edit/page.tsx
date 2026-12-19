import { ArrowLeft, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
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
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={detailHref}
        className="text-action-ink focus-visible:ring-ring/50 -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3 lg:-mb-4"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Turma
      </Link>

      <PageHeader title="Editar turma" description={cls.name} />

      {cls.archived ? (
        // Turma arquivada não aceita edição (save_class recusa com class_archived): sem formulário.
        <div
          role="status"
          className="bg-muted flex max-w-3xl items-start gap-2 rounded-2xl p-3.5 text-sm"
        >
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Esta turma está arquivada. Desarquive a turma na página dela para editar os dados e a
            grade.
          </p>
        </div>
      ) : (
        <Card className="max-w-3xl sm:px-1">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg font-extrabold tracking-[-0.02em]">Dados da turma</h2>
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
