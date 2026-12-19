import { CircleDashed, type LucideIcon, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Selo neutro de informação (ícone + texto), no mesmo formato dos selos de status: "Menor",
 * "Aula extra", "Turma arquivada". Sem cor de estado: é informação, não situação.
 */
export function RollPill({
  icon: Icon,
  children,
  className,
}: {
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "border-border text-foreground inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        className,
      )}
    >
      <Icon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

/** Menor de 18 anos na data da aula (a chamada mostra; nenhuma mensagem sai do app). */
export function MinorBadge({ className }: { className?: string }) {
  return (
    <RollPill icon={UserRound} className={className}>
      Menor
    </RollPill>
  );
}

/** Aluno ainda sem marcação na aula (só leitura). */
export function NoMarkBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        className,
      )}
    >
      <CircleDashed className="size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground">Sem marcação</span>
    </span>
  );
}
