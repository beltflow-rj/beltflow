import type { BeltinhoPose } from "@/components/app/beltinho";
import type { DaySlot } from "@/lib/data/attendance";

// Cartão de destaque da tela Frequência (design v2): o resumo do dia mostrado, só com o que o DAL
// já trouxe para a tela (as aulas do dia, as chamadas em aberto e as aulas sem chamada). Sem
// dependência de servidor; testado em tests/unit/attendance-day-highlight.test.ts. A ação só leva a
// algo que já está na tela ou a uma chamada; quem decide de verdade são as páginas e as RPCs.

export type DayHighlightSlot = Pick<
  DaySlot,
  "className" | "startTime" | "startsAt" | "durationMinutes" | "session" | "action"
>;

export type DayHighlightAction =
  /** Âncora da seção "Chamadas em aberto", na mesma página. */
  | { kind: "openSessions" }
  /** Âncora da seção "Aulas sem chamada", na mesma página, e quantas são. */
  | { kind: "missedRolls"; count: number }
  /** "Continuar chamada" da aula aberta (a sessão e o contexto para leitor de tela). */
  | { kind: "continue"; sessionId: string; context: string };

export type DayHighlight = {
  title: string;
  description: string;
  pose: BeltinhoPose;
  action: DayHighlightAction | null;
};

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const endOf = (slot: Pick<DaySlot, "startsAt" | "durationMinutes">) =>
  new Date(slot.startsAt).getTime() + slot.durationMinutes * 60_000;

/**
 * Mensagem do destaque. Primeiro as chamadas de dias anteriores ainda abertas (só hoje, para quem
 * faz a chamada); depois o dia: chamada aberta, tudo fechado ("Chamada em dia", só quando nenhuma
 * aula de outro dia ficou sem chamada), aulas sem chamada ou a próxima aula. Dia sem aula não tem
 * destaque: o estado vazio da lista já fala por ele.
 */
export function dayHighlight({
  slots,
  openSessions,
  missedRolls,
  isToday,
  takesAttendance,
  now,
}: {
  slots: readonly DayHighlightSlot[];
  /** Quantas chamadas de dias anteriores seguem abertas (a tela só as busca hoje). */
  openSessions: number;
  /** Quantas aulas de dias anteriores ficaram sem chamada (idem); null quando não deu para conferir. */
  missedRolls: number | null;
  isToday: boolean;
  takesAttendance: boolean;
  now: Date;
}): DayHighlight | null {
  if (takesAttendance && openSessions > 0) {
    return {
      title: `${openSessions} ${plural(openSessions, "chamada em aberto", "chamadas em aberto")}`,
      description: `${plural(openSessions, "Aula de um dia anterior que ainda não foi fechada", "Aulas de dias anteriores que ainda não foram fechadas")}. Ao fechar, quem ficou sem marcação leva falta.`,
      pose: "guarda",
      action: { kind: "openSessions" },
    };
  }

  if (slots.length === 0) return null;
  const held = slots.filter((slot) => slot.session?.status !== "cancelled");
  const day = isToday ? "de hoje" : "do dia";

  if (held.length === 0) {
    return {
      title: plural(slots.length, "Aula cancelada", "Aulas canceladas"),
      description: `Nenhuma aula ${day} aconteceu. Aula cancelada não conta na frequência.`,
      pose: "duvida",
      action: null,
    };
  }

  const open = held.filter((slot) => slot.session?.status === "open");
  const closed = held.filter((slot) => slot.session?.status === "closed").length;
  const notOpen = held.filter((slot) => slot.session === null);

  if (open.length > 0) {
    const [first] = open;
    const canContinue = first?.action === "continue" && first.session;
    return {
      title: open.length === 1 ? "Chamada aberta" : `${open.length} chamadas abertas`,
      description: takesAttendance
        ? `${first?.className} das ${first?.startTime}: marque quem treinou e feche a chamada no fim da aula.`
        : `${first?.className} das ${first?.startTime}: a equipe do tatame está registrando a presença.`,
      pose: "guarda",
      action:
        canContinue && first.session
          ? {
              kind: "continue",
              sessionId: first.session.id,
              context: `${first.className}, ${first.startTime}`,
            }
          : null,
    };
  }

  if (closed === held.length) {
    const dayTitle = plural(held.length, `Chamada ${day} fechada`, `Chamadas ${day} fechadas`);
    if (missedRolls) {
      return {
        title: dayTitle,
        description: `${missedRolls} ${plural(missedRolls, "aula de outro dia ficou", "aulas de outros dias ficaram")} sem chamada.`,
        pose: "guarda",
        action: { kind: "missedRolls", count: missedRolls },
      };
    }
    return {
      title: missedRolls === null ? dayTitle : "Chamada em dia",
      description:
        held.length === 1
          ? `A chamada da aula ${day} está fechada.`
          : `As ${held.length} chamadas ${day} estão fechadas.`,
      pose: "oss",
      action: null,
    };
  }

  // Sobram aulas sem chamada: a próxima (hoje, ainda por terminar) ou as que passaram sem chamada.
  const nowMs = now.getTime();
  const next = isToday ? notOpen.find((slot) => endOf(slot) > nowMs) : undefined;
  const count = `${held.length} ${plural(held.length, "aula", "aulas")}`;
  if (next) {
    const started = new Date(next.startsAt).getTime() <= nowMs;
    return {
      title: `${count} hoje`,
      description: started
        ? `${next.className} está acontecendo agora.${takesAttendance ? " Abra a chamada para marcar quem treinou." : ""}`
        : `Próxima: ${next.className} às ${next.startTime}.`,
      pose: "guarda",
      action: null,
    };
  }
  const closedText =
    closed === 0
      ? ""
      : `${closed} de ${held.length} ${plural(held.length, "chamada fechada", "chamadas fechadas")}. `;
  return {
    title: `${notOpen.length} ${plural(notOpen.length, "aula sem chamada", "aulas sem chamada")}`,
    description: takesAttendance
      ? `${closedText}Abra a chamada para registrar quem treinou.`
      : closedText.trim() || "Nenhuma chamada foi aberta.",
    pose: "guarda",
    action: null,
  };
}
