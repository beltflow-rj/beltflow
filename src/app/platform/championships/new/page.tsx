import { ArrowLeft, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ChampionshipForm } from "@/components/championships/championship-form";
import { EMPTY_CHAMPIONSHIP_DEFAULTS } from "@/components/championships/types";
import { platformSaveChampionshipAction } from "@/features/championships/actions";
import { PLATFORM_CHAMPIONSHIPS_PATH } from "@/lib/championships/domain";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Novo evento do catálogo" };

/** Novo evento do catálogo BeltFlow (só `platform_admins`). */
export default async function PlatformNewChampionshipPage() {
  const path = `${PLATFORM_CHAMPIONSHIPS_PATH}/new`;
  await requireUser(path);
  if (!(await checkPlatformAdmin())) notFound();

  return (
    <AuthedShell nextPath={path}>
      <div className="grid gap-6 lg:gap-8">
        <Link
          href={PLATFORM_CHAMPIONSHIPS_PATH}
          className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Catálogo de campeonatos
        </Link>
        <PageHeader
          title="Novo evento do catálogo"
          description="Todas as academias veem este evento. Copie os dados do site do organizador."
        />
        <SectionCard
          roomy
          className="max-w-3xl"
          icon={<Trophy />}
          tone="orange"
          title="Dados do evento"
          description="Nada de nome de aluno nem de equipe: o catálogo é igual para todas as academias."
        >
          <ChampionshipForm
            action={platformSaveChampionshipAction.bind(null, null)}
            defaults={EMPTY_CHAMPIONSHIP_DEFAULTS}
            submitLabel="Cadastrar evento"
            pendingLabel="Cadastrando…"
            cancelHref={PLATFORM_CHAMPIONSHIPS_PATH}
          />
        </SectionCard>
      </div>
    </AuthedShell>
  );
}
