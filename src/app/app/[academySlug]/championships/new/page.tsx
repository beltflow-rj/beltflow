import { ArrowLeft, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ChampionshipForm } from "@/components/championships/championship-form";
import { EMPTY_CHAMPIONSHIP_DEFAULTS } from "@/components/championships/types";
import { saveAcademyChampionshipAction } from "@/features/championships/actions";
import { championshipsPath } from "@/lib/championships/domain";
import { requireAcademy } from "@/lib/data/academies";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Novo evento da academia" };

/**
 * "Novo evento da academia" (D-S8-9): um festival interno ou uma copa da região, visível só para
 * esta academia. Dono e admin. Os grandes eventos vêm do catálogo da BeltFlow.
 */
export default async function NewChampionshipPage({
  params,
}: PageProps<"/app/[academySlug]/championships/new">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageAcademyChampionships(membership.role)) notFound();
  const listHref = championshipsPath(academy.slug);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Campeonatos
      </Link>

      <PageHeader
        title="Novo evento da academia"
        description="Um festival interno ou uma copa da região. Só a sua academia vê este evento; os grandes campeonatos vêm do catálogo da BeltFlow."
      />

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<Trophy />}
        tone="orange"
        title="Dados do evento"
        description="O link oficial é a fonte das datas e das regras: confira sempre por lá."
      >
        <ChampionshipForm
          ownEvent
          action={saveAcademyChampionshipAction.bind(null, academy.slug, null)}
          defaults={EMPTY_CHAMPIONSHIP_DEFAULTS}
          submitLabel="Cadastrar evento"
          pendingLabel="Cadastrando…"
          cancelHref={listHref}
        />
      </SectionCard>
    </div>
  );
}
