import { ChevronDown, SlidersHorizontal } from "lucide-react";
import Link from "next/link";

import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import { BRAZIL_UFS, ORGANIZER_LABELS, ORGANIZERS } from "@/lib/championships/domain";

import { activeFilterCount, type ChampionshipFilters, formatMonthLabel } from "./view";

/**
 * Filtros da lista de campeonatos (UF, organizador, mês e "Passados"): um formulário GET comum,
 * que funciona sem JavaScript e deixa a URL compartilhável. "Limpar" só aparece com filtro ativo.
 */
function FiltersForm({
  action,
  filters,
  months,
  clearHref,
  idPrefix,
}: {
  /** A própria lista (o formulário manda para ela). */
  action: string;
  filters: ChampionshipFilters;
  /** Os meses do seletor (AAAA-MM), do mês de hoje em diante. */
  months: readonly string[];
  clearHref: string | null;
  /** Ids únicos: o formulário aparece duas vezes (celular e computador), um de cada vez. */
  idPrefix: string;
}) {
  // O mês filtrado pode ser um que já passou (link antigo): ele entra na lista para não sumir.
  const monthOptions =
    filters.month && !months.includes(filters.month) ? [filters.month, ...months] : months;
  return (
    <form
      method="get"
      action={action}
      role="search"
      aria-label="Filtrar campeonatos"
      className="bg-card shadow-card ring-foreground/[0.06] grid gap-4 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <div className="grid grid-cols-2 items-start gap-3 sm:gap-4 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
        <SelectField
          name="uf"
          id={`${idPrefix}-uf`}
          label="UF"
          defaultValue={filters.state ?? ""}
          className="min-w-0"
        >
          <option value="">Todas</option>
          {BRAZIL_UFS.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="organizador"
          id={`${idPrefix}-organizador`}
          label="Organizador"
          defaultValue={filters.organizer ?? ""}
          className="min-w-0"
        >
          <option value="">Todos</option>
          {ORGANIZERS.map((o) => (
            <option key={o} value={o}>
              {ORGANIZER_LABELS[o]}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="mes"
          id={`${idPrefix}-mes`}
          label="Mês"
          defaultValue={filters.month ?? ""}
          className="col-span-2 min-w-0 lg:col-span-1"
        >
          <option value="">Qualquer mês</option>
          {monthOptions.map((m) => (
            <option key={m} value={m}>
              {formatMonthLabel(m)}
            </option>
          ))}
        </SelectField>
        <CheckboxField
          name="passados"
          id={`${idPrefix}-passados`}
          value="1"
          label="Mostrar os passados"
          defaultChecked={filters.past}
          className="col-span-2 self-end lg:col-span-1 lg:pb-0.5"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-11 rounded-full px-5">
          <SlidersHorizontal aria-hidden />
          Filtrar
        </Button>
        {clearHref ? (
          <Button asChild variant="ghost" className="h-11 rounded-full px-4">
            <Link href={clearHref}>Limpar filtros</Link>
          </Button>
        ) : null}
      </div>
    </form>
  );
}

type FiltersProps = {
  /** A própria lista (o formulário manda para ela). */
  action: string;
  filters: ChampionshipFilters;
  /** Os meses do seletor (AAAA-MM), do mês de hoje em diante. */
  months: readonly string[];
  clearHref: string | null;
};

/**
 * Os filtros da lista. No computador, à vista. No celular (UX-M5), recolhidos num "Filtrar (n)"
 * (n: filtros ativos) para o primeiro evento aparecer logo na primeira tela; abre no lugar, sem
 * JavaScript (`<details>`). O formulário escondido pelo CSS some também para o leitor de tela.
 */
export function ChampionshipFiltersForm(props: FiltersProps) {
  const active = activeFilterCount(props.filters);
  return (
    <>
      <details className="group/filters min-w-0 md:hidden" data-filters-toggle>
        <summary className="bg-card ring-border hover:bg-muted focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 outline-none focus-visible:ring-3 [&_svg]:size-4 [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden />
          {active > 0 ? `Filtrar (${active})` : "Filtrar"}
          {active > 0 ? (
            <span className="sr-only">
              , {active === 1 ? "1 filtro ativo" : `${active} filtros ativos`}
            </span>
          ) : null}
          <ChevronDown
            className="transition-transform duration-150 group-open/filters:rotate-180 motion-reduce:transition-none"
            aria-hidden
          />
        </summary>
        <div className="mt-3">
          <FiltersForm {...props} idPrefix="filtro-celular" />
        </div>
      </details>
      <div className="max-md:hidden">
        <FiltersForm {...props} idPrefix="filtro" />
      </div>
    </>
  );
}
