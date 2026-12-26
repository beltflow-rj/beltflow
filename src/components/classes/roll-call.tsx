"use client";

import {
  Ban,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  ClipboardCheck,
  Clock,
  LoaderCircle,
  RotateCcw,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type MouseEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
  type TouchEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync, useFormStatus } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { HighlightCard } from "@/components/app/highlight-card";
import { TeacherSwapContext, useTeacherSwap } from "@/components/classes/roll-close-swap";
import { RollCountsBar } from "@/components/classes/roll-counts";
import { RollDropInSearch } from "@/components/classes/roll-drop-in-search";
import { rollHighlight } from "@/components/classes/roll-highlight";
import {
  fetchRollSnapshot,
  MARK_BUTTONS,
  markSpots,
  readWhenIdle,
  RETRY_ATTEMPTS,
  ROLL_REFRESH_MS,
  ROLL_REFRESH_TIMEOUT_MS,
  rollIsQuiet,
  rollTouches as touches,
  type RollWatch,
  watchRoll,
} from "@/components/classes/roll-refresh";
import { rollControlId, RollRowItem } from "@/components/classes/roll-row";
import {
  LostMarks,
  MarkAllDone,
  type RetryStatus,
  RollFailureSummary,
  TapAgain,
} from "@/components/classes/roll-summary";
import {
  asksToSignIn,
  clearableRows,
  clearMarksText,
  type ClearStatus,
  clearStatus,
  closeFailureText,
  type CloseHeld,
  closeHeldText,
  closeListText,
  explainedIds,
  failedRows,
  failureReason,
  failureSummary,
  groupFailedCount,
  groupRows,
  hasAnyMark,
  hasUnannounced,
  heldForCalm,
  initRollState,
  isUnsure,
  mainSaveCounts,
  type MarkEntry,
  markTapAction,
  needsReading,
  needsTabClock,
  noticeOf,
  noticeRows,
  noticeWaits,
  refusedUnmarkedRows,
  removeDropInAction,
  retryAllRows,
  retryEntry,
  type RollEvent,
  rollCounts,
  type RollGroupName,
  type RollGroupsInput,
  type RollRow,
  rollSync,
  SUSPENDED_CODE,
  rowsLayout,
  rowsToResend,
  someMainMarked,
  stillGoing,
  unmarkedMainIds,
  unsavedCountText,
  waitingSignalText,
} from "@/components/classes/roll-state";
import { postMarks } from "@/components/classes/roll-send";
import { rollStore } from "@/components/classes/roll-store";
import { whenOnline } from "@/components/classes/when-online";
import { FormMessage, focusReply, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SignInAgain } from "@/components/forms/sign-in-again";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { type AttendanceStatus, msUntil, type SessionStatus } from "@/lib/classes/domain";
import { sessionNotEndedText } from "@/lib/classes/format";
import { rollPath } from "@/lib/classes/paths";
import type { DropInCandidate } from "@/lib/classes/results";
import type { RollStudent } from "@/lib/classes/roll";
import { type ActionState, initialActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { CLASS_LIMITS } from "@/lib/validations/classes";

/** Quanto tempo o "Salvo" fica na linha depois da última gravação. */
const SAVED_VISIBLE_MS = 2500;
/** Os resultados são anunciados juntos, no máximo um anúncio por segundo. */
const ANNOUNCE_DELAY_MS = 1000;
/** O que responde a um toque na chamada (dropStrayTap). */
const CONTROLS = "a, button, input, select, textarea, label, summary";
/** Quanto fica na tela o aviso de que o toque não contou. */
const TAP_AGAIN_VISIBLE_MS = 5000;

/** Quanto a pergunta de uma linha precisa estar na tela para o toque seguinte ser a resposta dela. */
const QUESTION_READ_MS = 1000;

/** A linha pergunta desde `since` (performance.now): o toque de agora já vinha a caminho, ou responde? */
function answersQuestion(since: number | undefined): boolean {
  return since !== undefined && performance.now() - since >= QUESTION_READ_MS;
}

/** Ação de formulário que mora fora da chamada (RollWorkspace), para o resultado sobreviver à troca de status. */
export type SessionFormAction<T> = {
  state: ActionState<T>;
  action: (formData: FormData) => void;
  pending: boolean;
};

export type RollCallProps = {
  slug: string;
  sessionId: string;
  /**
   * Usuário da página: a memória da chamada na aba é dele (roll-store.ts), e cada marcação vai ao
   * servidor com ele (o servidor recusa se a sessão for de outro usuário).
   */
  userId: string;
  /**
   * Turma e dia da aula, para o aviso que aparece fora da chamada quando uma marcação não é salva
   * depois de a pessoa sair dela: "Treino livre, 18/12" (o horário vem de startTime e endTime).
   */
  title: string;
  /** Início da aula no fuso da academia ("19:00"), para o aviso fora da chamada. */
  startTime: string;
  /** Fim da aula (instante ISO) e a hora dele no fuso da academia ("20:30"): aviso no fechamento. */
  endsAt: string;
  endTime: string;
  /**
   * Instante do servidor (ms) em que as listas desta renderização foram lidas do banco. Uma linha
   * com gravação confirmada depois dele fica com o que ela sabe (o retrato é mais velho).
   */
  renderedAt: number;
  /** Última mudança da aula no banco (SessionRoll: changedAt): a marcação de antes dela não sai sozinha. */
  changedAt: string;
  /** Status da aula no último retrato do banco (cancelada: lista simples, sem contagens). */
  status: SessionStatus;
  /** Registrar e corrigir marcações, incluir e remover avulso (canEditSession). */
  canEdit: boolean;
  /** "Fechar chamada" (editável e aberta). */
  canClose: boolean;
  /** "Cancelar aula" (editável e aberta). Só aparece sem nenhuma marcação, que a tela confere. */
  canCancel: boolean;
  /** "Reabrir aula" (cancelada, com o papel e o prazo de quem pode cancelar). */
  canReopen: boolean;
  main: RollStudent[];
  onLeave: RollStudent[];
  dropIns: RollStudent[];
  others: RollStudent[];
  /** Página da turma, para matricular alunos (quem pode); null esconde o link. */
  enrollHref: string | null;
  /** Novo aluno, já como experimental (RollDropInSearch); null para quem não cadastra. */
  registerHref: string | null;
  /** Ausência combinada, por aluno: até quando (AAAA-MM-DD). Só informa. */
  awayUntil?: Record<string, string>;
  close: SessionFormAction<{ absences: number }>;
  cancel: SessionFormAction<undefined>;
  reopen: SessionFormAction<undefined>;
  /** Aviso de quem pode mexer (prazo do professor, chamada fechada): vai depois da lista. */
  notice?: ReactNode;
  /** Pergunta dentro da confirmação de fechar: quem deu a aula (RollCloseTeacher). */
  closeQuestion?: ReactNode;
  /**
   * Dados da aula (turma, dia, status, professor), vindos da página. No celular ficam acima da
   * lista; no computador largo, numa coluna à esquerda, com o cartão de destaque embaixo.
   */
  aside?: ReactNode;
};

/** Título de cada grupo da chamada: recebe o foco quando uma linha some com o foco nela. */
const GROUP_TITLE_IDS: Record<RollGroupName, string> = {
  main: "roll-main-title",
  onLeave: "roll-onleave-title",
  dropIns: "roll-dropins-title",
  others: "roll-others-title",
};

/**
 * Controle principal da linha, para onde o foco vai depois de "Tentar de novo" ou "Tentar todas".
 * Num grupo recolhido ("Afastados"), o grupo abre antes: um botão escondido não recebe o foco, e
 * o foco cairia no começo da página.
 */
function rowControl(row: RollRow, status: AttendanceStatus | null): HTMLElement | null {
  const control = document.getElementById(
    rollControlId(row.studentId, row.group === "dropIns" ? "remove" : (status ?? "present")),
  );
  const group = control?.closest("details");
  if (group && !group.open) group.open = true;
  return control;
}

/**
 * A chamada de uma aula, no celular, no tatame. Cada toque grava na hora (postMarks, o caminho
 * próprio da chamada, com o id da aba e o seq) com a tela otimista e sem recarregar a página. As regras de sequência e de falha estão em
 * roll-state.ts. O estado e a fila de envio moram na memória da aba (roll-store.ts), não no
 * componente: sair da chamada de qualquer jeito (link, voltar do navegador, gesto de voltar) não
 * para as gravações, e o que falhar depois aparece no aviso do layout da academia. Ao voltar, a
 * chamada mostra de novo o que está a caminho e o que falhou. Quando a página renderiza de novo
 * (fechar ou cancelar a aula, outro aparelho, revalidação), a chamada se reconstrói com o retrato
 * novo do banco (rebase), sem perder a gravação a caminho nem a falha à espera de "Tentar de
 * novo". Monte com key={sessionId}.
 */
export function RollCall({
  slug,
  sessionId,
  userId,
  title,
  startTime,
  endsAt,
  endTime,
  renderedAt,
  changedAt,
  status,
  canEdit: mayEdit,
  canClose: mayClose,
  canCancel: mayCancel,
  canReopen,
  main,
  onLeave,
  dropIns,
  others,
  enrollHref,
  registerHref,
  awayUntil = {},
  close,
  cancel,
  reopen,
  notice,
  closeQuestion,
  aside,
}: RollCallProps) {
  const router = useRouter();
  // Retrato do banco desta renderização (as listas chegam como objetos novos só quando o
  // servidor renderiza a página).
  const groups = useMemo<RollGroupsInput>(
    () => ({ main, onLeave, dropIns, others }),
    [main, onLeave, dropIns, others],
  );
  // Academia suspensa ou encerrada (09a): nada pode ser gravado, e a chamada fica só para ver.
  const readOnly = useAcademyReadOnly();
  const canEdit = mayEdit && !readOnly;
  const canClose = mayClose && !readOnly;
  const canCancel = mayCancel && !readOnly;
  const canSend = canEdit;
  const cancelled = status === "cancelled";
  const closed = status === "closed";
  const page = { renderedAt, cancelled, closed, canSend, changedAt };
  // O que a tela mostra antes de a chamada entrar na memória da aba (servidor e hidratação).
  const [initial] = useState(() => initRollState(groups, page));
  const state = useSyncExternalStore(
    rollStore.subscribe,
    () => rollStore.getState(sessionId) ?? initial,
    () => initial,
  );
  const dispatch = useCallback(
    (event: RollEvent) => rollStore.dispatch(sessionId, event),
    [sessionId],
  );
  /**
   * Muda a chamada sem ninguém ter tocado nela. Se as linhas andam, o toque seguinte pode ser de antes disso:
   * fica guardado onde cada botão estava (a tela só muda depois daqui).
   */
  const moving = useCallback(
    (change: () => void) => {
      const layout = () => rowsLayout(rollStore.getState(sessionId) ?? initial);
      const before = layout();
      change();
      if (layout() !== before) touches.jump(markSpots());
    },
    [sessionId, initial],
  );
  const move = useCallback((event: RollEvent) => moving(() => dispatch(event)), [moving, dispatch]);
  const changed = useRef(false);
  /** Quantos envios esta tela já pôs na fila: a leitura do banco cruzada com um deles não vale. */
  const sends = useRef(0);

  /** Como a tela está agora, para o que responde depois. */
  const live = useRef({ locked: false, status, canSend, savingToClose: false, router });
  /** As leituras de tempos em tempos (watchRoll). */
  const watching = useRef<RollWatch | null>(null);

  // O que a abertura lê sem reabrir a chamada quando muda: reabrir a cada retrato novo
  // reconstruiria o estado à toa (o retrato novo entra pelo "rebase" abaixo).
  const opening = useRef({ groups, page, title, startTime, endTime });
  useLayoutEffect(() => {
    opening.current = { groups, page, title, startTime, endTime };
  });

  // A chamada entra na memória da aba ao montar, antes de qualquer toque, e sai ao desmontar
  // (também quando o React a esconde, com a página seguinte ainda carregando: aí ela já conta como
  // fora da tela, e "Voltar para a chamada" no aviso não pergunta nada). Numa visita seguinte, o
  // que ficou na aba (gravação a caminho, falha, gravação confirmada depois deste retrato) se
  // reconstrói sobre ele. Cada marcação vai ao servidor pelo caminho próprio da chamada (postMarks:
  // fora da fila de Server Actions do Next), com o usuário da chamada, o id da aba e o seq: com a
  // sessão de outro usuário na aba, o servidor recusa. O relógio da aba no banco (tabClock) deixa o seq das
  // marcações novas acima do que o banco já aplicou. Ele também vem por um pedido com corte: nenhuma
  // Server Action sai sozinha ao abrir a chamada, porque a presa seguraria as que a pessoa pedir depois.
  useLayoutEffect(() => {
    const atOpen = opening.current;
    let onScreen = true;
    touches.reset();
    /** Uma leitura com corte, fora das de tempos em tempos (watchRoll). */
    const read = async (tabId: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ROLL_REFRESH_TIMEOUT_MS);
      try {
        return await fetchRollSnapshot(slug, sessionId, userId, controller.signal, tabId);
      } finally {
        clearTimeout(timer);
      }
    };
    const readForQueue = async (tabId: string) => {
      const snapshot = await read(tabId);
      if (typeof snapshot === "string") return snapshot;
      const { groups, renderedAt, status: now, changedAt, clock } = snapshot;
      if (onScreen) {
        // Fechada, cancelada ou reaberta em outro aparelho: a página inteira se atualiza.
        if (now !== live.current.status) live.current.router.refresh();
        // Há internet: o que já estava parado também pode sair, e não espera a próxima leitura.
        const roll = rollStore.getState(sessionId);
        if (roll && needsReading(roll)) {
          void rollStore.idle(sessionId).then(() => watching.current?.check());
        }
      }
      const [cancelled, closed] = [now === "cancelled", now === "closed"];
      return { groups, renderedAt, cancelled, closed, changedAt, clock };
    };
    const tabClock = async (tabId: string) => {
      const snapshot = await read(tabId);
      if (typeof snapshot === "string" || !snapshot.clock) return null;
      return Math.max(0, ...Object.values(snapshot.clock));
    };
    // Ao recarregar, a lista já estava à vista, e o que a aba guardou pode empurrá-la.
    moving(() =>
      rollStore.open(sessionId, {
        label: {
          userId,
          slug,
          href: rollPath(slug, sessionId),
          title: atOpen.title,
          startTime: atOpen.startTime,
          endTime: atOpen.endTime,
        },
        initial,
        groups: atOpen.groups,
        ...atOpen.page,
        send: (entries, signal) => postMarks(slug, sessionId, userId, entries, signal),
        read: readForQueue,
        tabClock,
      }),
    );
    return () => {
      onScreen = false;
      rollStore.close(sessionId);
    };
  }, [userId, slug, sessionId, initial, moving]);

  // Retrato novo do banco (fechar, cancelar, outro aparelho, revalidação): a chamada se reconstrói
  // com ele, antes de a tela ser pintada. Se a lista de alunos é outra, ela espera a da tela parar (`hold`).
  const seenGroups = useRef(groups);
  useLayoutEffect(() => {
    if (seenGroups.current === groups) return;
    seenGroups.current = groups;
    const snapshot = { groups, renderedAt, cancelled, closed, canSend, changedAt };
    move({ type: "rebase", ...snapshot, hold: true, page: true });
    // Leitura negada antes desta página: só outra leitura, com a conta de quem abriu a chamada, diz se ainda vale.
    if (rollStore.getState(sessionId)?.denied) {
      void rollStore.idle(sessionId).then(() => watching.current?.check());
    }
  }, [groups, renderedAt, cancelled, closed, canSend, changedAt, move, sessionId]);

  // O controle usado saiu da tela ("Tentar de novo", "Tentar todas", "Marcar todos presentes"):
  // o foco vai para o lugar certo na mesma renderização, e não para o começo da página (quem usa
  // teclado ou leitor de tela continua no mesmo ponto da lista). Sem rolar: a resposta pode ter
  // demorado, a pessoa já está noutro ponto da lista, e o próximo toque cairia noutro aluno.
  const focusNext = useRef<(() => HTMLElement | null) | null>(null);
  /**
   * O botão com o foco é de um aviso que vai sair sem ninguém tocar nele: o foco vai para a marcação do
   * aluno ("Tentar todas": a do primeiro).
   */
  const keepFocus = useCallback(() => {
    const roll = rollStore.getState(sessionId);
    const target = document.activeElement?.closest<HTMLElement>("[data-retry]")?.dataset.retry;
    if (!roll || !target) return;
    const row = noticeRows(roll).find((row) =>
      target === "all" ? noticeOf(row)?.system !== "changed" : row.studentId === target,
    );
    if (row) focusNext.current = () => rowControl(row, noticeOf(row)?.status ?? null);
  }, [sessionId]);
  useLayoutEffect(() => {
    // O aviso que terminou some da vista (data-over), e o botão dele não segura mais o foco.
    const over = document.activeElement?.closest("[data-over]");
    if (over) keepFocus();
    const find = focusNext.current;
    if (!find) return;
    focusNext.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !over) return;
    find()?.focus({ preventScroll: true });
  });
  const markAllDoneRef = useRef<HTMLParagraphElement>(null);
  const clearStatusRef = useRef<HTMLParagraphElement>(null);
  // A última vez que a pessoa desfez as marcações. O andamento ("Marcações desfeitas.") vale para
  // aquele retrato e sai da tela com o próximo (aula fechada, cancelada ou reaberta). O resultado
  // do fechamento de antes ("2 faltas registradas…") deixa de valer e não volta mais: ao voltar,
  // ele puxaria o foco no meio dos toques.
  const [undone, setUndone] = useState<{ groups: RollGroupsInput; close: unknown } | null>(null);
  /** O "Tentar de novo" (o aluno) ou "Tentar todas" ("all") que lê o banco agora, ou que não conseguiu. */
  const [retrying, setRetrying] = useState<{ target: string; status: RetryStatus } | null>(null);
  const retryStatus = (target: string) => (retrying?.target === target ? retrying.status : "idle");
  /** "Fechar chamada" tocado: a tela ainda está mandando o que falta. */
  const [savingToClose, setSavingToClose] = useState(false);
  /** O último toque não contou (dropStrayTap). `low`: ele foi na metade de baixo da tela. */
  const [dropped, setDropped] = useState<{ low: boolean } | null>(null);
  useEffect(() => {
    if (!dropped) return;
    const timer = setTimeout(() => setDropped(null), TAP_AGAIN_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [dropped]);
  // A recusa de "Cancelar aula" que já ficou para trás: a pessoa mexeu na chamada depois dela.
  const [pastCancel, setPastCancel] = useState<ActionState<undefined> | null>(null);

  // Fechando, cancelando ou reabrindo: nada de toque novo, que chegaria ao banco depois.
  const locked = close.pending || cancel.pending || reopen.pending;
  useLayoutEffect(() => {
    live.current = { locked, status, canSend, savingToClose, router };
  });
  const counts = rollCounts(state);
  const sync = rollSync(state);
  const unmarked = unmarkedMainIds(state);
  const failures = failureSummary(state);
  // A academia foi suspensa com a chamada aberta: a página se atualiza, e os botões que gravam saem da tela.
  const suspended =
    !readOnly && Object.values(state.rows).some((row) => row.failure?.code === SUSPENDED_CODE);
  useEffect(() => {
    if (suspended) live.current.router.refresh();
  }, [suspended]);
  /** As falhas que o quadro acima da lista mostra: as de aviso aberto. */
  const notices = failureSummary(state, true);

  // "Salvo" some um pouco depois da última gravação confirmada.
  const hasSaved = Object.values(state.rows).some((row) => row.sync === "saved");
  const { savedVersion } = state;
  useEffect(() => {
    if (!hasSaved) return;
    const timer = setTimeout(() => dispatch({ type: "settleSaved" }), SAVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [hasSaved, savedVersion, dispatch]);

  useEffect(() => {
    window.addEventListener("scroll", touches.scrolled, { passive: true });
    return () => window.removeEventListener("scroll", touches.scrolled);
  }, []);
  // Quando a lista para, os avisos que chegaram abrem, os que terminaram devolvem o lugar, e os alunos novos
  // entram (e os que saíram, saem). Antes disso, as linhas andariam debaixo do dedo de quem segue marcando, e o
  // toque cairia noutro aluno.
  const held = heldForCalm(state);
  useLayoutEffect(() => {
    if (held === null) return;
    const arrived = held === "" ? Number.NEGATIVE_INFINITY : performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      const wait = touches.settlesIn(arrived);
      if (wait > 0) timer = setTimeout(release, wait);
      else move({ type: "releasePlaces" });
    };
    release();
    return () => clearTimeout(timer);
  }, [held, move]);

  // Leitor de tela: um anúncio que junta os resultados, sem um aviso por toque.
  const toAnnounce = hasUnannounced(state);
  useEffect(() => {
    if (!toAnnounce) return;
    const timer = setTimeout(() => dispatch({ type: "announce" }), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [toAnnounce, dispatch]);

  // Marcação a caminho ou que falhou: fechar a aba, recarregar ou "Sair" perderia a memória da aba,
  // e o navegador pede confirmação (UnsavedRollsGuard, no layout raiz). Um link do app pergunta
  // pelo aviso do layout da academia (UnsavedRollsNotice): com falha na tela, ou para fora da
  // academia também com gravação a caminho. A fila continua fora da chamada, e na academia o
  // aviso mostra o que falhar. O voltar do navegador não pergunta nada.

  // As marcações não revalidam nada (a chamada guarda o próprio estado), então o Next mantém no
  // cache de voltar/avançar as páginas como estavam antes dos toques. Ao sair depois de marcar,
  // espera a fila esvaziar e só então chama refresh(): a página para onde a pessoa foi (Chamada,
  // início) já mostra as marcações que ainda estavam a caminho. Sem conexão, espera ela voltar
  // (whenOnline): o refresh() que falha recarrega a aba, e o que não foi salvo sairia da memória.
  useEffect(() => {
    const flag = changed;
    return () => {
      if (!flag.current) return;
      void rollStore.idle(sessionId).then(() => whenOnline(() => router.refresh()));
    };
  }, [router, sessionId]);

  // Outra pessoa pode estar na mesma chamada, em outro aparelho: ao voltar para a aba e, com a
  // chamada aberta à vista, de tempos em tempos, a tela busca o que o banco tem e mostra (o mesmo
  // "rebase" do retrato da página). Só com nada a caminho, e a leitura cruzada com um toque é jogada
  // fora: a marcação da pessoa nunca some. Aula fechada, cancelada ou reaberta em outro aparelho: a
  // página inteira se atualiza (a leitura acabou de mostrar que há conexão). Depois da leitura que
  // vale, sai sozinho o que ficou sem resposta (rollStore.resend).
  const rollOpen = status === "open";
  useEffect(() => {
    const quiet = () => {
      const roll = rollStore.getState(sessionId);
      return roll && !live.current.locked && rollIsQuiet(roll) ? roll : null;
    };
    const watch = watchRoll(
      async (signal) => {
        const asking = quiet();
        if (!asking) return "crossed";
        const before = sends.current;
        const started = performance.now();
        const tabId = needsTabClock(asking) ? rollStore.tabId(sessionId) : null;
        const snapshot = await fetchRollSnapshot(slug, sessionId, userId, signal, tabId);
        if (typeof snapshot === "string") {
          move({ type: "denied", reason: snapshot });
          return "denied";
        }
        const roll = quiet();
        if (signal.aborted || !roll || sends.current !== before) return "crossed";
        if (snapshot.renderedAt <= roll.snapshotAt) return "crossed";
        if (snapshot.status !== live.current.status) {
          router.refresh();
          return "refreshing";
        }
        // A pessoa voltou à lista: o que a leitura diz das linhas com aviso muda a altura delas, e o
        // toque seguinte cairia noutro aluno. Lê de novo quando a lista parar. Quem espera para fechar a
        // chamada não está marcando: os toques dela não adiam nada.
        if (rollSync(roll).failed > 0 && touches.since(started) && !live.current.savingToClose) {
          return "crossed";
        }
        keepFocus();
        move({
          type: "rebase",
          groups: snapshot.groups,
          renderedAt: snapshot.renderedAt,
          cancelled: snapshot.status === "cancelled",
          closed: snapshot.status === "closed",
          canSend: live.current.canSend,
          changedAt: snapshot.changedAt,
          clock: snapshot.clock,
          // Quem fecha a chamada precisa da lista de agora: a confirmação diz quem ainda leva falta.
          hold: !live.current.savingToClose,
        });
        setRetrying((now) => (now?.status === "unreachable" ? null : now));
        return "shown";
      },
      {
        everyMs: rollOpen ? ROLL_REFRESH_MS : null,
        parked: {
          waiting: () => {
            const roll = rollStore.getState(sessionId);
            return roll !== null && needsReading(roll);
          },
          calmIn: touches.calmIn,
          send: () => {
            if (!quiet() || rollStore.resend(sessionId) === 0) return;
            changed.current = true;
            sends.current += 1;
          },
        },
      },
    );
    watching.current = watch;
    // A volta pelo navegador pode trazer uma página mais velha que o que a aba já tinha lido, e só
    // uma leitura diz se dá para mandar a marcação parada: a tela não espera a próxima.
    const opened = rollStore.getState(sessionId);
    if (opened && (opened.snapshotAt > opening.current.page.renderedAt || needsReading(opened))) {
      void rollStore.idle(sessionId).then(watch.check);
    }
    return watch.stop;
  }, [router, slug, sessionId, userId, rollOpen, move, keepFocus]);

  // Só uma leitura resolve, e a tela não espera a próxima: o aluno mudou com a marcação dele na fila, e ela voltou
  // sem sair; ou a mandada de novo foi aceita, mas o banco pode tê-la ignorado (a primeira tinha chegado, e outra
  // pessoa mudou o aluno depois). Com a fila andando, a leitura cruzaria com um envio e não valeria.
  const asks = Object.values(state.rows)
    .filter((row) => stillGoing(state, row) || (row.sync === "saved" && isUnsure(row)))
    .map((row) => row.studentId)
    .join();
  useEffect(() => {
    if (asks) void rollStore.idle(sessionId).then(() => watching.current?.check());
  }, [asks, sessionId]);

  /**
   * Põe na fila de envio (uma requisição por vez; o que chegar no meio sai junto na próxima). Sem
   * `seq`, a marcação é nova e ganha um seq novo da aba; com ele, é a mesma marcação de novo.
   */
  function send(entries: readonly MarkEntry[], request: number) {
    changed.current = true;
    sends.current += 1;
    setPastCancel(cancel.state);
    rollStore.send(
      sessionId,
      entries.map((entry) => ({ ...entry, request })),
    );
  }

  /** `waited`: não é a resposta na hora a um toque na linha, e o aviso dela guarda o lugar. */
  function submit(entries: readonly MarkEntry[], waited = false) {
    if (entries.length === 0) return;
    const request = rollStore.nextRequest();
    dispatch({
      type: "request",
      request,
      entries: entries.map(({ studentId, status }) => ({ studentId, status })),
      keepPlace: waited,
    });
    send(entries, request);
  }

  function editableRow(studentId: string): RollRow | null {
    if (!canEdit || locked) return null;
    return state.rows[studentId] ?? null;
  }

  function handleMark(studentId: string, status: AttendanceStatus) {
    const row = editableRow(studentId);
    if (!row) return;
    // Nunca desmarca por toque repetido. Depois de uma falha, ficar com a marcação que a tela
    // mostra encerra o aviso; se a mudança que falhou pode ter sido gravada (sem resposta do
    // banco), a marcação mostrada vai de novo ao banco, para ele ficar igual à tela.
    switch (markTapAction(row, status)) {
      case "send":
        submit([{ studentId, status }]);
        return;
      case "dismiss":
        dispatch({ type: "dismissFailure", studentId });
        return;
      case "none":
        // Tocou no que a tela já mostra: se outro aparelho mudou, a tela mostra o valor do banco já.
        watching.current?.check();
        return;
    }
  }

  function handleRemoveDropIn(studentId: string) {
    const row = editableRow(studentId);
    if (!row) return;
    switch (removeDropInAction(row)) {
      case "send":
        submit([{ studentId, status: null }]);
        return;
      case "discard":
        // Inclusão que o banco recusou: só sai da tela.
        dispatch({ type: "discardRow", studentId });
        return;
      case "none":
        return;
    }
  }

  /** Um botão lê o banco. Se a pessoa volta à lista depois dele, a leitura espera a lista parar. */
  function readNow(attempts?: number) {
    const asked = performance.now();
    return readWhenIdle(
      async () => watching.current?.read() ?? "unreachable",
      async () => {
        await rollStore.idle(sessionId);
        if (touches.since(asked) && !live.current.savingToClose) await touches.calm();
      },
      { attempts, wasSlow: () => watching.current?.wasSlow() ?? false },
    );
  }

  // Desde quando cada linha pergunta, à vista, o que fazer com o aluno que outra pessoa mudou.
  const askedAt = useRef(new Map<string, number>());
  useEffect(() => {
    for (const row of Object.values(state.rows)) {
      const asks = row.failure?.system === "changed" && !noticeWaits(row);
      if (!asks) askedAt.current.delete(row.studentId);
      else if (!askedAt.current.has(row.studentId)) {
        askedAt.current.set(row.studentId, performance.now());
      }
    }
  }, [state.rows]);

  /**
   * "Tentar de novo" (o aluno) e "Tentar todas" ("all") leem o banco antes, para não passar por cima do
   * que outra pessoa marcou: o aluno que ela mudou fica de fora, e a linha dele pergunta. O toque que
   * responde à pergunta (QUESTION_READ_MS) manda na hora. Sem a leitura (sem resposta, a sessão acabou,
   * a chamada foi fechada agora), nada sai, e a tela diz por quê.
   */
  async function retry(target: string) {
    if (!canEdit || locked) return;
    const asking = state.rows[target];
    if (asking && answersQuestion(askedAt.current.get(target))) {
      resend([asking]);
      return;
    }
    setRetrying({ target, status: "reading" });
    const result = await readNow(RETRY_ATTEMPTS);
    setRetrying(result === "unreachable" ? { target, status: result } : null);
    const roll = rollStore.getState(sessionId);
    if (result !== "shown" || !roll || live.current.locked) return;
    resend(
      retryAllRows(roll).filter((row) => target === "all" || row.studentId === target),
      true,
    );
  }

  /** Manda de novo as marcações destas linhas. `waited`: depois de ler o banco (submit). */
  function resend(rows: readonly RollRow[], waited = false) {
    const [first] = rows;
    if (first) focusNext.current = () => rowControl(first, first.failure?.status ?? null);
    submit(
      rows.flatMap((row) => retryEntry(row) ?? []),
      waited,
    );
  }

  /**
   * "Fechar chamada" tocado, e também "Confirmar e fechar": a tela lê o banco e manda antes o que ficou
   * parado, menos os alunos que outra pessoa mudou. Sem isso, quem treinou levaria falta por uma marcação
   * que ainda não chegou. O que não der continua no aviso da confirmação, e volta aqui o porquê (null: não
   * falta nada do que a tela pode salvar). `told`: os alunos de quem a confirmação já disse que a marcação ficou de
   * fora. A que ficou sem a pessoa saber também segura.
   */
  async function saveBeforeClosing(told: ReadonlySet<string>): Promise<CloseHeld | null> {
    // O toque foi no rodapé: o que esperava a lista parar entra já, e a confirmação conta com isso.
    dispatch({ type: "releasePlaces" });
    const roll = () => rollStore.getState(sessionId) ?? initial;
    if (savingToClose) return "unanswered";
    if (rollIsQuiet(roll()) && !needsReading(roll())) return null;
    setSavingToClose(true);
    await rollStore.idle(sessionId);
    let held: CloseHeld | null = null;
    if (needsReading(roll())) {
      const read = await readNow(RETRY_ATTEMPTS);
      if (read === "unreachable" || read === "crossed") held = "unanswered";
      if (read === "denied") held = roll().denied ?? "unanswered";
      if (read === "shown" && !live.current.locked) {
        submit(
          rowsToResend(roll(), true).flatMap((row) => retryEntry(row) ?? []),
          true,
        );
        // As que "Tentar todas" acabou de mandar também contam.
        const sent = Object.values(roll().rows).filter((row) => row.sync === "pending");
        await rollStore.idle(sessionId);
        const news = failedRows(roll()).some(({ studentId }) => !told.has(studentId));
        if (news || sent.some(({ studentId }) => roll().rows[studentId]?.sync === "failed")) {
          held = "refused";
        }
      }
    }
    setSavingToClose(false);
    return held;
  }

  /** O que a confirmação aberta diz agora. Com "refused", a pessoa já leu o que falta: o toque seguinte fecha assim mesmo. */
  const lastHeld = useRef<CloseHeld | null>(null);
  function openClosing() {
    lastHeld.current = null;
    void saveBeforeClosing(new Set());
  }
  /**
   * "Confirmar e fechar" com marcação parada: a internet pode ter voltado depois de a confirmação abrir, e a
   * tela tenta de novo antes. Devolve por que não dá para fechar (null: dá). Sem resposta, nunca dá: o
   * fechamento sairia pela mesma internet, e, chegando com o sinal voltando, daria falta a quem treinou. Com a
   * leitura negada também não: a marcação não entra, e a falta ficaria no lugar dela.
   */
  async function saveToClose(): Promise<CloseHeld | null> {
    const last = lastHeld.current;
    // "Sem resposta do servidor" não diz que o mestre mudou o aluno enquanto isso, e a marcação dele espera a pessoa.
    const told = last === null || last === "refused" ? explainedIds(state) : new Set<string>();
    const held = await saveBeforeClosing(told);
    if (held === "refused" && last === "refused") return null;
    lastHeld.current = held;
    return held;
  }

  /**
   * "Marcar todos presentes" mexe na lista inteira de uma vez. A tela marca já, e as marcações só saem depois de uma
   * leitura (`all`): quem outra pessoa marcou desde a última fica como está.
   */
  function markAllPresent() {
    if (!canEdit || locked || unmarked.length === 0) return;
    focusNext.current = () => markAllDoneRef.current;
    submit(unmarked.map((studentId) => ({ studentId, status: "present", all: true })));
  }

  /**
   * "Desfazer marcações", já confirmado: apaga as marcações no banco, pelo mesmo caminho de
   * "Remover avulso" (status null), e tira da tela as falhas que ele recusou (nada delas foi
   * gravado).
   */
  function clearMarks() {
    if (!canEdit || locked) return;
    for (const { studentId, group } of refusedUnmarkedRows(state)) {
      dispatch({ type: group === "dropIns" ? "discardRow" : "dismissFailure", studentId });
    }
    focusNext.current = () => clearStatusRef.current;
    setUndone({ groups, close: close.state });
    submit(clearableRows(state).map(({ studentId }) => ({ studentId, status: null })));
  }

  /**
   * A linha saiu da tela com o foco nela (avulso removido, aluno que mudou de grupo, marcação
   * desfeita em "Saíram da lista"): o foco vai para o título do grupo ou, se o grupo saiu junto,
   * para o da lista principal.
   */
  function handleRowFocusLost(group: RollGroupName) {
    focusNext.current = () =>
      document.getElementById(GROUP_TITLE_IDS[group]) ??
      document.getElementById(GROUP_TITLE_IDS.main);
  }

  /** "Entendi", no aviso de quem saiu da lista. O botão sai da tela, e o foco fica na lista. */
  function dismissLost() {
    focusNext.current = () => document.getElementById(GROUP_TITLE_IDS.main);
    dispatch({ type: "dismissLost" });
  }

  function addDropIn(student: DropInCandidate) {
    if (!canEdit || locked) return;
    if (state.rows[student.id]) {
      handleMark(student.id, "present");
      return;
    }
    const request = rollStore.nextRequest();
    dispatch({ type: "addDropIn", request, student });
    send([{ studentId: student.id, status: "present" }], request);
  }

  const mainRows = groupRows(state, "main");
  const onLeaveRows = groupRows(state, "onLeave");
  const dropInRows = groupRows(state, "dropIns");
  const otherRows = groupRows(state, "others");
  const onLeaveFailed = groupFailedCount(state, "onLeave");
  const showCancel = canCancel && !hasAnyMark(state);
  const clearable = canEdit ? clearableRows(state).length : 0;
  const cleared = canEdit && undone?.groups === groups ? clearStatus(state) : null;
  // O rodapé mostra o resultado de "Fechar chamada" e "Cancelar aula" quando deu certo; o erro
  // fica no formulário de cada um. O de cancelar só vale com a aula cancelada (ela pode reabrir), e
  // o de fechar, até as marcações serem desfeitas.
  const closeResult = close.state.status === "success" && undone?.close !== close.state;
  const cancelResult = cancel.state.status === "success" && cancelled;
  // Outro aparelho marcou ou fechou a chamada: com o retrato novo, o formulário de cancelar sai da
  // tela, e o motivo da recusa continua aqui, até a próxima marcação, "Desfazer marcações" ou o
  // fechamento feito nesta tela: erro antigo não fica ao lado do resultado.
  const cancelState = cancel.state === pastCancel ? initialActionState : cancel.state;
  const cancelRefused = cancelState.status === "error" && !showCancel && !cancelled && !closeResult;
  const showFooter =
    canClose ||
    showCancel ||
    clearable > 0 ||
    cleared !== null ||
    closeResult ||
    cancelResult ||
    cancelRefused;
  const { announcement } = state;
  // No celular, com os botões de marcação, o título da lista fica só para leitor de tela: o
  // primeiro aluno e "Marcar todos presentes" aparecem sem rolar a página.
  const compactTitle = canEdit && mainRows.length > 0;
  const highlight = rollHighlight({
    counts,
    status,
    canEdit,
    saving: sync.pending,
    failed: sync.failed,
  });

  const rowList = (rows: RollRow[]) =>
    rows.map((row) => (
      <RollRowItem
        key={row.studentId}
        row={row}
        awayUntil={awayUntil[row.studentId]}
        editable={canEdit}
        disabled={locked}
        showNoMark={!cancelled}
        // O aluno que outra pessoa mudou pergunta na própria linha, mesmo com o motivo comum acima.
        reason={
          !notices?.sharedMessage || noticeOf(row)?.system === "changed"
            ? failureReason(state, row)
            : null
        }
        going={stillGoing(state, row)}
        retry={retryStatus(row.studentId)}
        onMark={handleMark}
        onRemoveDropIn={handleRemoveDropIn}
        onRetry={retry}
        onFocusLost={handleRowFocusLost}
      />
    ));

  const isWaiting = ({ target }: SyntheticEvent) =>
    target instanceof Element && target.closest('[aria-busy="true"]') !== null;
  const noteTouch = (event: SyntheticEvent) => touches.note(isWaiting(event));
  const pressTouch = (event: SyntheticEvent) => touches.press(isWaiting(event));
  const holdTouch = (event: TouchEvent) => touches.hold(event.touches.length, isWaiting(event));
  /**
   * O toque que já vinha a caminho quando as linhas andaram cairia noutro aluno, ou em botão nenhum: ele não
   * conta, e a tela diz isso até o toque seguinte. Em outro controle ("Tentar todas", um link), ele vale: não
   * marca ninguém.
   */
  const dropStrayTap = (event: MouseEvent) => {
    const { target, detail, clientX, clientY } = event;
    const control = target instanceof Element ? target.closest(CONTROLS) : null;
    const button = control?.matches(MARK_BUTTONS) ? control : null;
    // detail 0: teclado e leitor de tela, que não erram de linha.
    if (detail === 0 || control !== button || !touches.strays(button, clientX, clientY)) {
      setDropped(null);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setDropped({ low: clientY > window.innerHeight / 2 });
  };

  // Celular: dados da aula, a chamada e, no fim, o destaque (o topo da tela fica para os alunos).
  // Computador largo: dados da aula e destaque à esquerda; a chamada à direita, nas duas linhas.
  return (
    <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-8 xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
      {aside ? (
        <div className="grid min-w-0 gap-3 sm:gap-4 lg:col-start-1 lg:row-start-1">{aside}</div>
      ) : null}

      <div
        className="grid min-w-0 gap-4 sm:gap-6 lg:col-start-2 lg:row-span-2 lg:row-start-1"
        onClickCapture={dropStrayTap}
        onPointerDownCapture={pressTouch}
        onKeyDownCapture={noteTouch}
        onWheelCapture={noteTouch}
        onTouchStartCapture={holdTouch}
        onTouchEndCapture={holdTouch}
        onTouchCancelCapture={holdTouch}
      >
        {/* No topo, logo depois do aviso de que a aula foi cancelada; reaberta, o resultado entra
            no lugar do botão. */}
        {cancelled && canReopen ? (
          <ReopenSessionControl action={reopen.action} state={reopen.state} disabled={locked} />
        ) : null}
        {status === "open" && reopen.state.status === "success" ? (
          <ResultMessage state={reopen.state} />
        ) : null}

        {/* Aula cancelada não aconteceu: sem contagens nem "Sem marcação", só a lista. */}
        {cancelled ? null : <RollCountsBar counts={counts} />}

        <LostMarks marks={state.lost} onDismiss={dismissLost} />

        {notices ? (
          <RollFailureSummary
            failures={notices}
            canEdit={canEdit}
            disabled={locked}
            signInHref={`/login?next=${encodeURIComponent(rollPath(slug, sessionId))}`}
            retryAll={retryStatus("all")}
            onRetry={retry}
          />
        ) : null}

        <section aria-labelledby="roll-main-title" className="grid min-w-0 gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="roll-main-title"
              tabIndex={-1}
              className={cn(
                "text-xl font-extrabold tracking-[-0.02em]",
                compactTitle && "max-sm:sr-only",
              )}
            >
              Alunos da turma{cancelled ? ` (${mainRows.length})` : null}
            </h2>
            {canEdit && mainRows.length > 0 ? (
              // O lugar do botão fica reservado: quando não sobra ninguém sem marcação, entra um
              // aviso da mesma altura, e a lista não sobe no meio dos toques.
              unmarked.length > 0 ? (
                <Button
                  type="button"
                  className="h-12 w-full px-4 sm:w-auto"
                  data-marks
                  disabled={locked}
                  onClick={markAllPresent}
                >
                  <CheckCheck aria-hidden />
                  {someMainMarked(state)
                    ? "Marcar restantes como presentes"
                    : "Marcar todos presentes"}
                </Button>
              ) : (
                <MarkAllDone ref={markAllDoneRef} counts={mainSaveCounts(state)} />
              )
            ) : mayEdit ? (
              <ReadOnlyNotice />
            ) : null}
          </div>
          {mainRows.length === 0 ? (
            <div className="bg-card shadow-card ring-foreground/[0.06] rounded-(--radius-card) p-6 text-center ring-1">
              <p className="font-semibold">Nenhum aluno matriculado nesta turma na data da aula.</p>
              {canEdit ? (
                <p className="text-muted-foreground mt-1 text-sm">
                  Quem treinou sem matrícula entra como avulso, logo abaixo.
                </p>
              ) : null}
              {enrollHref && !readOnly ? (
                <Button asChild variant="outline" className="mt-4 h-11">
                  <Link href={enrollHref}>Matricular alunos na turma</Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="bg-card shadow-card ring-foreground/[0.06] divide-border/70 min-w-0 divide-y overflow-hidden rounded-(--radius-card) ring-1">
              {rowList(mainRows)}
            </ul>
          )}
        </section>

        {onLeaveRows.length > 0 ? (
          <OnLeaveGroup
            count={onLeaveRows.length}
            failed={onLeaveFailed}
            hasReturned={onLeaveRows.some((row) => row.studentStatus !== "on_leave")}
          >
            {rowList(onLeaveRows)}
          </OnLeaveGroup>
        ) : null}

        {dropInRows.length > 0 || canEdit ? (
          <section aria-labelledby="roll-dropins-title" className="grid min-w-0 gap-3">
            <div>
              <h2
                id="roll-dropins-title"
                tabIndex={-1}
                className="text-xl font-extrabold tracking-[-0.02em]"
              >
                Avulsos
              </h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Quem treinou sem matrícula na turma. Só entra como presente.
              </p>
            </div>
            {dropInRows.length > 0 ? (
              <ul className="bg-card shadow-card ring-foreground/[0.06] divide-border/70 min-w-0 divide-y overflow-hidden rounded-(--radius-card) ring-1">
                {rowList(dropInRows)}
              </ul>
            ) : null}
            {canEdit ? (
              <RollDropInSearch
                slug={slug}
                sessionId={sessionId}
                exclude={new Set(Object.keys(state.rows))}
                disabled={locked}
                registerHref={registerHref}
                onAdd={addDropIn}
              />
            ) : null}
          </section>
        ) : null}

        {otherRows.length > 0 ? (
          <section aria-labelledby="roll-others-title" className="grid min-w-0 gap-3">
            <div>
              <h2
                id="roll-others-title"
                tabIndex={-1}
                className="text-xl font-extrabold tracking-[-0.02em]"
              >
                Saíram da lista ({otherRows.length})
              </h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Foram marcados nesta aula e depois arquivados, inativados ou cancelados. A marcação
                continua valendo na frequência.
              </p>
            </div>
            <ul className="bg-card shadow-card ring-foreground/[0.06] divide-border/70 min-w-0 divide-y overflow-hidden rounded-(--radius-card) ring-1">
              {rowList(otherRows)}
            </ul>
          </section>
        ) : null}

        {readOnly ? null : notice}

        {showFooter ? (
          <section
            aria-labelledby="roll-footer-title"
            className="border-border/70 grid gap-4 border-t pt-6"
          >
            <h2 id="roll-footer-title" className="sr-only">
              Ações da aula
            </h2>
            {closeResult ? <ResultMessage state={close.state} /> : null}
            {/* Fechou com marcação parada: quem treinou pode ter levado falta, e o resultado não fica só no verde. */}
            {closeResult && failures && !failures.over ? (
              <UnsavedText>{closeFailureText(failures)}</UnsavedText>
            ) : null}
            {cancelResult || cancelRefused ? <ResultMessage state={cancelState} /> : null}
            {canClose && !closeResult ? (
              <CloseRollControl
                question={closeQuestion}
                action={close.action}
                state={close.state}
                disabled={locked}
                saving={savingToClose || sync.pending > 0}
                failures={failures && !failures.over ? failures : null}
                waitingText={waitingSignalText(state)}
                listSize={mainRows.length}
                unmarked={counts.unmarked}
                hasOnLeave={onLeaveRows.length > 0}
                endsAt={endsAt}
                endTime={endTime}
                onOpen={openClosing}
                onConfirm={needsReading(state) ? saveToClose : null}
              />
            ) : null}
            {cleared ? <ClearStatusLine ref={clearStatusRef} status={cleared} /> : null}
            {clearable > 0 ? (
              <ClearMarksControl
                count={clearable}
                closed={status === "closed"}
                blocksCancel={canCancel && !showCancel}
                disabled={locked}
                onConfirm={clearMarks}
              />
            ) : null}
            {showCancel ? (
              <CancelSessionControl action={cancel.action} state={cancelState} disabled={locked} />
            ) : null}
          </section>
        ) : null}
      </div>

      {highlight ? (
        <HighlightCard
          eyebrow={highlight.eyebrow}
          title={highlight.title}
          description={highlight.description}
          beltinho={{ pose: highlight.pose, decorative: true }}
          tone={highlight.tone}
          // Fica na coluna estreita da agenda no computador.
          size="compact"
          className="lg:col-start-1 lg:row-start-2 lg:self-start"
        />
      ) : null}

      {dropped ? <TapAgain atTop={dropped.low} /> : null}

      <p role="status" className="sr-only">
        {announcement.text}
        {announcement.version % 2 === 1 ? "\u00a0" : null}
      </p>
    </div>
  );
}

/**
 * "Afastados (2)", recolhido: aluno afastado não leva falta, e a lista principal aparece primeiro.
 * Com marcação que não foi salva, o título diz quantas, e o grupo abre sozinho (inclusive ao
 * voltar para a chamada): a falha e o "Tentar de novo" nunca ficam escondidos. Depois disso, quem
 * abre e fecha é a pessoa.
 */
function OnLeaveGroup({
  count,
  failed,
  hasReturned,
  children,
}: {
  count: number;
  failed: number;
  /** Há quem treina hoje, mas não treinava no dia da aula (roll.ts, inMainRoll). */
  hasReturned: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const hasFailure = failed > 0;
  useLayoutEffect(() => {
    const group = ref.current;
    if (hasFailure && group && !group.open) group.open = true;
  }, [hasFailure]);
  return (
    <details
      ref={ref}
      className="group bg-card shadow-card ring-foreground/[0.06] min-w-0 overflow-hidden rounded-(--radius-card) ring-1"
    >
      {/* Sem o marcador padrão (some com display flex em alguns navegadores): a seta mostra que abre. */}
      <summary
        id="roll-onleave-title"
        className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-bold sm:px-5 [&::-webkit-details-marker]:hidden"
      >
        {/* No celular, a contagem de falhas desce para a linha de baixo; a seta fica à direita. */}
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span>Afastados ({count})</span>
          {hasFailure ? (
            <span className="text-destructive inline-flex items-center gap-1.5 text-sm">
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              {unsavedCountText(failed)}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className="text-muted-foreground ease-brand size-5 shrink-0 transition-transform duration-220 group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <p className="text-muted-foreground border-border/70 border-t px-4 pt-3 text-sm sm:px-5">
        Aluno afastado não leva falta ao fechar a chamada.
        {hasReturned ? " Quem só voltou a treinar depois desta aula também fica aqui." : null}
      </p>
      <ul className="divide-border/70 divide-y">{children}</ul>
    </details>
  );
}

/**
 * Resultado de "Fechar chamada", "Cancelar aula" ou "Reabrir aula"; recebe o foco (o botão sumiu).
 * O erro aparece no formulário de cada um (useFormError); aqui, só o de um formulário que saiu da
 * tela junto com a recusa.
 */
function ResultMessage({ state }: { state: ActionState<unknown> }) {
  const ref = useRef<HTMLDivElement>(null);
  const { status } = state;
  useEffect(() => {
    if (status !== "idle") focusReply(ref.current);
  }, [status]);
  if (status === "idle") return null;
  return (
    <div ref={ref} tabIndex={-1} className="rounded-lg">
      <FormMessage state={state} />
    </div>
  );
}

/** "Voltar" de um passo de confirmação: parado enquanto o envio está no ar. */
function BackButton({
  onClick,
  buttonRef,
  describedBy,
}: {
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  /** A pergunta, quando é este botão que recebe o foco porque o de confirmar está parado. */
  describedBy?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      ref={buttonRef}
      type="button"
      variant="ghost"
      className="h-11 px-4"
      aria-describedby={describedBy}
      disabled={pending}
      onClick={onClick}
    >
      Voltar
    </Button>
  );
}

/** O que não foi salvo, na confirmação de fechar e junto do resultado dela. */
function UnsavedText({ ref, children }: { ref?: Ref<HTMLParagraphElement>; children: ReactNode }) {
  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="text-destructive flex items-start gap-1.5 rounded-lg text-sm"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

function CloseRollControl({
  question,
  action,
  state,
  disabled,
  saving,
  failures,
  waitingText,
  listSize,
  unmarked,
  hasOnLeave,
  endsAt,
  endTime,
  onOpen,
  onConfirm,
}: {
  /** Quem deu a aula, quando quem fecha é outro professor. */
  question: ReactNode;
  action: (formData: FormData) => void;
  /** Resultado do último envio: o erro aparece no formulário (o sucesso, no rodapé). */
  state: ActionState<{ absences: number }>;
  disabled: boolean;
  /** Há marcação a caminho, ou a tela ainda vai mandar as que ficaram paradas. */
  saving: boolean;
  /** O que não foi salvo (closeFailureText; null: nada falhou). */
  failures: Parameters<typeof closeFailureText>[0] | null;
  /** As marcações que saem sozinhas quando o sinal voltar (waitingSignalText; vazio: nenhuma). */
  waitingText: string;
  /** Alunos da lista principal (0: ninguém leva falta). */
  listSize: number;
  unmarked: number;
  hasOnLeave: boolean;
  /** Fim da aula (instante ISO) e a hora dele no fuso da academia. */
  endsAt: string;
  endTime: string;
  /** "Fechar chamada" tocado: a confirmação abre, e o que ficou parado sai antes. */
  onOpen: () => void;
  /**
   * "Confirmar e fechar" com marcação parada: tenta salvá-la antes, e devolve por que não dá para fechar
   * (null: dá). Sem nenhuma parada, é null, e fecha direto.
   */
  onConfirm: (() => Promise<CloseHeld | null>) | null;
}) {
  const [confirming, setConfirming] = useState(false);
  // A aula ainda não tinha terminado quando a pessoa tocou em "Fechar chamada" (só aviso).
  const [early, setEarly] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);
  /** A tela já tentou salvar o que estava parado: este envio fecha a chamada. */
  const ready = useRef(false);
  /** O último "Confirmar e fechar" ficou na confirmação. */
  const [held, setHeld] = useState<{ why: CloseHeld } | null>(null);
  const descriptionId = useId();
  const { message, dismiss } = useFormError(state);
  const swap = useTeacherSwap();
  const swapping = useRef(false);
  useEffect(() => {
    swapping.current = swap.pending;
  }, [swap.pending]);

  // O botão parou enquanto a tela salvava, e perdeu o foco: ele vai para o que ainda falta.
  useEffect(() => {
    if (held) focusReply(failureRef.current);
  }, [held]);

  async function confirm(event: SyntheticEvent<HTMLFormElement>) {
    const closes = ready.current || !onConfirm;
    ready.current = false;
    if (closes) return;
    event.preventDefault();
    const form = event.currentTarget;
    const why = await onConfirm();
    // A resposta pode vir antes de o navegador terminar este envio, e ele ignoraria o seguinte, calado: o botão
    // parecia morto, e o próximo toque fechava sem tentar salvar.
    await new Promise((resolve) => setTimeout(resolve));
    // "Voltar" no meio: a confirmação saiu da tela, e nada é fechado. Nem com a troca de professor pedida no meio.
    if (!form.isConnected || swapping.current) return;
    if (why) {
      setHeld({ why });
      return;
    }
    ready.current = true;
    form.requestSubmit();
    ready.current = false;
  }

  function open() {
    const beforeEnd = msUntil(endsAt) > 0;
    flushSync(() => {
      setEarly(beforeEnd);
      setHeld(null);
      setConfirming(true);
      onOpen();
    });
    const confirm = confirmRef.current;
    (confirm && !confirm.disabled ? confirm : backRef.current)?.focus();
  }

  function back() {
    flushSync(() => {
      setConfirming(false);
      dismiss();
    });
    triggerRef.current?.focus();
  }

  // Só enquanto ainda falta: o que ficou parado pode ter saído sozinho com a confirmação aberta.
  const why = onConfirm ? (held?.why ?? null) : null;
  const unsavedText = failures ? closeFailureText(failures, why) : closeHeldText(why);
  if (!confirming) {
    return (
      <div className="grid gap-3">
        {waitingText ? (
          <p className="flex items-start gap-1.5 text-sm">
            <Clock className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
            {waitingText}
          </p>
        ) : null}
        <Button
          ref={triggerRef}
          type="button"
          variant="action"
          className="w-full sm:w-fit"
          disabled={disabled}
          onClick={open}
        >
          Fechar chamada
          <ClipboardCheck aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <form
      action={action}
      onSubmit={confirm}
      className="bg-card shadow-card ring-foreground/[0.06] grid gap-4 rounded-(--radius-card) p-5 ring-1"
    >
      {message}
      <div id={descriptionId} className="grid gap-1 text-sm">
        {unmarked > 0 ? (
          <p className="font-semibold">Quem ficou sem marcação vai ficar com falta.</p>
        ) : null}
        <p>
          {closeListText(listSize, unmarked)}
          {hasOnLeave ? " Quem está afastado não leva falta." : null}
        </p>
        {early ? (
          <p className="flex items-start gap-1.5">
            <Clock className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
            {sessionNotEndedText(endTime)}
          </p>
        ) : null}
        {/* Falado: com o botão de confirmar parado, o foco está em "Voltar", e isto muda sem ninguém tocar. */}
        <div role="status">
          {saving ? (
            <p className="text-muted-foreground flex items-start gap-1.5">
              <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
              Salvando as últimas marcações. Já dá para fechar quando terminar.
            </p>
          ) : swap.pending ? (
            <p className="text-muted-foreground flex items-start gap-1.5">
              <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
              Trocando o professor da aula. Já dá para fechar quando terminar.
            </p>
          ) : unsavedText ? (
            <UnsavedText ref={failureRef}>{unsavedText}</UnsavedText>
          ) : null}
        </div>
      </div>
      {!saving && asksToSignIn(why) ? <SignInAgain /> : null}
      <TeacherSwapContext value={swap}>{question}</TeacherSwapContext>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          ref={confirmRef}
          pendingLabel="Fechando…"
          aria-describedby={descriptionId}
          disabled={saving || swap.pending || disabled}
        >
          <ClipboardCheck aria-hidden />
          Confirmar e fechar
        </SubmitButton>
        <BackButton buttonRef={backRef} describedBy={descriptionId} onClick={back} />
      </div>
    </form>
  );
}

/**
 * "Desfazer marcações": apaga todas as marcações da aula, para quem fez a chamada na aula errada
 * (tocar de novo na mesma marcação não desmarca). Enquanto houver marcação, diz também por que
 * "Cancelar aula" não aparece.
 */
function ClearMarksControl({
  count,
  closed,
  blocksCancel,
  disabled,
  onConfirm,
}: {
  count: number;
  /** A chamada já foi fechada (e continua fechada depois de desfazer). */
  closed: boolean;
  /** Só falta desfazer as marcações para "Cancelar aula" aparecer. */
  blocksCancel: boolean;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();

  function open() {
    flushSync(() => setConfirming(true));
    confirmRef.current?.focus();
  }

  function back() {
    flushSync(() => setConfirming(false));
    triggerRef.current?.focus();
  }

  if (!confirming) {
    return (
      <div className="grid gap-2">
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 w-fit px-4"
          disabled={disabled}
          onClick={open}
        >
          <Undo2 aria-hidden />
          Desfazer marcações
        </Button>
        {blocksCancel ? (
          <p className="text-muted-foreground text-sm">
            Só dá para cancelar a aula sem nenhuma marcação. Para cancelar, desfaça as marcações
            antes.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="bg-card shadow-card ring-foreground/[0.06] grid gap-4 rounded-(--radius-card) p-5 ring-1">
      <div id={descriptionId} className="grid gap-1 text-sm">
        <p className="font-semibold">{clearMarksText(count)}</p>
        <p>
          {closed
            ? "A chamada continua fechada, e quem ficar sem marcação não leva falta."
            : "A aula continua aberta: dá para marcar de novo ou cancelar a aula."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          ref={confirmRef}
          type="button"
          variant="destructive"
          className="h-11 rounded-full px-5"
          aria-describedby={descriptionId}
          disabled={disabled}
          onClick={onConfirm}
        >
          <Undo2 aria-hidden />
          Confirmar e desfazer
        </Button>
        <BackButton onClick={back} />
      </div>
    </div>
  );
}

/** O andamento de "Desfazer marcações", no lugar do botão que saiu da tela: recebe o foco dele. */
function ClearStatusLine({ ref, status }: { ref: Ref<HTMLParagraphElement>; status: ClearStatus }) {
  const { kind, text } = status;
  const Icon = kind === "pending" ? LoaderCircle : kind === "failed" ? CircleAlert : CircleCheck;
  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="flex items-start gap-1.5 rounded-lg text-sm font-semibold"
    >
      <Icon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          kind === "pending" && "text-muted-foreground animate-spin",
          kind === "failed" && "text-destructive",
          kind === "done" && "text-success",
        )}
        aria-hidden
      />
      {text}
    </p>
  );
}

/** "Reabrir aula", na aula cancelada: ela volta a ficar aberta, sem marcação e sem o motivo. */
function ReopenSessionControl({
  action,
  state,
  disabled,
}: {
  action: (formData: FormData) => void;
  state: ActionState<undefined>;
  disabled: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  const { message, dismiss } = useFormError(state);
  const readOnly = useAcademyReadOnly();

  function open() {
    flushSync(() => setConfirming(true));
    confirmRef.current?.focus();
  }

  function back() {
    flushSync(() => {
      setConfirming(false);
      dismiss();
    });
    triggerRef.current?.focus();
  }

  if (readOnly) return <ReadOnlyNotice />;
  if (!confirming) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-11 w-fit px-4"
        disabled={disabled}
        onClick={open}
      >
        <RotateCcw aria-hidden />
        Reabrir aula
      </Button>
    );
  }

  return (
    <form
      action={action}
      className="bg-card shadow-card ring-foreground/[0.06] grid gap-4 rounded-(--radius-card) p-5 ring-1"
    >
      {message}
      <p id={descriptionId} className="text-sm">
        A aula volta a ficar aberta, para você fazer a chamada. O motivo do cancelamento sai dela.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          ref={confirmRef}
          pendingLabel="Reabrindo…"
          aria-describedby={descriptionId}
          disabled={disabled}
        >
          <RotateCcw aria-hidden />
          Confirmar e reabrir
        </SubmitButton>
        <BackButton onClick={back} />
      </div>
    </form>
  );
}

function CancelSessionControl({
  action,
  state,
  disabled,
}: {
  action: (formData: FormData) => void;
  state: ActionState<undefined>;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  // Motivo recusado pelo servidor: o foco vai para o campo; outro erro, para a mensagem.
  const focusReason = useCallback(
    () => (state.fieldErrors?.reason?.length ? reasonRef.current : null),
    [state],
  );
  const { error, message, dismiss } = useFormError(state, focusReason);

  function show() {
    flushSync(() => setOpen(true));
    reasonRef.current?.focus();
  }

  function hide() {
    flushSync(() => {
      setOpen(false);
      dismiss();
    });
    triggerRef.current?.focus();
  }

  if (!open) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-11 w-fit px-4"
        disabled={disabled}
        onClick={show}
      >
        <Ban aria-hidden />
        Cancelar aula
      </Button>
    );
  }

  return (
    <form
      action={action}
      noValidate
      className="bg-card shadow-card ring-foreground/[0.06] grid gap-4 rounded-(--radius-card) p-5 ring-1"
    >
      {message}
      <p className="text-sm">
        Para quando a aula não aconteceu (feriado, chuva forte). Aula cancelada não conta na
        frequência e não recebe chamada.
      </p>
      <p className="text-muted-foreground text-sm">
        Cancelou por engano? Dá para reabrir a aula nesta tela, no mesmo prazo de corrigir a
        chamada.
      </p>
      <TextareaField
        ref={reasonRef}
        id="cancel-reason"
        name="reason"
        label="Motivo do cancelamento"
        hint={`De ${CLASS_LIMITS.cancelReasonMin} a ${CLASS_LIMITS.cancelReasonMax} caracteres.`}
        rows={2}
        maxLength={CLASS_LIMITS.cancelReasonMax}
        required
        defaultValue={error?.values?.reason ?? ""}
        errors={error?.fieldErrors?.reason}
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="destructive" pendingLabel="Cancelando…" disabled={disabled}>
          <Ban aria-hidden />
          Confirmar cancelamento
        </SubmitButton>
        <BackButton onClick={hide} />
      </div>
    </form>
  );
}
