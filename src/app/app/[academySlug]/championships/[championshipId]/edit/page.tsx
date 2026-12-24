import { ArrowLeft, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ChampionshipForm } from "@/components/championships/championship-form";
import { toChampionshipDefaults } from "@/components/championships/types";
import { saveAcademyChampionshipAction } from "@/features/championships/actions";
import { championshipPath } from "@/lib/championships/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getChampionship } from "@/lib/data/championships";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Editar evento" };

/** Editar um evento DA academia (dono e admin). O do catálogo BeltFlow não se edita aqui: 404. */
export default async function EditChampionshipPage({
  params,
}: PageProps<"/app/[academySlug]/championships/[championshipId]/edit">) {
  const { academySlug, championshipId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageAcademyChampionships(membership.role)) notFound();
  const championship = await getChampionship(academy.id, championshipId);
  if (!championship || !championship.isAcademyEvent || championship.archivedAt) notFound();
  const detailHref = championshipPath(academy.slug, championship.id);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={detailHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {championship.name}
      </Link>

      <PageHeader
        title="Editar evento"
        description="Ao salvar, a data de hoje vira a data da conferência do evento."
      />

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<Trophy />}
        tone="orange"
        title="Dados do evento"
      >
        <ChampionshipForm
          ownEvent
          action={saveAcademyChampionshipAction.bind(null, academy.slug, championship.id)}
          defaults={toChampionshipDefaults(championship)}
          submitLabel="Salvar evento"
          cancelHref={detailHref}
        />
      </SectionCard>
    </div>
  );
}
