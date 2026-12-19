import {
  Archive,
  CalendarPlus,
  ClipboardList,
  ClipboardPen,
  Clock,
  Eye,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";

import { DaySlotOpenForm } from "@/components/classes/day-slot-open-form";
import { SessionStatusBadge } from "@/components/classes/session-status-badge";
import { Button } from "@/components/ui/button";
import { formatRollCount, formatTimeRange, slotStatusDetail } from "@/lib/classes/format";
import { rollPath } from "@/lib/classes/paths";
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
 * corrigir) ou "Ver chamada" (só leitura), "Prazo do professor encerrado" (só o texto) ou nada
 * (financeiro, data futura).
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
          classId={slot.classId}
          scheduleId={slot.scheduleId}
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
            {label}
            <span className="sr-only">: {context}</span>
          </Link>
        </Button>
      );
    }
    case "expired":
      return (
        <p
          className={cn(
            "text-muted-foreground inline-flex items-center gap-1.5 text-sm font-semibold",
            className,
          )}
        >
          <Clock className="size-4 shrink-0" aria-hidden />
          Prazo do professor encerrado
        </p>
      );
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

/** Aula do dia na tela "Chamada": horário, turma, estado, professor, alunos e a ação. */
export function DaySlotCard({ slug, slot }: { slug: string; slot: DaySlot }) {
  const instructor = slot.instructor
    ? `Professor: ${slot.instructor.fullName}${slot.instructor.active ? "" : " (inativo)"}`
    : "Sem professor";
  return (
    <li className="bg-card grid min-w-0 content-start gap-3 rounded-xl border p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-44">
          <p className="text-muted-foreground text-sm font-semibold tabular-nums">
            {formatTimeRange(slot.startTime, slot.endTime)}
          </p>
          <h3 className="text-lg wrap-anywhere">{slot.className}</h3>
        </div>
        <SlotState slot={slot} />
      </div>
      <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <li className="inline-flex min-w-0 items-center gap-1.5">
          <UserRound className="size-4 shrink-0" aria-hidden />
          <span className="wrap-anywhere">{instructor}</span>
        </li>
        <li className="inline-flex items-center gap-1.5">
          <Users className="size-4 shrink-0" aria-hidden />
          {formatRollCount(slot.enrolledCount)}
        </li>
        {slot.isExtra ? (
          <li className="inline-flex items-center gap-1.5">
            <CalendarPlus className="size-4 shrink-0" aria-hidden />
            Aula extra
          </li>
        ) : null}
        {slot.classArchived ? (
          <li className="inline-flex items-center gap-1.5">
            <Archive className="size-4 shrink-0" aria-hidden />
            Turma arquivada
          </li>
        ) : null}
      </ul>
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
        <SlotState slot={slot} />
      </div>
      <DaySlotAction slug={slug} slot={slot} className="col-start-2 sm:w-fit" />
    </li>
  );
}
