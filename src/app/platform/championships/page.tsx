import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { StatusPill } from "@/components/app/status-pill";
import {
  ChampionshipsDisclaimer,
  ChampionshipsEmptyState,
} from "@/components/championships/notice";
import { ChampionshipStatusPill, CheckedOn } from "@/components/championships/pills";
import { countEvents, placeText } from "@/components/championships/view";
import {
  checkedAtLabel,
  formatChampionshipDates,
  organizerLabel,
  PLATFORM_CHAMPIONSHIPS_PATH,
  platformChampionshipPath,
} from "@/lib/championships/domain";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { listPlatformChampionships, type PlatformChampionship } from "@/lib/data/championships";

export const metadata: Metadata = { title: "Catálogo de campeonatos" };

/** A plataforma não tem fuso de academia: as datas de conferência saem no fuso padrão do app. */
const PLATFORM_TIMEZONE = "America/Sao_Paulo";

function EventItem({ c }: { c: PlatformChampionship }) {
  const place = placeText(c.city, c.state);
  return (
    <li
      data-championship-id={c.id}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-2 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <Link
        href={platformChampionshipPath(c.id)}
        className="group/event focus-visible:ring-ring/50 -m-2 grid grid-cols-[minmax(0,1fr)_1.25rem] items-start gap-x-3 rounded-xl p-2 outline-none focus-visible:ring-3"
      >
        <span className="grid min-w-0 gap-1.5">
          <span className="font-extrabold break-words group-hover/event:underline">
            {c.name}
            <span className="sr-only">: editar</span>
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-sm font-semibold">
              {organizerLabel(c.organizer, c.organizerState)}
            </span>
            {c.archivedAt ? (
              <StatusPill tone="inactive">Arquivado</StatusPill>
            ) : (
              <ChampionshipStatusPill status={c.status} />
            )}
          </span>
        </span>
        <ChevronRight className="text-muted-foreground mt-1 size-5" aria-hidden />
      </Link>
      <p className="text-muted-foreground text-sm tabular-nums">
        {formatChampionshipDates(c.startsOn, c.endsOn)}
        {place ? `, ${place}` : ""}
      </p>
      {c.archivedAt ? null : c.checkedAt ? (
        <CheckedOn text={checkedAtLabel(c.checkedAt, PLATFORM_TIMEZONE)} stale={c.stale} />
      ) : (
        <CheckedOn text="Sem data de conferência" stale />
      )}
    </li>
  );
}

/**
 * Catálogo BeltFlow de campeonatos (Sprint 08b, D-S8-9): só `platform_admins`. A equipe cadastra
 * os eventos à mão, com o link oficial e a data da conferência; todas as academias veem. A escrita
 * é só pelas RPCs platform_* (que conferem platform_admins de novo e auditam com o ator).
 */
export default async function PlatformChampionshipsPage() {
  await requireUser(PLATFORM_CHAMPIONSHIPS_PATH);
  if (!(await checkPlatformAdmin())) notFound();

  const all = await listPlatformChampionships();
  const active = all.filter((c) => !c.archivedAt);
  const archived = all.filter((c) => c.archivedAt);
  const stale = active.filter(
    (c) => c.stale && c.status !== "finished" && c.status !== "cancelled",
  );
  const h2 = "flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]";

  return (
    <AuthedShell nextPath={PLATFORM_CHAMPIONSHIPS_PATH}>
      <div className="grid gap-6 lg:gap-8">
        <Link
          href="/platform"
          className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Plataforma
        </Link>

        <PageHeader
          title="Catálogo de campeonatos"
          description={`${countEvents(active.length)} no catálogo, vistos por todas as academias. Do mais novo ao mais antigo.`}
          action={<ActionLink href={`${PLATFORM_CHAMPIONSHIPS_PATH}/new`}>Novo evento</ActionLink>}
        />

        <ChampionshipsDisclaimer>
          Confira as datas no site do organizador e salve o evento: a data de hoje vira a data da
          conferência.
          {stale.length > 0
            ? ` ${countEvents(stale.length)} com conferência de mais de 30 dias.`
            : null}
        </ChampionshipsDisclaimer>

        <section aria-labelledby="no-catalogo" className="grid gap-3">
          <h2 id="no-catalogo" className={h2}>
            No catálogo
            <span className="text-muted-foreground text-sm font-semibold tabular-nums">
              {active.length}
            </span>
          </h2>
          {active.length === 0 ? (
            <ChampionshipsEmptyState
              title="Nenhum evento no catálogo."
              description="Cadastre o primeiro em “Novo evento”, com o link oficial do organizador."
            />
          ) : (
            <ul className="grid items-start gap-3 lg:grid-cols-2">
              {active.map((c) => (
                <EventItem key={c.id} c={c} />
              ))}
            </ul>
          )}
        </section>

        {archived.length > 0 ? (
          <section aria-labelledby="arquivados" className="grid gap-3">
            <h2 id="arquivados" className={h2}>
              Arquivados
              <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                {archived.length}
              </span>
            </h2>
            <ul className="grid items-start gap-3 lg:grid-cols-2">
              {archived.map((c) => (
                <EventItem key={c.id} c={c} />
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </AuthedShell>
  );
}
