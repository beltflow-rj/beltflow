import { Info, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAcademy } from "@/lib/data/academies";
import { getBeltSystems, getEligibility } from "@/lib/data/graduation";
import {
  GRADUATION_LIST_LABELS,
  GRADUATION_LISTS,
  groupByStudent,
  listCounts,
} from "@/lib/graduation/domain";
import {
  cardsInList,
  emptyListText,
  filterCards,
  GRADUATION_SEARCH_MAX,
  parseTrackParam,
  studentsCount,
  TRACK_FILTERS,
} from "@/lib/graduation/list-view";
import { graduationPath, graduationRulesPath } from "@/lib/graduation/paths";
import { can, canApproveGraduation } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

import { GraduationStudentCard } from "./student-card";

export const metadata: Metadata = { title: "Graduação" };

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Âncora de cada lista (atalhos no topo da página). */
const LIST_ANCHOR = {
  adult_transition: "passagem",
  ready: "prontos",
  near: "proximos",
  no_criterion: "sem-criterio",
  to_confirm: "a-confirmar",
} as const;

export default async function GraduationPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/graduation">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Financeiro não vê graduação (só a faixa atual, na ficha e na lista de alunos).
  if (!can.seeGraduation(membership.role)) notFound();
  const canApprove = canApproveGraduation(membership.role, membership.permissions);

  const q = one(sp.q)?.slice(0, GRADUATION_SEARCH_MAX).trim() ?? "";
  const trackParam = one(sp.trilha);
  const track = parseTrackParam(trackParam);

  // A elegibilidade é o conteúdo da página: se falhar, a página mostra o erro (error.tsx). O aviso
  // de critérios não revisados é à parte e falha sozinho (some, sem derrubar as listas).
  const [rows, systems] = await Promise.all([
    getEligibility(academy.id),
    loadSection(getBeltSystems(academy.id)),
  ]);
  const notReviewed = systems.ok && systems.value.some((s) => s.reviewedAt === null);

  const cards = filterCards(groupByStudent(rows), { track, q });
  const counts = listCounts(cards);
  const filtered = Boolean(q || track);

  const base = graduationPath(academy.slug);
  const href = (next: { trilha?: string; q?: string }) => {
    const usp = new URLSearchParams();
    const merged = { trilha: track ? trackParam : undefined, q: q || undefined, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) usp.set(k, v);
    const s = usp.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="mt-2 grid gap-6">
      <div className="min-w-0">
        <h1 className="text-3xl break-words">Graduação</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          O BeltFlow mostra quem está pronto. A decisão é sempre do mestre.
        </p>
      </div>

      {notReviewed ? (
        <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Padrão baseado no Sistema de Graduação da IBJJF (v3.3, jun/2026), com escolhas do
            BeltFlow marcadas. A confirmar pelo mestre.{" "}
            <Link
              href={graduationRulesPath(academy.slug)}
              className="text-primary font-semibold underline-offset-4 hover:underline"
            >
              Ver critérios
            </Link>
          </p>
        </div>
      ) : null}

      <form role="search" action={base} className="flex gap-2">
        {track ? <input type="hidden" name="trilha" value={trackParam} /> : null}
        <label htmlFor="busca-graduacao" className="sr-only">
          Buscar aluno pelo nome
        </label>
        <Input
          id="busca-graduacao"
          name="q"
          defaultValue={q}
          placeholder="Nome do aluno"
          maxLength={GRADUATION_SEARCH_MAX}
          className="h-11"
          autoComplete="off"
        />
        <Button type="submit" variant="outline" className="h-11 px-4">
          <Search aria-hidden />
          Buscar
        </Button>
      </form>

      <nav aria-label="Filtrar por trilha" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {TRACK_FILTERS.map((f) => {
          const active = (f.param ?? null) === (track ? trackParam : null);
          return (
            <Link
              key={f.label}
              href={href({ trilha: f.param })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors",
                active
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card hover:bg-muted",
              )}
            >
              {f.label}
            </Link>
          );
        })}
      </nav>

      <nav aria-label="Listas da graduação">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {GRADUATION_LISTS.map((list) => (
            <li key={list}>
              <a
                href={`#${LIST_ANCHOR[list]}`}
                className="text-primary inline-flex min-h-11 items-center underline-offset-4 hover:underline"
              >
                {GRADUATION_LIST_LABELS[list]}
                <span className="text-muted-foreground ml-1 tabular-nums">({counts[list]})</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {filtered ? (
        <p className="text-sm">
          <Link href={base} className="text-primary underline-offset-4 hover:underline">
            Limpar filtros
          </Link>
        </p>
      ) : null}

      {GRADUATION_LISTS.map((list) => {
        const listCards = cardsInList(cards, list);
        const headingId = `${LIST_ANCHOR[list]}-titulo`;
        return (
          <section
            key={list}
            id={LIST_ANCHOR[list]}
            aria-labelledby={headingId}
            className="grid scroll-mt-4 gap-3"
          >
            <h2 id={headingId} className="flex flex-wrap items-baseline gap-x-2 text-xl">
              {GRADUATION_LIST_LABELS[list]}
              <span className="text-muted-foreground text-sm font-normal tabular-nums">
                {studentsCount(counts[list])}
              </span>
            </h2>
            {listCards.length === 0 ? (
              <p className="bg-card text-muted-foreground rounded-xl border p-4 text-sm">
                {emptyListText(list, filtered)}
              </p>
            ) : (
              <ul className="grid min-w-0 gap-3 lg:grid-cols-2">
                {listCards.map((card) => (
                  <GraduationStudentCard
                    key={card.studentId}
                    slug={academy.slug}
                    card={card}
                    canApprove={canApprove}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
