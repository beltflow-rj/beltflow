import {
  Archive,
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  Info,
  MapPin,
  Pencil,
  UserPlus,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ArchiveChampionshipControl } from "@/components/championships/archive-control";
import { AthleteRow } from "@/components/championships/athlete-row";
import { EntryForm } from "@/components/championships/entry-form";
import {
  ChampionshipsDisclaimer,
  ChampionshipsEmptyState,
} from "@/components/championships/notice";
import { OfficialLink } from "@/components/championships/official-link";
import { ChampionshipStatusPill, CheckedOn } from "@/components/championships/pills";
import { countAthletes, eventSubtitle, placeText } from "@/components/championships/view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  archiveAcademyChampionshipAction,
  clearCompetitionResultAction,
  deleteCompetitionEntryAction,
  recordCompetitionResultAction,
  saveCompetitionEntryAction,
} from "@/features/championships/actions";
import {
  canRecordResult,
  championshipPhase,
  championshipsPath,
  checkedAtLabel,
  formatChampionshipDates,
} from "@/lib/championships/domain";
import { requireAcademy } from "@/lib/data/academies";
import { hasInstructorProfile } from "@/lib/data/actions";
import {
  getChampionship,
  listCompetitionCandidates,
  listCompetitionEntries,
} from "@/lib/data/championships";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { emptySection, loadSection } from "@/lib/sections";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Campeonato" };

function DataItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-[0.8125rem]">{label}</dt>
      <dd className="mt-1 text-[0.9375rem] font-semibold break-words">{children}</dd>
    </div>
  );
}

/**
 * Ficha do evento (Sprint 08b, plano 4.2): os dados do evento com o link oficial (aba nova), os
 * atletas da academia com a categoria, a situação e o resultado, e "Inscrever aluno". Quem marca
 * atletas e resultados: dono, admin e professor (este só com os alunos das turmas dele, o banco
 * confere). Evento de outra academia, arquivado ou inexistente: 404.
 */
export default async function ChampionshipPage({
  params,
}: PageProps<"/app/[academySlug]/championships/[championshipId]">) {
  const { academySlug, championshipId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.seeChampionships(role)) notFound();

  const championship = await getChampionship(academy.id, championshipId);
  if (!championship) notFound();
  const c = championship;

  // Evento arquivado: a ficha continua (a ficha do aluno e o quadro de medalhas apontam para ela),
  // só para leitura.
  const archived = c.archivedAt !== null;
  const manageEntries = can.manageCompetitionEntries(role) && !archived;
  const [settings, entries, candidates, linked] = await Promise.all([
    getAcademySettings(academy.id),
    loadSection(listCompetitionEntries(academy.id, c.id)),
    manageEntries && c.status !== "cancelled"
      ? loadSection(listCompetitionCandidates(academy.id, c.id))
      : emptySection([]),
    // O professor sem ficha ligada ao acesso não tem turma nenhuma para o banco: a tela diz isso.
    role === "instructor" ? hasInstructorProfile(academy.id, membership.id) : true,
  ]);
  const timeZone = settings.timezone;
  const today = todayIn(timeZone);
  const phase = championshipPhase(c.startsOn, c.endsOn, today);
  const resultsOpen = canRecordResult(c.startsOn, today);
  const editEvent = c.isAcademyEvent && can.manageAcademyChampionships(role) && !archived;
  const place = placeText(c.city, c.state);
  const list = entries.ok ? entries.value : [];
  const base = championshipsPath(academy.slug);
  const studentHref = (id: string) => `/app/${academy.slug}/students/${id}`;
  const enrolledIds = new Set(list.map((e) => e.studentId));
  // A mesma pessoa pode ter mais de uma inscrição (peso e absoluto): o seletor não esconde ninguém,
  // só põe quem ainda não está no evento primeiro.
  const options = candidates.ok
    ? [...candidates.value].sort(
        (a, b) => Number(enrolledIds.has(a.id)) - Number(enrolledIds.has(b.id)),
      )
    : [];
  const canEnroll = manageEntries && c.status !== "cancelled" && candidates.ok;

  const enrollHint =
    role === "instructor" && linked
      ? "Os alunos das suas turmas. A inscrição no evento é feita no site oficial; aqui fica o registro da academia."
      : "A inscrição no evento é feita no site oficial; aqui fica o registro da academia.";
  const enrollBody =
    options.length === 0 ? (
      <p className="text-muted-foreground text-sm">
        {!linked
          ? "Seu cadastro de professor ainda não está ligado ao seu acesso, então nenhum aluno aparece para inscrever. Peça ao dono ou a um administrador para ligar em Professores."
          : role === "instructor"
            ? "Nenhum aluno ativo nas suas turmas."
            : "Nenhum aluno ativo para inscrever."}
      </p>
    ) : (
      <EntryForm
        action={saveCompetitionEntryAction.bind(null, academy.slug, c.id, null)}
        students={options}
        primary={!resultsOpen}
        idPrefix="new-entry"
      />
    );
  const enrollSection = !canEnroll ? null : resultsOpen ? (
    <Card className="min-w-0 gap-0 px-5 sm:px-6">
      <details id="inscrever" className="group/enroll min-w-0">
        <summary className="bg-card ring-border hover:bg-muted focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 outline-none focus-visible:ring-3 [&_svg]:size-4 [&::-webkit-details-marker]:hidden">
          <UserPlus aria-hidden />
          Inscrever aluno
          <ChevronDown
            className="transition-transform duration-150 group-open/enroll:rotate-180 motion-reduce:transition-none"
            aria-hidden
          />
        </summary>
        <div className="grid gap-4 pt-4">
          <p className="text-muted-foreground text-sm">{enrollHint}</p>
          {enrollBody}
        </div>
      </details>
    </Card>
  ) : (
    <SectionCard
      id="inscrever"
      title="Inscrever aluno"
      icon={<UserPlus />}
      tone="orange"
      description={enrollHint}
    >
      {enrollBody}
    </SectionCard>
  );

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={base}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Campeonatos
      </Link>

      <PageHeader title={c.name} description={eventSubtitle(c, phase)} />

      {archived ? (
        <div
          role="status"
          className="bg-muted flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
        >
          <Archive className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <strong className="font-bold">Evento arquivado.</strong> Ele saiu da lista de
            campeonatos; os resultados continuam no quadro de medalhas e nas fichas dos alunos.
          </p>
        </div>
      ) : (
        <ChampionshipsDisclaimer />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8">
        <Card className="min-w-0 gap-5 px-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="sobre-o-evento"
              className="text-xl leading-tight font-extrabold tracking-[-0.02em]"
            >
              Sobre o evento
            </h2>
            <ChampionshipStatusPill status={c.status} />
          </div>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <DataItem label="Datas">
              <span className="inline-flex items-center gap-2 tabular-nums">
                <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden />
                {formatChampionshipDates(c.startsOn, c.endsOn)}
              </span>
            </DataItem>
            {place ? (
              <DataItem label="Local">
                <span className="inline-flex items-center gap-2">
                  <MapPin className="text-muted-foreground size-4 shrink-0" aria-hidden />
                  {place}
                </span>
              </DataItem>
            ) : null}
            {c.registrationDeadline ? (
              <DataItem label="Inscrições até">
                <span className="tabular-nums">
                  {formatChampionshipDates(c.registrationDeadline, null)}
                </span>
              </DataItem>
            ) : null}
            <DataItem label="Atletas da academia">{countAthletes(list.length)}</DataItem>
          </dl>
          {c.notes ? (
            <p className="text-muted-foreground flex items-start gap-2 text-sm break-words">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{c.notes}</span>
            </p>
          ) : null}
          <div className="grid gap-3">
            {c.checkedAt ? (
              <CheckedOn text={checkedAtLabel(c.checkedAt, timeZone)} stale={c.stale} />
            ) : (
              <CheckedOn text="Sem data de conferência" stale />
            )}
            {/* Arquivado: sem o link oficial (o banco já devolve nulo; a tela confere também). */}
            {archived ? null : c.officialUrl ? (
              <OfficialLink url={c.officialUrl} eventName={c.name} variant="button" />
            ) : (
              <p className="text-muted-foreground text-sm">Sem link oficial cadastrado.</p>
            )}
          </div>
          {editEvent ? (
            <div className="border-border/70 grid gap-3 border-t pt-4">
              <Button asChild variant="outline" className="bg-card h-11 w-fit rounded-full px-4">
                <Link href={`${base}/${c.id}/edit`}>
                  <Pencil aria-hidden />
                  Editar evento
                </Link>
              </Button>
              <ArchiveChampionshipControl
                action={archiveAcademyChampionshipAction.bind(null, academy.slug, c.id)}
                doneHref={base}
                eventName={c.name}
              />
            </div>
          ) : null}
        </Card>

        <div className="grid min-w-0 gap-6 lg:gap-8">
          {/* Antes do evento, a inscrição vem primeiro (é o que se faz). Depois do início, os
              atletas e os resultados primeiro, e a inscrição fica recolhida e sem laranja (UX-M2). */}
          {resultsOpen ? null : enrollSection}
          <section aria-labelledby="atletas" className="grid gap-3">
            <h2
              id="atletas"
              className="flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]"
            >
              <Users className="text-muted-foreground size-5 self-center" aria-hidden />
              Atletas da academia
              <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                {list.length}
              </span>
            </h2>
            {manageEntries && !resultsOpen && list.length > 0 ? (
              <p className="text-muted-foreground -mt-1 text-sm">
                Os resultados entram a partir do primeiro dia do evento.
              </p>
            ) : null}
            {!entries.ok ? (
              <p className="text-muted-foreground text-sm">
                Não foi possível carregar os atletas agora. Recarregue a página para tentar de novo.
              </p>
            ) : list.length === 0 ? (
              <ChampionshipsEmptyState
                title="Nenhum atleta da academia neste evento."
                description={
                  canEnroll
                    ? "Marque quem vai em “Inscrever aluno”: interessado, inscrito ou confirmado."
                    : "Quando a equipe marcar quem vai, os atletas aparecem aqui."
                }
              />
            ) : (
              <ul className="grid gap-3">
                {list.map((entry) => (
                  <AthleteRow
                    key={entry.id}
                    entry={entry}
                    studentHref={studentHref(entry.studentId)}
                    resultsOpen={resultsOpen}
                    linked={linked}
                    manage={
                      manageEntries
                        ? {
                            save: saveCompetitionEntryAction.bind(
                              null,
                              academy.slug,
                              c.id,
                              entry.id,
                            ),
                            remove: deleteCompetitionEntryAction.bind(
                              null,
                              academy.slug,
                              c.id,
                              entry.id,
                            ),
                            record: recordCompetitionResultAction.bind(
                              null,
                              academy.slug,
                              c.id,
                              entry.id,
                            ),
                            clear: clearCompetitionResultAction.bind(
                              null,
                              academy.slug,
                              c.id,
                              entry.id,
                            ),
                          }
                        : null
                    }
                  />
                ))}
              </ul>
            )}
          </section>
          {resultsOpen ? enrollSection : null}
        </div>
      </div>
    </div>
  );
}
