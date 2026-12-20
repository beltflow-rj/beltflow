import { CircleCheck, CircleMinus, CirclePause, Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type StatusTone = "active" | "inactive" | "paused" | "danger" | "info";

/** Ícone padrão de cada situação (quem chama pode trocar: "Vencida", "Experimental"…). */
const ICONS: Record<StatusTone, LucideIcon> = {
  active: CircleCheck,
  inactive: CircleMinus,
  paused: CirclePause,
  danger: CircleMinus,
  info: Info,
};

/** Fundo suave e cor do ícone de cada situação. O texto fica na cor do texto (contraste AA). */
const TONES: Record<StatusTone, string> = {
  active: "bg-success-soft text-success",
  inactive: "bg-muted text-muted-foreground",
  paused: "bg-warning-soft text-warning",
  danger: "bg-destructive/10 text-destructive",
  info: "bg-info-soft text-info",
};

/**
 * Situação em pílula (design v2): o ícone e o fundo no tom, o texto na cor do texto; nunca só cor.
 * É a mesma pílula do status do aluno, da mensalidade, do professor, do membro da equipe e da
 * academia na plataforma.
 */
export function StatusPill({
  tone,
  icon,
  children,
  className,
}: {
  tone: StatusTone;
  /** Ícone Lucide no lugar do padrão do tom. */
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  const Icon = icon ?? ICONS[tone];
  return (
    <span
      data-slot="status-pill"
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground">{children}</span>
    </span>
  );
}
