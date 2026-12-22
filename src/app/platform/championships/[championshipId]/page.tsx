import { ArrowLeft, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill } from "@/components/app/status-pill";
import { ArchiveChampionshipControl } from "@/components/championships/archive-control";
import { ChampionshipForm } from "@/components/championships/championship-form";
import { OfficialLink } from "@/components/championships/official-link";
import { CheckedOn } from "@/components/championships/pills";
import { toChampionshipDefaults } from "@/components/championships/types";
import {
  platformArchiveChampionshipAction,
  platformSaveChampionshipAction,
} from "@/features/championships/actions";
import {
  checkedAtLabel,
  PLATFORM_CHAMPIONSHIPS_PATH,
  platformChampionshipPath,
} from "@/lib/championships/domain";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { getPlatformChampionship } from "@/lib/data/championships";

export const metadata: Metadata = { title: "Editar evento do catálogo" };

/**
 * Editar (e arquivar) um evento do catálogo BeltFlow: só `platform_admins`. Salvar marca a
 * conferência como agora. Arquivar tira o evento da lista das academias; os resultados lançados
 * pelas academias continuam nos quadros e nas fichas.
 */
export default async function PlatformChampionshipPage({
  params,
}: PageProps<"/platform/championships/[championshipId]">) {
  const { championshipId } = await params;
  await requireUser(platformChampionshipPath(championshipId));
  if (!(await checkPlatformAdmin())) notFound();
  const c = await getPlatformChampionship(championshipId);
  if (!c) notFound();

  return (
    <AuthedShell nextPath={platformChampionshipPath(c.id)}>
      <div className="grid gap-6 lg:gap-8">
        <Link
          href={PLATFORM_CHAMPIONSHIPS_PATH}
          className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Catálogo de campeonatos
        </Link>
        <PageHeader
          title={c.name}
          description={
            c.archivedAt
              ? "Evento arquivado: as academias não o veem mais na lista."
              : "Evento do catálogo, visto por todas as academias."
          }
        />
        <div className="flex flex-wrap items-center gap-3">
          {c.archivedAt ? <StatusPill tone="inactive">Arquivado</StatusPill> : null}
          {c.checkedAt ? (
            <CheckedOn text={checkedAtLabel(c.checkedAt, "America/Sao_Paulo")} stale={c.stale} />
          ) : null}
          {/* Arquivado: sem o link oficial (SEG-M1). */}
          {c.officialUrl && !c.archivedAt ? (
            <OfficialLink url={c.officialUrl} eventName={c.name} />
          ) : null}
        </div>
        {c.archivedAt ? null : (
          <>
            <SectionCard
              roomy
              className="max-w-3xl"
              icon={<Trophy />}
              tone="orange"
              title="Dados do evento"
              description="Ao salvar, a data de hoje vira a data da conferência."
            >
              <ChampionshipForm
                action={platformSaveChampionshipAction.bind(null, c.id)}
                defaults={toChampionshipDefaults(c)}
                submitLabel="Salvar evento"
                cancelHref={PLATFORM_CHAMPIONSHIPS_PATH}
              />
            </SectionCard>
            <div className="max-w-3xl">
              <ArchiveChampionshipControl
                action={platformArchiveChampionshipAction.bind(null, c.id)}
                doneHref={PLATFORM_CHAMPIONSHIPS_PATH}
                eventName={c.name}
              />
            </div>
          </>
        )}
      </div>
    </AuthedShell>
  );
}
