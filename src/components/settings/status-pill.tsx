import { CircleCheck, CircleMinus, CirclePause } from "lucide-react";

import { cn } from "@/lib/utils";

export type StatusTone = "active" | "inactive" | "paused" | "danger";

const ICONS = {
  active: CircleCheck,
  inactive: CircleMinus,
  paused: CirclePause,
  danger: CircleMinus,
} as const;

/** Fundo e cor do ícone de cada situação. O texto fica na cor do texto (contraste AA). */
const TONES: Record<StatusTone, string> = {
  active: "bg-success-soft text-success",
  inactive: "bg-muted text-muted-foreground",
  paused: "bg-warning-soft text-warning",
  danger: "bg-destructive/10 text-destructive",
};

/**
 * Situação em pílula (professor ativo, membro suspenso, academia ativa): ícone e texto, nunca só
 * cor. Usada nas telas de Professores, Equipe e Plataforma.
 */
export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: StatusTone;
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = ICONS[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        TONES[tone],
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="text-foreground">{children}</span>
    </span>
  );
}
