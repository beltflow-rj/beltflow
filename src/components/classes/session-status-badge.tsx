import { Ban, CircleCheck, CircleDashed, CircleDot, type LucideIcon } from "lucide-react";

import { SESSION_STATUS_LABELS, type SessionStatus } from "@/lib/classes/domain";
import { cn } from "@/lib/utils";

/** Estado de uma aula do dia: os status de class_sessions, mais "not_open" (só prevista na grade). */
export type SlotState = SessionStatus | "not_open";

export const SLOT_STATE_LABELS: Record<SlotState, string> = {
  not_open: "Não aberta",
  ...SESSION_STATUS_LABELS,
};

/** Ícone e cor de cada estado (cor é informação: sempre junto com o texto). */
export const SLOT_STATE_STYLE: Record<SlotState, { icon: LucideIcon; tone: string }> = {
  not_open: { icon: CircleDashed, tone: "text-muted-foreground" },
  open: { icon: CircleDot, tone: "text-info" },
  closed: { icon: CircleCheck, tone: "text-success" },
  cancelled: { icon: Ban, tone: "text-warning" },
};

/** Fundo suave do selo (design v2): a cor reforça o estado, que o ícone e o texto já dizem. */
const SLOT_STATE_SURFACE: Record<SlotState, string> = {
  not_open: "bg-muted",
  open: "bg-info-soft",
  closed: "bg-success-soft",
  cancelled: "bg-warning-soft",
};

/**
 * Estado da aula: ícone + texto ("Não aberta", "Aberta", "Fechada", "Cancelada"), com um
 * complemento opcional depois de dois-pontos ("Aberta: 8 de 12 marcados", "Cancelada: chuva
 * forte"; veja slotStatusDetail em src/lib/classes/format.ts). O complemento quebra linha quando
 * não cabe: no celular não existe dica ao passar o mouse, e o motivo do cancelamento precisa ser
 * lido inteiro (inclusive pelo financeiro, que não abre a chamada).
 */
export function SessionStatusBadge({
  status,
  detail,
  className,
}: {
  status: SlotState;
  detail?: string | null;
  className?: string;
}) {
  const { icon: Icon, tone } = SLOT_STATE_STYLE[status];
  const label = SLOT_STATE_LABELS[status];
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 rounded-2xl px-2.5 py-1 text-xs font-semibold",
        SLOT_STATE_SURFACE[status],
        tone,
        className,
      )}
    >
      <Icon className="mt-px size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground min-w-0 wrap-anywhere">
        {label}
        {detail ? <span className="font-normal">: {detail}</span> : null}
      </span>
    </span>
  );
}
