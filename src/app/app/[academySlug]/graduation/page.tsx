import { Award, BadgeCheck, Info, ListChecks, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { PageHeader } from "@/components/app/page-header";
import { certificatesPath } from "@/components/certificates/view";
import { BeltDistributionCard } from "@/components/graduation/belt-distribution";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateLong } from "@/lib/classes/format";
import { requireAcademy } from "@/lib/data/academies";
import { getBeltSystems, getEligibility, getRegistrationNumbers } from "@/lib/data/graduation";
import { getAcademySettings } from "@/lib/data/students";
import {
  GRADUATION_LIST_LABELS,
  GRADUATION_LISTS,
  groupByStudent,
  hasPartialData,
  listCounts,
} from "@/lib/graduation/domain";
import {
  cardSteps,
  cardsInList,
  emptyListText,
  FILTERED_EMPTY_TEXT,
  filterCards,
  GRADUATION_SEARCH_MAX,
  parseTrackParam,
  rulesPathForTrack,
  studentMetaLine,
  TRACK_FILTERS,
} from "@/lib/graduation/list-view";
import { graduationPath, startingBeltsPath } from "@/lib/graduation/paths";
import { can, canApproveGraduation } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { todayIn } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { PartialDataFootnote } from "./criteria";
import { graduationHighlight } from "./highlight";
import { GraduationStudentCard, QueueHeader } from "./student-card";

export const metadata: Metadata = { title: "Graduações" };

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
  no_step: "sem-passo",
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
  const canEditRules = can.manageGraduationRules(membership.role);

  const q = one(sp.q)?.slice(0, GRADUATION_SEARCH_MAX).trim() ?? "";
  const trackParam = one(sp.trilha);
  const track = parseTrackParam(trackParam);

  // A elegibilidade é o conteúdo da página: se falhar, a página mostra o erro (error.tsx). O aviso
  // de critérios não revisados é à parte e falha sozinho (some, sem derrubar as listas).
  // A matrícula do cartão também falha sozinha (o cartão mostra só a idade).
  const [rows, systems, settings, registrations] = await Promise.all([
    getEligibility(academy.id),
    loadSection(getBeltSystems(academy.id)),
    getAcademySettings(academy.id),
    loadSection(getRegistrationNumbers(academy.id)),
  ]);
  const notReviewed = systems.ok && systems.value.some((s) => s.reviewedAt === null);
  const today = todayIn(settings.timezone);
  const registration = (id: string) => (registrations.ok ? registrations.value.get(id) : null);

  const cards = filterCards(groupByStudent(rows), { track, q });
  const counts = listCounts(cards);
  const filtered = Boolean(q || track);
  // Com filtro ou busca, as listas vazias somem (B6). "Sem passo à frente" é rara: vazia, some sempre.
  const visibleLists = GRADUATION_LISTS.filter(
    (list) => (!filtered && list !== "no_step") || counts[list] > 0,
  );
  // "Dados parciais" explicado uma vez só, no fim da página, se algum passo mostrado tiver.
  const partialData = cards.some(
    (card) => card.list !== "to_confirm" && cardSteps(card).steps.some(hasPartialData),
  );
  // Professor sem a marca: só lê (B7).
  const readOnlyInstructor = membership.role === "instructor" && !canApprove;

  const base = graduationPath(academy.slug);
  const href = (next: { trilha?: string; q?: string }) => {
    const usp = new URLSearchParams();
    const merged = { trilha: track ? trackParam : undefined, q: q || undefined, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) usp.set(k, v);
    const s = usp.toString();
    return s ? `${base}?${s}` : base;
  };

  // O destaque e "Alunos por faixa" olham a academia inteira (sem os filtros da fila).
  const allCards = groupByStudent(rows);
  const allCounts = listCounts(allCards);
  const highlight = graduationHighlight(allCounts, canApprove, academy.slug);

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Graduações"
        description={
          <>
            O BeltFlow mostra quem está pronto. A decisão é sempre do mestre.
            {readOnlyInstructor ? (
              <span className="mt-1 block">
                Só o dono e os professores com a marca Aprova graduações avaliam.
              </span>
            ) : null}
          </>
        }
        action={
          <>
            <Button asChild variant="outline" className="h-11 rounded-full px-5">
              <Link href={rulesPathForTrack(academy.slug, track)}>
                <ListChecks aria-hidden />
                Critérios
              </Link>
            </Button>
            {can.seeCertificates(membership.role) ? (
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <Link href={certificatesPath(academy.slug)}>
                  <Award aria-hidden />
                  Certificados
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <HighlightCard
          eyebrow={formatDateLong(today)}
          title={highlight.title}
          description={highlight.description}
          action={
            highlight.action ? (
              <HighlightLink href={highlight.action.href}>{highlight.action.label}</HighlightLink>
            ) : null
          }
          beltinho={{ pose: highlight.pose, decorative: true }}
          className="xl:min-h-full"
        />
        <BeltDistributionCard cards={allCards} className="min-w-0 xl:min-h-full" />
      </div>

      {notReviewed ? (
        <div
          role="status"
          className="bg-info-soft flex items-start gap-3 rounded-2xl px-4 py-3 text-sm sm:px-5"
        >
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Padrão baseado no Sistema de Graduação da IBJJF (v3.3, jun/2026), com escolhas do
            BeltFlow marcadas. A confirmar pelo mestre.{" "}
            <Link
              href={rulesPathForTrack(academy.slug, track)}
              className="text-action-ink inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
            >
              Ver critérios
            </Link>
          </p>
        </div>
      ) : null}

      <div className="grid gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form role="search" action={base} className="flex min-w-0 gap-2 lg:w-[26rem]">
            {track ? <input type="hidden" name="trilha" value={trackParam} /> : null}
            <label htmlFor="busca-graduacao" className="sr-only">
              Buscar aluno pelo nome
            </label>
            <div className="relative min-w-0 flex-1">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                id="busca-graduacao"
                name="q"
                defaultValue={q}
                placeholder="Nome do aluno"
                maxLength={GRADUATION_SEARCH_MAX}
                className="bg-card h-11 rounded-full pl-10"
                autoComplete="off"
              />
            </div>
            <Button type="submit" variant="outline" className="h-11 rounded-full px-5">
              Buscar
            </Button>
          </form>

          <nav
            aria-label="Filtrar por trilha"
            className="relative -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0"
          >
            {TRACK_FILTERS.map((f) => {
              const active = (f.param ?? null) === (track ? trackParam : null);
              return (
                <Link
                  key={f.label}
                  href={href({ trilha: f.param })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "focus-visible:ring-ring/50 flex min-h-11 shrink-0 items-center rounded-full border px-5 text-sm font-semibold transition-colors outline-none focus-visible:ring-3",
                    active
                      ? "bg-brand border-brand text-primary-foreground"
                      : "bg-card border-border hover:bg-muted",
                  )}
                >
                  {f.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {visibleLists.length > 0 ? (
          <nav aria-label="Listas da graduação">
            <ul className="flex flex-wrap gap-x-5 gap-y-0 text-sm">
              {visibleLists.map((list) => (
                <li key={list}>
                  <a
                    href={`#${LIST_ANCHOR[list]}`}
                    className="text-action-ink inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
                  >
                    {GRADUATION_LIST_LABELS[list]}
                    <span className="text-muted-foreground ml-1 font-normal tabular-nums">
                      ({counts[list]})
                    </span>
                  </a>
                </li>
              ))}
              {filtered ? (
                <li>
                  <Link
                    href={base}
                    className="text-foreground inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
                  >
                    Limpar filtros
                  </Link>
                </li>
              ) : null}
            </ul>
          </nav>
        ) : filtered ? (
          <p className="text-sm">
            <Link
              href={base}
              className="text-foreground inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              Limpar filtros
            </Link>
          </p>
        ) : null}
      </div>

      {filtered && visibleLists.length === 0 ? (
        <Card className="px-6 sm:px-8">
          <p className="text-muted-foreground text-base">{FILTERED_EMPTY_TEXT}</p>
        </Card>
      ) : null}

      {visibleLists.map((list) => {
        const listCards = cardsInList(cards, list);
        const headingId = `${LIST_ANCHOR[list]}-titulo`;
        return (
          <section
            key={list}
            id={LIST_ANCHOR[list]}
            aria-labelledby={headingId}
            className="bg-card text-card-foreground ring-foreground/[0.06] shadow-card grid min-w-0 scroll-mt-6 gap-2 rounded-(--radius-card) px-5 pt-6 pb-2 ring-1 sm:px-8 sm:pt-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id={headingId}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-extrabold tracking-[-0.02em]"
              >
                {GRADUATION_LIST_LABELS[list]}
                <span className="bg-brand-soft text-brand inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2.5 text-sm font-bold tabular-nums">
                  {counts[list]}
                  <span className="sr-only"> {counts[list] === 1 ? "aluno" : "alunos"}</span>
                </span>
              </h2>
              {list === "to_confirm" && canApprove && listCards.length > 0 ? (
                <Button asChild variant="outline" className="h-11 rounded-full px-5">
                  <Link href={startingBeltsPath(academy.slug)}>
                    <BadgeCheck aria-hidden />
                    Conferir faixas
                  </Link>
                </Button>
              ) : null}
            </div>
            {listCards.length === 0 ? (
              <p className="text-muted-foreground pt-1 pb-5 text-sm">
                {emptyListText(list, filtered)}
              </p>
            ) : (
              <div className="grid min-w-0 pt-3">
                <QueueHeader />
                <ul className="divide-border/70 grid min-w-0 divide-y">
                  {listCards.map((card) => (
                    <GraduationStudentCard
                      key={card.studentId}
                      slug={academy.slug}
                      card={card}
                      canApprove={canApprove}
                      canEditRules={canEditRules}
                      meta={studentMetaLine(
                        registration(card.studentId),
                        card.steps[0]?.birthDate ?? today,
                        today,
                      )}
                    />
                  ))}
                </ul>
              </div>
            )}
          </section>
        );
      })}

      {partialData ? <PartialDataFootnote /> : null}
    </div>
  );
}
