import type { BeltinhoPose } from "@/components/app/beltinho";
import {
  doubtAhead,
  missedDoubt,
  WINDOW_EXPIRED_ASK,
  WINDOW_EXPIRED_ASK_CLOSE,
  WINDOW_EXPIRED_TEXT,
} from "@/lib/classes/format";
import type { DaySlot, MissedRoll } from "@/lib/data/attendance";

// Cartão de destaque da tela Frequência (design v2): o resumo do dia mostrado, só com o que o DAL
// já trouxe para a tela (as aulas do dia, as chamadas em aberto e as aulas sem chamada). Sem
// dependência de servidor; testado em tests/unit/attendance-day-highlight.test.ts. A ação leva a uma
// lista da tela de hoje ou a uma chamada, ou abre a de uma aula do dia; quem decide de verdade são
// as páginas e as RPCs.

export type DayHighlightSlot = Pick<
  DaySlot,
  | "classId"
  | "className"
  | "scheduleId"
  | "date"
  | "startTime"
  | "endTime"
  | "startsAt"
  | "durationMinutes"
  | "session"
  | "action"
  | "maybeDoneAt"
  | "sameAs"
  | "offGrid"
>;

export type DayHighlightAction =
  /** Seção "Chamadas em aberto", que mora na tela de hoje. */
  | { kind: "openSessions" }
  /** Seção "Aulas sem chamada", também na tela de hoje, e quantas são. */
  | { kind: "missedRolls"; count: number }
  /** "Continuar chamada" da aula aberta (a sessão e o contexto para leitor de tela). */
  | { kind: "continue"; sessionId: string; context: string }
  /** "Abrir chamada" (formulário openSessionAction) desta aula, como na Visão geral. */
  | { kind: "open"; slot: DayHighlightSlot };

export type DayHighlight = {
  title: string;
  description: string;
  pose: BeltinhoPose;
  action: DayHighlightAction | null;
};

/** Quantas aulas da lista "Aulas sem chamada" são do dia mostrado, e quantas dos outros. */
export type MissedAround = { ofDay: number; otherDays: number };

export function missedAround(
  rolls: readonly Pick<MissedRoll, "sessionDate">[],
  date: string,
): MissedAround {
  const ofDay = rolls.filter((roll) => roll.sessionDate === date).length;
  return { ofDay, otherDays: rolls.length - ofDay };
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const endOf = (slot: Pick<DaySlot, "startsAt" | "durationMinutes">) =>
  new Date(slot.startsAt).getTime() + slot.durationMinutes * 60_000;

/**
 * Mensagem do destaque. Primeiro as chamadas de dias anteriores ainda abertas (só hoje, para quem
 * faz a chamada); depois o dia: chamada aberta, tudo fechado, aulas sem chamada ou a próxima aula.
 * "Chamada em dia" só quando a lista de aulas sem chamada foi lida e está vazia, e nenhuma chamada de
 * outro dia continua aberta. O que falta no dia são as aulas que os cartões dele pedem (dayScreenSlots).
 * A aula de agora e a única de hoje que passou sem chamada abrem aqui mesmo: no celular, o cartão delas
 * fica fora da primeira tela. A que pode ser a mesma de uma chamada já feita (maybeDoneAt) não: o destaque
 * manda conferir. Dia sem aula não tem destaque: o estado vazio da lista já fala por ele.
 */
export function dayHighlight({
  slots: shown,
  openSessions,
  missed,
  isToday,
  takesAttendance,
  readOnly,
  now,
}: {
  slots: readonly DayHighlightSlot[];
  /** Quantas chamadas de outros dias seguem abertas. */
  openSessions: number;
  /** null: quem vê não recebe a lista (financeiro), ou ela não carregou. */
  missed: MissedAround | null;
  isToday: boolean;
  takesAttendance: boolean;
  /** Academia somente leitura: ninguém abre chamada, e o texto não pede. */
  readOnly: boolean;
  now: Date;
}): DayHighlight | null {
  if (takesAttendance && isToday && openSessions > 0) {
    return {
      title: `${openSessions} ${plural(openSessions, "chamada em aberto", "chamadas em aberto")}`,
      description: `${plural(openSessions, "Aula de um dia anterior que ainda não foi fechada", "Aulas de dias anteriores que ainda não foram fechadas")}. Ao fechar, quem ficou sem marcação leva falta.`,
      pose: "guarda",
      action: { kind: "openSessions" },
    };
  }

  // A hora nova de uma aula já respondida não é outra aula.
  const slots = shown.filter((slot) => !slot.sameAs);
  const day = isToday ? "de hoje" : "do dia";
  const held = slots.filter((slot) => slot.session?.status !== "cancelled");
  const open = held.filter((slot) => slot.session?.status === "open");
  const notOpen = held.filter((slot) => slot.session === null);
  const asks = takesAttendance && !readOnly;

  if (open.length > 0) {
    // Com mais de uma, a que quem vê ainda pode continuar.
    const going = asks ? open.find((slot) => slot.action === "continue") : undefined;
    const slot = going ?? open[0]!;
    const which = `${slot.className} das ${slot.startTime}`;
    const text = () => {
      if (!takesAttendance) return `${which}: a equipe do tatame está registrando a presença.`;
      if (going) return `${which}: marque quem treinou e feche a chamada no fim da aula.`;
      if (asks) return `${WINDOW_EXPIRED_TEXT} ${WINDOW_EXPIRED_ASK_CLOSE}`;
      return plural(
        open.length,
        `A chamada de ${which} ainda não foi fechada.`,
        "Elas ainda não foram fechadas.",
      );
    };
    return {
      title: open.length === 1 ? "Chamada aberta" : `${open.length} chamadas abertas`,
      description: text(),
      pose: "guarda",
      action: going?.session
        ? {
            kind: "continue",
            sessionId: going.session.id,
            context: `${going.className}, ${going.startTime}`,
          }
        : null,
    };
  }

  if (slots.length === 0) return null;

  if (held.length === 0) {
    return {
      title: plural(slots.length, "Aula cancelada", "Aulas canceladas"),
      description: `Nenhuma aula ${day} aconteceu. Aula cancelada não conta na frequência.`,
      pose: "duvida",
      action: null,
    };
  }

  if (notOpen.length === 0) {
    const dayTitle = plural(held.length, `Chamada ${day} fechada`, `Chamadas ${day} fechadas`);
    const otherDays = missed?.otherDays ?? 0;
    if (otherDays > 0) {
      return {
        title: dayTitle,
        description: `${otherDays} ${plural(otherDays, "aula de outro dia ficou", "aulas de outros dias ficaram")} sem chamada.`,
        pose: "guarda",
        action: { kind: "missedRolls", count: otherDays },
      };
    }
    if (openSessions > 0) {
      return {
        title: dayTitle,
        description: `${openSessions} ${plural(openSessions, "chamada de outro dia continua aberta", "chamadas de outros dias continuam abertas")}.`,
        pose: "guarda",
        action: { kind: "openSessions" },
      };
    }
    if (!missed) {
      return {
        title: dayTitle,
        description: `A presença ${plural(held.length, "da aula", `das ${held.length} aulas`)} já está registrada.`,
        pose: "oss",
        action: null,
      };
    }
    return {
      title: "Chamada em dia",
      description:
        held.length === 1
          ? `A chamada da aula ${day} está fechada.`
          : `As ${held.length} chamadas ${day} estão fechadas.`,
      pose: "oss",
      action: null,
    };
  }

  // Sobram aulas sem chamada: as de hoje que ainda não terminaram ou as que passaram.
  const nowMs = now.getTime();
  const ahead = isToday ? notOpen.filter((slot) => endOf(slot) > nowMs) : [];
  const [next] = ahead;
  if (next) {
    const current = ahead.filter((slot) => new Date(slot.startsAt).getTime() <= nowMs);
    const several = current.length > 1;
    const [running] = current;
    const title = `${held.length} ${plural(held.length, "aula", "aulas")} hoje`;
    const what = several
      ? `${current.length} aulas estão acontecendo agora`
      : running
        ? `${running.className} está acontecendo agora, até as ${running.endTime}`
        : `Próxima: ${next.className} às ${next.startTime}`;
    const doubt = asks ? doubtAhead(what, running ? current : [next]) : null;
    if (doubt) {
      return {
        title,
        description: `${doubt.text} Confira${doubt.check} antes de abrir.`,
        pose: "guarda",
        action: null,
      };
    }
    return {
      title,
      description: `${what}.${asks && several ? " Abra as chamadas para marcar quem treinou." : ""}`,
      pose: "guarda",
      action:
        asks && running?.action === "open" && !several ? { kind: "open", slot: running } : null,
    };
  }

  const [first] = notOpen;
  const title = `${notOpen.length} ${plural(notOpen.length, "aula", "aulas")} ${day} sem chamada`;
  const doubt = missedDoubt(notOpen);
  if (doubt && missed && missed.ofDay > 0) {
    // Na lista está o "Não houve aula".
    return {
      title,
      description: `${doubt.text} Confira na lista${doubt.check}.`,
      pose: "guarda",
      action: { kind: "missedRolls", count: notOpen.length },
    };
  }
  if (doubt && asks && notOpen.some((slot) => slot.action === "open")) {
    return {
      title,
      description: `${doubt.text} Confira${doubt.check} antes de abrir.`,
      pose: "guarda",
      action: null,
    };
  }
  if (asks && isToday && first?.action === "open" && notOpen.length === 1) {
    return {
      title,
      description: `A aula de ${first.className} das ${first.startTime} ficou sem chamada. Abra a chamada para registrar quem treinou.`,
      pose: "guarda",
      action: { kind: "open", slot: first },
    };
  }
  const closed = held.length - notOpen.length;
  const closedText =
    closed === 0
      ? ""
      : `${closed} de ${held.length} ${plural(held.length, "chamada fechada", "chamadas fechadas")}.`;
  if (!asks) {
    return {
      title,
      description: closedText || "Nenhuma chamada foi aberta.",
      pose: "guarda",
      action: null,
    };
  }
  // Depois de 48 horas, o professor não abre mais: o texto diz a quem pedir, como a lista.
  const expired = notOpen.filter((slot) => slot.action === "expired").length;
  const openable = notOpen.length - expired;
  const parts = [
    closedText,
    openable > 0
      ? `${plural(openable, "Abra a chamada", "Abra as chamadas")} para registrar quem treinou.`
      : `${WINDOW_EXPIRED_TEXT} ${WINDOW_EXPIRED_ASK}`,
    openable > 0 && expired > 0
      ? `Em ${expired} delas, o prazo do professor acabou: peça ao dono ou a um administrador.`
      : "",
  ];
  return { title, description: parts.filter(Boolean).join(" "), pose: "guarda", action: null };
}
