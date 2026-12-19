import {
  createRollSender,
  failedRows,
  type OutboxEntry,
  type RollEntry,
  type RollEvent,
  type RollGroupsInput,
  rollReducer,
  type RollSender,
  type RollState,
  rollSync,
} from "@/components/classes/roll-state";
import type { AttendanceStatus } from "@/lib/classes/domain";
import { formatTimeRange } from "@/lib/classes/format";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { formatRegistration } from "@/lib/students/domain";

// Chamadas desta aba do navegador, fora do React (sem React e sem servidor; testado em
// tests/unit/attendance-roll-store.test.ts). O estado de cada chamada (roll-state.ts) e a fila de
// envio dela moram aqui, por aula, e não no componente: sair da chamada (link, voltar do
// navegador, gesto de voltar do Android) desmonta a tela, mas as gravações a caminho continuam e
// as respostas continuam chegando. Assim nenhuma falha se perde em silêncio:
// - com a chamada na tela, ela mostra tudo, como sempre;
// - fora dela, uma falha (ou uma falha que já estava na tela) vira o aviso do layout da academia
//   (unsaved-rolls-notice.tsx), com o aluno, a matrícula e a marcação;
// - de volta à mesma chamada, o estado se reconstrói sobre o retrato novo do banco ("restore"): as
//   falhas voltam às linhas com "Tentar de novo", e uma gravação antiga que ainda estava a caminho
//   responde na linha certa (os números de requisição crescem na aba inteira);
// - a aba guarda o estado de uma chamada mesmo depois de tudo salvo: uma gravação confirmada
//   depois do retrato que a página trouxe (cache de voltar/avançar, ou a página feita enquanto a
//   gravação chegava ao banco) continua valendo quando a pessoa volta.
// Vale para a aba: recarregar ou fechar perde o estado, e por isso o navegador pergunta antes, em
// qualquer página (beforeunload: unsaved-rolls-guard.tsx, no layout raiz). Um link para fora da
// academia também pergunta (unsaved-rolls-notice.tsx): lá o aviso não aparece. "Sair" recarrega
// a página (POST /auth/sign-out), então a memória não passa para quem entra depois na mesma aba;
// e cada chamada guarda o usuário que a fez: o aviso só mostra as do usuário da página, abrir a
// chamada como outro usuário descarta o que estava guardado (inclusive a fila), e o servidor
// recusa a marcação enviada com a sessão de outro usuário (recordAttendanceAction). Só o
// navegador escreve aqui (efeitos e eventos); no servidor o módulo existe, mas nunca guarda nada
// (seria compartilhado entre requisições).

/** O que o aviso fora da chamada precisa saber dela. */
export type RollLabel = {
  /** Usuário que fez a chamada nesta aba: a memória dela nunca vale para outro usuário. */
  userId: string;
  /** Academia da chamada (slug canônico): o aviso só mostra as chamadas da academia da URL. */
  slug: string;
  /** Endereço da chamada ("Voltar para a chamada"). */
  href: string;
  /** Turma e dia da aula: "Treino livre, 18/12". */
  title: string;
  /** Início e fim da aula ("07:00" e "08:00"): no aviso, o horário nunca quebra no travessão. */
  startTime: string;
  endTime: string;
};

/** A chamada por extenso, para leitor de tela e textos corridos: "Treino livre, 18/12, 07:00–08:00". */
export function rollLabelText(label: RollLabel): string {
  return `${label.title}, ${formatTimeRange(label.startTime, label.endTime)}`;
}

/** Chamada com gravação a caminho ou falha, na tela ou fora dela (pergunta antes de um link). */
export type UnsavedRoll = {
  label: RollLabel;
  /** A chamada está na tela. */
  onScreen: boolean;
  pending: number;
  failed: number;
  /** Quantas das falhas estão sem confirmação (podem ter sido gravadas). */
  unsure: number;
};

/** Marcação que não foi salva (ou está sem confirmação), como o aviso a nomeia. */
export type UnsavedMark = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  /** A marcação que não foi salva; null é "Remover avulso". */
  status: AttendanceStatus | null;
  /** Sem resposta do banco: pode ter sido gravada ("sem confirmação", e não "não foi salva"). */
  unsure: boolean;
};

/** Chamada que saiu da tela com gravação a caminho ou que falhou. */
export type LeftRoll = {
  sessionId: string;
  label: RollLabel;
  /** Marcações ainda a caminho do banco. */
  saving: number;
  /** Marcações que não foram salvas, na ordem da chamada. */
  failed: UnsavedMark[];
};

/** Envio de uma parte da fila ao servidor (recordAttendanceAction da aula). */
export type RollSend = (entries: RollEntry[]) => Promise<RecordAttendanceResult>;

export type RollStore = {
  subscribe(listener: () => void): () => void;
  /**
   * Estado da chamada da aula enquanto ela está na tela ou tem gravação a caminho ou falha; senão
   * null (a página mostra o próprio retrato até a chamada abrir).
   */
  getState(sessionId: string): RollState | null;
  /** Chamadas fora da tela com gravação a caminho ou falha. Mesmo array enquanto nada muda. */
  getLeftRolls(): readonly LeftRoll[];
  /**
   * Alguma chamada da aba (na tela ou fora dela, de qualquer academia) tem gravação a caminho ou
   * falha: recarregar ou fechar a aba perderia isso.
   */
  hasUnsaved(): boolean;
  /** Chamadas da aba com gravação a caminho ou falha, na tela ou fora dela. */
  unsavedRolls(): UnsavedRoll[];
  /**
   * A chamada da aula montou. Na primeira visita, o estado começa em `initial` (o mesmo objeto que
   * a tela já mostra). Numa visita seguinte do mesmo usuário, o estado guardado se reconstrói
   * sobre `groups`, o retrato da página que montou, feito no instante `renderedAt` do servidor
   * ("restore"; `cancelled`: a aula está cancelada nele), e a fila é a mesma (`send` fica de fora:
   * as respostas antigas ainda chegam na ordem). Guardado por outro usuário: descartado, com a
   * fila, e a chamada começa em `initial`.
   */
  open(
    sessionId: string,
    options: {
      label: RollLabel;
      initial: RollState;
      groups: RollGroupsInput;
      renderedAt: number;
      cancelled?: boolean;
      send: RollSend;
    },
  ): void;
  /** A chamada saiu da tela. A fila continua; o que falhar daqui em diante vai para o aviso. */
  close(sessionId: string): void;
  /** Aplica um evento ao estado da aula (com a chamada na tela ou fora dela). */
  dispatch(sessionId: string, event: RollEvent): void;
  /** Próximo número de requisição, crescente na aba inteira. */
  nextRequest(): number;
  /** Põe marcações na fila de envio da aula (uma requisição por vez; ver createRollSender). */
  send(sessionId: string, entries: readonly OutboxEntry[]): void;
  /** Termina quando a fila da aula esvazia (na hora, se não há nada nela). */
  idle(sessionId: string): Promise<void>;
};

type Session = {
  label: RollLabel;
  state: RollState;
  sender: RollSender;
  /** A chamada da aula está na tela. */
  mounted: boolean;
};

const NO_LEFT_ROLLS: readonly LeftRoll[] = [];

/** Gravação a caminho ou falha: a chamada fora da tela entra no aviso até isso se resolver. */
function hasUnsaved(state: RollState): boolean {
  const { pending, failed } = rollSync(state);
  return pending + failed > 0;
}

function leftRoll(sessionId: string, session: Session): LeftRoll {
  return {
    sessionId,
    label: session.label,
    saving: rollSync(session.state).pending,
    failed: failedRows(session.state).map((row) => ({
      studentId: row.studentId,
      fullName: row.fullName,
      registrationNumber: row.registrationNumber,
      status: row.failure?.status ?? null,
      unsure: row.failure?.unsure ?? false,
    })),
  };
}

/**
 * Cria a memória de chamadas de uma aba. `browserOnly` (a instância do app): abrir uma chamada
 * fora do navegador é um erro, porque no servidor este módulo é compartilhado entre requisições.
 * `sendTimeoutMs`: espera máxima de cada requisição (createRollSender; os testes encurtam).
 */
export function createRollStore(
  options: { browserOnly?: boolean; sendTimeoutMs?: number } = {},
): RollStore {
  const sessions = new Map<string, Session>();
  const listeners = new Set<() => void>();
  let lastRequest = 0;
  let leftRolls: readonly LeftRoll[] = NO_LEFT_ROLLS;
  let leftStale = false;

  /** Avisa quem lê. `left`: mudou alguma chamada fora da tela (o aviso recalcula). */
  function emit(left: boolean) {
    if (left) leftStale = true;
    for (const listener of [...listeners]) listener();
  }

  function dispatch(sessionId: string, event: RollEvent) {
    const session = sessions.get(sessionId);
    if (!session) return;
    const next = rollReducer(session.state, event);
    if (next === session.state) return;
    session.state = next;
    emit(!session.mounted);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getState(sessionId) {
      const session = sessions.get(sessionId);
      return session && (session.mounted || hasUnsaved(session.state)) ? session.state : null;
    },

    getLeftRolls() {
      if (leftStale) {
        const left = [...sessions]
          .filter(([, session]) => !session.mounted && hasUnsaved(session.state))
          .map(([sessionId, session]) => leftRoll(sessionId, session));
        leftRolls = left.length > 0 ? left : NO_LEFT_ROLLS;
        leftStale = false;
      }
      return leftRolls;
    },

    hasUnsaved() {
      for (const session of sessions.values()) {
        if (hasUnsaved(session.state)) return true;
      }
      return false;
    },

    unsavedRolls() {
      return [...sessions.values()].flatMap((session) => {
        const { pending, failed, unsure } = rollSync(session.state);
        return pending + failed > 0
          ? [{ label: session.label, onScreen: session.mounted, pending, failed, unsure }]
          : [];
      });
    },

    open(sessionId, { label, initial, groups, renderedAt, cancelled, send }) {
      if (options.browserOnly && typeof window === "undefined") {
        throw new Error("A chamada só guarda estado no navegador.");
      }
      const stored = sessions.get(sessionId);
      if (stored && stored.label.userId === label.userId) {
        stored.label = label;
        stored.mounted = true;
        stored.state = rollReducer(stored.state, {
          type: "restore",
          groups,
          renderedAt,
          cancelled,
        });
      } else {
        // A fila de outro usuário não sai mais: o que já está no ar volta e é ignorado.
        stored?.sender.clear();
        const session: Session = {
          label,
          state: initial,
          mounted: true,
          sender: createRollSender(
            send,
            (entries, result, timing) => {
              if (sessions.get(sessionId) !== session) return;
              dispatch(
                sessionId,
                timing === "hang"
                  ? { type: "hang", entries }
                  : { type: timing === "late" ? "late" : "resolve", entries, result },
              );
            },
            undefined,
            undefined,
            options.sendTimeoutMs,
          ),
        };
        sessions.set(sessionId, session);
      }
      emit(true);
    },

    close(sessionId) {
      const session = sessions.get(sessionId);
      if (!session) return;
      session.mounted = false;
      emit(true);
    },

    dispatch,

    nextRequest() {
      lastRequest += 1;
      return lastRequest;
    },

    send(sessionId, entries) {
      void sessions.get(sessionId)?.sender.push(entries);
    },

    idle(sessionId) {
      return sessions.get(sessionId)?.sender.idle() ?? Promise.resolve();
    },
  };
}

/** A memória de chamadas desta aba (uma instância por aba; nunca escrita no servidor). */
export const rollStore = createRollStore({ browserOnly: true });

/** Sem nenhuma chamada fora da tela: o que o servidor e a hidratação mostram. */
export function noLeftRolls(): readonly LeftRoll[] {
  return NO_LEFT_ROLLS;
}

/**
 * As chamadas fora da tela que o aviso de uma página mostra: só as da academia da URL e do usuário
 * da página (o mesmo array quando nada fica de fora).
 */
export function leftRollsOf(
  rolls: readonly LeftRoll[],
  scope: { slug: string; userId: string },
): readonly LeftRoll[] {
  const mine = rolls.filter(
    (roll) => roll.label.slug === scope.slug && roll.label.userId === scope.userId,
  );
  return mine.length === rolls.length ? rolls : mine;
}

// ---------------------------------------------------------------- textos do aviso

/**
 * O que não foi salvo, com aluno, matrícula e marcação:
 * "Falta de Ana Almeida (fictício), matrícula 0004, não foi salva." Sem resposta do banco (pode
 * ter sido gravada): "Falta de Ana Almeida (fictício), matrícula 0004, está sem confirmação."
 */
export function unsavedMarkText(mark: UnsavedMark): string {
  const who = `${mark.fullName}, matrícula ${formatRegistration(mark.registrationNumber)}`;
  const end = mark.unsure ? "está sem confirmação." : "não foi salva.";
  switch (mark.status) {
    case "present":
      return `Presença de ${who}, ${end}`;
    case "absent":
      return `Falta de ${who}, ${end}`;
    case "excused":
      return `Falta justificada de ${who}, ${end}`;
    case null:
      return `Remoção do avulso ${who}, ${end}`;
  }
}

/**
 * "1 marcação da chamada de Treino livre, 18/12, 07:00–08:00, ainda está sendo salva.": o aviso
 * põe a chamada entre o começo (`lead`) e o fim (`tail`), com o horário inteiro numa linha.
 */
export function savingParts(saving: number): { lead: string; tail: string } {
  return saving === 1
    ? { lead: "1 marcação da chamada de", tail: ", ainda está sendo salva." }
    : { lead: `${saving} marcações da chamada de`, tail: ", ainda estão sendo salvas." };
}

/**
 * No aviso, cada chamada lista no máximo 3 marcações que não foram salvas: com mais que isso,
 * as 2 primeiras e "E mais N marcações." (a lista inteira está na própria chamada). Assim o aviso
 * cabe na tela do celular mesmo quando a turma inteira falhou ("Marcar todos presentes" sem rede).
 */
export const NOTICE_MAX_MARKS = 3;

export function noticeMarks(failed: readonly UnsavedMark[]): {
  listed: readonly UnsavedMark[];
  more: number;
} {
  if (failed.length <= NOTICE_MAX_MARKS) return { listed: failed, more: 0 };
  const listed = failed.slice(0, NOTICE_MAX_MARKS - 1);
  return { listed, more: failed.length - listed.length };
}

/** "E mais 14 marcações a conferir." (a lista inteira, com o motivo de cada uma, está na chamada). */
export function moreMarksText(more: number): string {
  return more === 1 ? "E mais 1 marcação a conferir." : `E mais ${more} marcações a conferir.`;
}

/** Junto das falhas de uma chamada, o que ainda está a caminho: "1 marcação ainda está sendo salva." */
export function stillSavingText(saving: number): string {
  return saving === 1
    ? "1 marcação ainda está sendo salva."
    : `${saving} marcações ainda estão sendo salvas.`;
}
