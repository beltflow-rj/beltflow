import { CalendarDays, ChevronRight, MapPin, Users } from "lucide-react";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import {
  checkedAtLabel,
  formatChampionshipDates,
  organizerLabel,
} from "@/lib/championships/domain";

import { OfficialLink } from "./official-link";
import { ChampionshipStatusPill, CheckedOn } from "./pills";
import type { ChampionshipCardData } from "./types";
import { countAthletes, placeText } from "./view";

/**
 * Cartão do evento na lista (celular primeiro): nome (leva à ficha), organizador e situação,
 * datas, cidade/UF, prazo de inscrição, quantos atletas da academia, a data da conferência (em
 * destaque quando passa de 30 dias) e o link oficial numa aba nova. "Evento da academia" marca os
 * eventos locais, que só esta academia vê.
 */
export function ChampionshipCard({
  championship: c,
  href,
  timeZone,
}: {
  championship: ChampionshipCardData;
  href: string;
  timeZone: string;
}) {
  const place = placeText(c.city, c.state);
  return (
    <li
      data-championship-id={c.id}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <Link
        href={href}
        className="group/event focus-visible:ring-ring/50 -m-2 grid grid-cols-[minmax(0,1fr)_1.25rem] items-start gap-x-3 rounded-xl p-2 outline-none focus-visible:ring-3"
      >
        <span className="grid min-w-0 gap-1.5">
          <span className="text-[1.0625rem] leading-snug font-extrabold tracking-[-0.01em] break-words group-hover/event:underline">
            {c.name}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
            <span className="text-muted-foreground text-sm font-semibold">
              {c.isAcademyEvent
                ? "Evento da academia"
                : organizerLabel(c.organizer, c.organizerState)}
            </span>
            <ChampionshipStatusPill status={c.status} />
          </span>
        </span>
        <ChevronRight
          className="text-muted-foreground mt-1 size-5 justify-self-end transition-transform duration-150 group-hover/event:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
        <LinkPending />
      </Link>

      <ul className="text-muted-foreground grid gap-1.5 text-sm">
        <li className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="text-foreground font-semibold tabular-nums">
            <span className="sr-only">Datas: </span>
            {formatChampionshipDates(c.startsOn, c.endsOn)}
          </span>
        </li>
        {place ? (
          <li className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="break-words">
              <span className="sr-only">Local: </span>
              {place}
            </span>
          </li>
        ) : null}
        {c.athletesCount > 0 ? (
          <li className="flex items-start gap-2">
            <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{countAthletes(c.athletesCount)} da academia</span>
          </li>
        ) : null}
      </ul>

      {c.registrationDeadline && c.status !== "finished" && c.status !== "cancelled" ? (
        <p className="text-sm tabular-nums">
          Inscrições até{" "}
          <strong className="font-bold">
            {formatChampionshipDates(c.registrationDeadline, null)}
          </strong>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {c.checkedAt ? (
          <CheckedOn text={checkedAtLabel(c.checkedAt, timeZone)} stale={c.stale} />
        ) : (
          <CheckedOn text="Sem data de conferência" stale />
        )}
        {c.officialUrl && !c.archivedAt ? (
          <OfficialLink url={c.officialUrl} eventName={c.name} />
        ) : null}
      </div>
    </li>
  );
}
