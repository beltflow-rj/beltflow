import {
  Archive,
  CalendarPlus,
  ClipboardList,
  ClipboardPen,
  Eye,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";

import { WritableOnly } from "@/components/app/academy-read-only";
import { LinkPending } from "@/components/app/link-pending";
import { DaySlotOpenForm } from "@/components/classes/day-slot-open-form";
import { MaybeDone } from "@/components/classes/maybe-done";
import { RollPill } from "@/components/classes/roll-badges";
import { RollLinkLabel } from "@/components/classes/roll-link-label";
import { SessionStatusBadge, type SlotState } from "@/components/classes/session-status-badge";
import { WindowExpired } from "@/components/classes/window-expired";
import { Button } from "@/components/ui/button";
import { formatRollCount, formatTimeRange, slotStatusDetail } from "@/lib/classes/format";
import { EXTRA_SESSION_ANCHOR, extraSessionPath, rollPath } from "@/lib/classes/paths";
import type { DaySlot } from "@/lib/data/attendance";
import { cn } from "@/lib/utils";

/** Link de uma aula já aberta: o texto diz o que dá para fazer nela. */
const SESSION_LINKS = {
  continue: { label: "Continuar chamada", icon: ClipboardList, primary: true },
  review: { label: "Ver ou corrigir", icon: ClipboardPen, primary: false },
  view: { label: "Ver chamada", icon: Eye, primary: false },
} as const;

/**
 * Ação de uma aula do dia, conforme slot.action (o papel e o prazo já foram decididos no DAL):
 * "Abrir chamada" (formulário), "Continuar chamada", "Ver ou corrigir" (fechada, ainda dá para
 * corrigir) ou "Ver chamada" (só leitura), o prazo do professor encerrado (só o texto, com a quem
 * pedir) ou nada (financeiro, data futura, e a hora nova de uma aula já feita, que diz a saída no
 * SlotNote).
 */
export function DaySlotAction({
  slug,
  slot,
  className,
}: {
  slug: string;
  slot: DaySlot;
  className?: string;
}) {
  const context = `${slot.className}, ${formatTimeRange(slot.startTime, slot.endTime)}`;
  switch (slot.action) {
    case "open":
      return slot.scheduleId ? (
        <DaySlotOpenForm
          slug={slug}
          rowId={slot.key}
          classId={slot.classId}
          scheduleId={slot.scheduleId}
          extra={
            slot.offGrid
              ? { startTime: slot.startTime, durationMinutes: slot.durationMinutes }
              : undefined
          }
          sessionDate={slot.date}
          context={context}
          className={className}
        />
      ) : null;
    case "continue":
    case "review":
    case "view": {
      if (!slot.session) return null;
      const { label, icon: Icon, primary } = SESSION_LINKS[slot.action];
      return (
        <Button
          asChild
          variant={primary ? "default" : "outline"}
          className={cn("h-11 w-full px-4 sm:w-fit", className)}
        >
          <Link href={rollPath(slug, slot.session.id)}>
            <Icon aria-hidden />
            <RollLinkLabel>{label}</RollLinkLabel>
            <span className="sr-only">: {context}</span>
            <LinkPending />
          </Link>
        </Button>
      );
    }
    case "expired":
      return <WindowExpired className={className} />;
    case "extra":
    case "none":
      return null;
  }
}

function SlotState({ slot, className }: { slot: DaySlot; className?: string }) {
  return (
    <SessionStatusBadge
      status={slot.session?.status ?? "not_open"}
      detail={slotStatusDetail(slot)}
      className={className}
    />
  );
}

/**
 * O que a conta do dia diz de uma aula que ninguém abriu (dayScreenSlots), antes do botão: a mesma aula de outra hora, já
 * respondida, e a saída para quem treinou nas duas; a que pode ser a mesma de uma chamada já feita; a que mudou de hora; ou
 * a de um horário que saiu da grade.
 */
function SlotNote({ slot, extraHref }: { slot: DaySlot; extraHref: string }) {
  if (slot.sameAs) {
    // "#...": o <a> do navegador, que leva o teclado junto; o Link do Next só rola a tela.
    const Tag = extraHref.startsWith("#") ? "a" : Link;
    return (
      <p className="text-sm text-pretty">
        É a mesma aula das {slot.sameAs.startTime}, que{" "}
        {slot.sameAs.cancelled ? "foi cancelada" : "já tem chamada"}.
        {slot.action === "extra" ? (
          <WritableOnly>
            {" "}
            Se for outro treino,{" "}
            <Tag
              href={extraHref}
              className="text-action-ink focus-visible:ring-ring/50 -my-3 inline-flex min-h-11 items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
            >
              abra uma aula extra
            </Tag>
            .
          </WritableOnly>
        ) : null}
      </p>
    );
  }
  if (slot.maybeDoneAt) {
    return (
      <MaybeDone at={slot.maybeDoneAt}>
        {slot.action === "open" ? "Se for a mesma aula, não abra outra." : null}
      </MaybeDone>
    );
  }
  if (!slot.movedFrom && !slot.offGrid) return null;
  return (
    <p className="text-muted-foreground text-sm text-pretty">
      {slot.movedFrom
        ? `Mudou de hora: era às ${slot.movedFrom}.`
        : "Este horário já saiu da grade."}
      {slot.offGrid && slot.action === "open" ? (
        <WritableOnly> Só abra se houve aula.</WritableOnly>
      ) : null}
    </p>
  );
}

/** Cor da barrinha ao lado da turma, pelo estado da aula (o texto do estado vem no selo). */
const SLOT_ACCENT: Record<SlotState, string> = {
  not_open: "bg-border",
  open: "bg-brand",
  closed: "bg-success",
  cancelled: "bg-warning",
};

/**
 * Aula do dia na tela Frequência (design v2): o horário grande, uma barrinha na cor do estado, a
 * turma e o professor, o selo do estado, os alunos e a ação. O horário fica inteiro numa linha
 * ("07:00–08:00"), com o fim menor.
 */
export function DaySlotCard({ slug, slot }: { slug: string; slot: DaySlot }) {
  const instructor = slot.instructor
    ? `Professor: ${slot.instructor.fullName}${slot.instructor.active ? "" : " (inativo)"}`
    : "Sem professor";
  const state: SlotState = slot.session?.status ?? "not_open";
  return (
    <li className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 content-start gap-4 rounded-(--radius-card) p-5 ring-1 sm:p-6">
      <div className="flex min-w-0 items-stretch gap-3.5">
        <p className="shrink-0 pt-0.5 whitespace-nowrap tabular-nums">
          <span className="text-xl leading-7 font-extrabold tracking-[-0.02em]">
            {slot.startTime}
          </span>
          <span className="text-muted-foreground text-sm font-semibold">–{slot.endTime}</span>
        </p>
        <span aria-hidden className={cn("w-1 shrink-0 rounded-full", SLOT_ACCENT[state])} />
        <div className="grid min-w-0 flex-1 content-start gap-1">
          <h3 className="text-lg leading-7 font-bold tracking-[-0.01em] wrap-anywhere">
            {slot.className}
          </h3>
          <p className="text-muted-foreground flex min-w-0 items-start gap-1.5 text-sm">
            <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="wrap-anywhere">{instructor}</span>
          </p>
        </div>
      </div>
      {/* A hora nova de uma aula já respondida não está por abrir: sem o estado nem os alunos. */}
      {slot.sameAs ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <SlotState slot={slot} />
          <span className="bg-muted text-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums">
            <Users className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
            {formatRollCount(slot.enrolledCount)}
          </span>
          {slot.isExtra ? <RollPill icon={CalendarPlus}>Aula extra</RollPill> : null}
          {slot.classArchived ? <RollPill icon={Archive}>Turma arquivada</RollPill> : null}
        </div>
      )}
      <SlotNote slot={slot} extraHref={`#${EXTRA_SESSION_ANCHOR}`} />
      <DaySlotAction slug={slug} slot={slot} />
    </li>
  );
}

/**
 * Aula do dia em uma linha (card "Agenda de hoje" da Visão geral, design v2): horário, turma,
 * professor e estado; a ação embaixo, alinhada ao nome. O cartão é estreito no computador (fica ao
 * lado do destaque), por isso a linha se arranja pela largura do cartão (container query).
 */
export function DaySlotSummary({ slug, slot }: { slug: string; slot: DaySlot }) {
  return (
    <li className="grid min-w-0 grid-cols-[6.25rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 py-4 first:pt-0 last:pb-0">
      <p className="pt-0.5 text-[0.9375rem] leading-6 font-bold tabular-nums">
        {formatTimeRange(slot.startTime, slot.endTime)}
      </p>
      <div className="grid min-w-0 justify-items-start gap-1">
        <p className="leading-6 font-bold wrap-anywhere">{slot.className}</p>
        {slot.instructor ? (
          <p className="text-muted-foreground text-sm wrap-anywhere">{slot.instructor.fullName}</p>
        ) : null}
        {slot.sameAs ? null : <SlotState slot={slot} />}
        <SlotNote slot={slot} extraHref={extraSessionPath(slug)} />
      </div>
      <DaySlotAction slug={slug} slot={slot} className="col-start-2 sm:w-fit" />
    </li>
  );
}
