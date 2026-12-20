import { Medal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionLink, PageHeader } from "@/components/app/page-header";
import { ChampionshipCard } from "@/components/championships/championship-card";
import { ChampionshipFiltersForm } from "@/components/championships/filters-form";
import {
  ChampionshipsDisclaimer,
  ChampionshipsEmptyState,
} from "@/components/championships/notice";
import {
  countEvents,
  filtersHref,
  formatMonthLabel,
  hasFilters,
  nextMonths,
  parseFilters,
} from "@/components/championships/view";
import { Button } from "@/components/ui/button";
import {
  championshipMedalsPath,
  championshipPath,
  championshipsPath,
  ORGANIZER_LABELS,
} from "@/lib/championships/domain";
import { requireAcademy } from "@/lib/data/academies";
import { type Championship, listChampionships } from "@/lib/data/championships";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Campeonatos" };

/** Os que já acabaram, do mais recente para o mais antigo. */
function pastFirst(a: Championship, b: Championship): number {
  return b.endsOn.localeCompare(a.endsOn) || a.name.localeCompare(b.name, "pt-BR");
}

/**
 * Campeonatos (Sprint 08b, plano 4.1): o catálogo da BeltFlow e os eventos da própria academia,
 * os próximos primeiro, com filtros por UF, organizador e mês e, se a pessoa pedir, os passados.
 * O aviso do topo lembra que o site oficial é a fonte; a conferência com mais de 30 dias aparece
 * em destaque no cartão. Todos os papéis menos o financeiro (o banco confere de novo).
 */
export default async function ChampionshipsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/championships">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.seeChampionships(role)) notFound();

  const filters = parseFilters(sp);
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const common = {
    state: filters.state ?? undefined,
    organizer: filters.organizer ?? undefined,
  };

  // Com mês: só os eventos daquele mês (passados inclusive). Sem mês: os próximos (e os que estão
  // acontecendo); com "Passados", também os que já acabaram, numa seção à parte.
  const [current, withPast] = await Promise.all([
    filters.month
      ? listChampionships(academy.id, { ...common, month: filters.month })
      : listChampionships(academy.id, { ...common, from: today }),
    filters.past && !filters.month
      ? listChampionships(academy.id, { ...common, includePast: true })
      : Promise.resolve([] as Championship[]),
  ]);
  const upcoming = filters.month ? current : current.filter((c) => c.endsOn >= today);
  const currentIds = new Set(upcoming.map((c) => c.id));
  const past = filters.month
    ? []
    : withPast.filter((c) => c.endsOn < today && !currentIds.has(c.id)).sort(pastFirst);

  const base = championshipsPath(academy.slug);
  const filtered = hasFilters(filters);
  const manage = can.manageAcademyChampionships(role);
  const card = (c: Championship) => (
    <ChampionshipCard
      key={c.id}
      championship={c}
      href={championshipPath(academy.slug, c.id)}
      timeZone={timezone}
    />
  );
  const filterText = [
    filters.state,
    filters.organizer ? ORGANIZER_LABELS[filters.organizer] : null,
    filters.month ? formatMonthLabel(filters.month) : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Campeonatos"
        description={
          upcoming.length === 0
            ? filtered
              ? "Nenhum evento com esses filtros."
              : "Nenhum evento marcado por enquanto."
            : filters.month
              ? `${countEvents(upcoming.length)} em ${formatMonthLabel(filters.month)}.`
              : `${countEvents(upcoming.length)} pela frente. Os mais próximos primeiro.`
        }
        action={
          <>
            <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
              <Link href={championshipMedalsPath(academy.slug)}>
                <Medal aria-hidden />
                Quadro de medalhas
              </Link>
            </Button>
            {manage ? <ActionLink href={`${base}/new`}>Novo evento da academia</ActionLink> : null}
          </>
        }
      />

      <ChampionshipsDisclaimer>
        O link de cada evento leva ao site do organizador, numa aba nova.
      </ChampionshipsDisclaimer>

      <ChampionshipFiltersForm
        // A navegação no cliente (ex.: "Limpar filtros") não remonta o formulário: a chave faz os
        // campos voltarem ao filtro da URL.
        key={filtersHref(academy.slug, filters)}
        action={base}
        filters={filters}
        months={nextMonths(today)}
        clearHref={filtered ? base : null}
      />

      <section aria-labelledby="proximos" className="grid gap-3">
        <h2
          id="proximos"
          className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
        >
          {filters.month ? `Em ${formatMonthLabel(filters.month)}` : "Próximos"}
          <span className="text-muted-foreground text-sm font-semibold tabular-nums">
            {upcoming.length}
          </span>
        </h2>
        {filterText ? (
          <p className="text-muted-foreground -mt-1 text-sm">Filtro: {filterText}.</p>
        ) : null}
        {upcoming.length === 0 ? (
          <ChampionshipsEmptyState
            title={filtered ? "Nenhum evento com esses filtros." : "Nenhum evento pela frente."}
            description={
              filtered
                ? "Troque a UF, o organizador ou o mês, ou limpe os filtros."
                : manage
                  ? "A equipe da BeltFlow cadastra os grandes eventos. Um festival interno ou uma copa da região, cadastre em “Novo evento da academia”."
                  : "A equipe da BeltFlow cadastra os grandes eventos, e a academia, os eventos locais."
            }
            action={
              filtered ? (
                <Button asChild variant="outline" className="h-11 rounded-full px-5">
                  <Link href={filtersHref(academy.slug, {})}>Limpar filtros</Link>
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className="grid items-start gap-3 lg:grid-cols-2">{upcoming.map(card)}</ul>
        )}
      </section>

      {filters.past && !filters.month ? (
        <section aria-labelledby="passados" className="grid gap-3">
          <h2
            id="passados"
            className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
          >
            Passados
            <span className="text-muted-foreground text-sm font-semibold tabular-nums">
              {past.length}
            </span>
          </h2>
          {past.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nenhum evento passado com esses filtros.
            </p>
          ) : (
            <ul className="grid items-start gap-3 lg:grid-cols-2">{past.map(card)}</ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
