import { CalendarClock, CircleX, Medal, ShieldAlert, Trophy, UserX } from "lucide-react";

import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import {
  CHAMPIONSHIP_STATUS_LABELS,
  type ChampionshipStatus,
  ENTRY_STATUS_LABELS,
  type EntryStatus,
  PLACEMENT_LABELS,
  type Placement,
} from "@/lib/championships/domain";
import { cn } from "@/lib/utils";

const STATUS_TONES: Record<ChampionshipStatus, StatusTone> = {
  announced: "info",
  registration_open: "active",
  registration_closed: "paused",
  finished: "inactive",
  cancelled: "danger",
};

/** Situação do evento (anunciado, inscrições abertas…). */
export function ChampionshipStatusPill({ status }: { status: ChampionshipStatus }) {
  return (
    <StatusPill tone={STATUS_TONES[status]} icon={status === "cancelled" ? CircleX : undefined}>
      {CHAMPIONSHIP_STATUS_LABELS[status]}
    </StatusPill>
  );
}

const ENTRY_TONES: Record<EntryStatus, StatusTone> = {
  interested: "info",
  registered: "paused",
  confirmed: "active",
  withdrew: "inactive",
};

/** Situação do atleta no evento (interessado, inscrito, confirmado, desistiu). */
export function EntryStatusPill({ status }: { status: EntryStatus }) {
  return <StatusPill tone={ENTRY_TONES[status]}>{ENTRY_STATUS_LABELS[status]}</StatusPill>;
}

/** Cor da medalha (o texto diz qual é; a cor só acompanha). */
const MEDAL_CLASSES: Record<"gold" | "silver" | "bronze", string> = {
  gold: "bg-[#FBF1D3] text-[#8A6500] dark:bg-[#3A2F0C] dark:text-[#F0CF6B]",
  silver: "bg-[#EEF0F3] text-[#55606E] dark:bg-[#26303F] dark:text-[#C3CCD9]",
  bronze: "bg-[#F6E4D8] text-[#8C4A1F] dark:bg-[#3B2417] dark:text-[#E9B48C]",
};

/** O resultado: ouro, prata e bronze com a medalha; o resto em pílula neutra. */
export function PlacementPill({ placement }: { placement: Placement }) {
  if (placement === "gold" || placement === "silver" || placement === "bronze") {
    return (
      <span
        data-slot="placement-pill"
        className={cn(
          "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap",
          MEDAL_CLASSES[placement],
        )}
      >
        <Medal className="size-3.5 shrink-0" aria-hidden />
        <span className="text-foreground">{PLACEMENT_LABELS[placement]}</span>
      </span>
    );
  }
  const icon =
    placement === "participated" ? Trophy : placement === "no_show" ? UserX : ShieldAlert;
  return (
    <StatusPill tone={placement === "participated" ? "info" : "inactive"} icon={icon}>
      {PLACEMENT_LABELS[placement]}
    </StatusPill>
  );
}

/** "Conferido em <data>": em destaque (âmbar, com ícone) quando a conferência é antiga. */
export function CheckedOn({ text, stale }: { text: string; stale: boolean }) {
  if (!stale) return <span className="text-muted-foreground text-xs">{text}</span>;
  return (
    <span
      data-stale="true"
      className="bg-warning-soft inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold"
    >
      <CalendarClock className="text-warning size-3.5 shrink-0" aria-hidden />
      <span>
        {text}
        <span className="sr-only">. Faz mais de 30 dias: confira no site oficial.</span>
      </span>
    </span>
  );
}
