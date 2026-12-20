import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { MedalTable, MedalTotals } from "@/components/championships/medal-board";
import { ChampionshipsEmptyState } from "@/components/championships/notice";
import { parseYear } from "@/components/championships/view";
import { Button } from "@/components/ui/button";
import {
  championshipMedalsPath,
  championshipPath,
  championshipsPath,
} from "@/lib/championships/domain";
import { requireAcademy } from "@/lib/data/academies";
import { MEDAL_BOARD_MIN_YEAR, medalBoard } from "@/lib/data/championships";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Quadro de medalhas" };

/**
 * Quadro de medalhas da academia (plano 4.2): por ano, os resultados de cada evento (ouro, prata,
 * bronze e participações) e o total, que é a soma das linhas. Os números vêm de medal_board, a
 * mesma fonte das fichas dos alunos (C4). Quem vê campeonatos vê o quadro.
 */
export default async function MedalsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/championships/medals">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.seeChampionships(membership.role)) notFound();

  const { timezone } = await getAcademySettings(academy.id);
  const currentYear = Number(todayIn(timezone).slice(0, 4));
  const year = Math.min(currentYear + 1, parseYear(sp.ano, currentYear));
  const rows = await medalBoard(academy.id, year);
  const sorted = [...rows].sort(
    (a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name, "pt-BR"),
  );
  const base = championshipMedalsPath(academy.slug);
  const yearHref = (y: number) => (y === currentYear ? base : `${base}?ano=${y}`);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={championshipsPath(academy.slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Campeonatos
      </Link>

      <PageHeader
        title="Quadro de medalhas"
        description="Os resultados dos atletas da academia, evento por evento. O total do ano é a soma das linhas."
      />

      <nav aria-label="Escolher o ano" className="flex items-center justify-between gap-3">
        {year > MEDAL_BOARD_MIN_YEAR ? (
          <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
            <Link href={yearHref(year - 1)}>
              <ChevronLeft aria-hidden />
              {year - 1}
            </Link>
          </Button>
        ) : (
          <span />
        )}
        <p className="text-xl font-extrabold tabular-nums" aria-live="polite">
          {year}
        </p>
        {year < currentYear + 1 ? (
          <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
            <Link href={yearHref(year + 1)}>
              {year + 1}
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        ) : (
          <span />
        )}
      </nav>

      <MedalTotals rows={sorted} year={year} />

      {sorted.length === 0 ? (
        <ChampionshipsEmptyState
          title={`Nenhum resultado em ${year}.`}
          description="Os resultados entram na ficha de cada evento, depois que ele começa."
        />
      ) : (
        <MedalTable rows={sorted} hrefFor={(id) => championshipPath(academy.slug, id)} />
      )}
    </div>
  );
}
