import { ArrowLeft, CalendarDays, Globe, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SectionCard } from "@/components/app/section-card";
import { PageHeader } from "@/components/app/page-header";
import { ClassForm } from "@/components/classes/class-form";
import { ShowOnSiteToggle } from "@/components/site-settings/show-on-site-toggle";
import { siteSettingsPath } from "@/components/site-settings/view";
import { saveClassAction } from "@/features/classes/actions";
import { setClassShowOnSiteAction } from "@/features/site/actions";
import { classFormDefaults, classVersion } from "@/lib/classes/form-data";
import { classPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { getClass, listInstructorOptions } from "@/lib/data/classes";
import { getSiteSettings } from "@/lib/data/site";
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

  // "Aparece no site" (Sprint 07b): dono e admin, os mesmos que editam a turma hoje.
  const showOnSite = can.showOnSite(membership.role);
  const [cls, instructors, site] = await Promise.all([
    getClass(academy.id, id.data, { role: membership.role }),
    listInstructorOptions(academy.id),
    showOnSite ? getSiteSettings(academy.id) : null,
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
        <SectionCard
          roomy
          className="max-w-3xl"
          icon={<CalendarDays />}
          title="Dados da turma"
          description="Os alunos ficam na página da turma."
        >
          <ClassForm
            key={cls.id}
            mode="edit"
            action={saveClassAction.bind(null, academy.slug, cls.id)}
            defaults={values}
            version={classVersion(cls)}
            instructors={instructors}
            inactiveDefaultInstructor={inactiveDefaultInstructor}
            instructorsHref={`/app/${academy.slug}/instructors`}
            cancelHref={detailHref}
          />
        </SectionCard>
      )}

      {site && !cls.archived ? (
        <SectionCard
          className="max-w-3xl"
          icon={<Globe />}
          title="No site da academia"
          description={
            <>
              Os horários da turma aparecem no site com o nome, o público e a faixa etária. Veja o
              site em{" "}
              <Link
                href={siteSettingsPath(academy.slug)}
                className="text-action-ink font-bold underline-offset-4 hover:underline"
              >
                Configurações, Site da academia
              </Link>
              .
            </>
          }
        >
          <ShowOnSiteToggle
            action={setClassShowOnSiteAction.bind(
              null,
              academy.slug,
              cls.id,
              !site.classIdsOnSite.includes(cls.id),
            )}
            classLabel={cls.name}
            enabled={site.classIdsOnSite.includes(cls.id)}
          />
        </SectionCard>
      ) : null}
    </div>
  );
}
