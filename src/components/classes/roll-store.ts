import {
  checkQueued,
  createRollSender,
  type Denial,
  failedRows,
  type LostMark,
  type OutboxEntry,
  type QueueReading,
  type RollEvent,
  retryEntry,
  ROLL_FRESH_MS,
  type RollGroupsInput,
  rollReducer,
  type RollSender,
  type RollState,
  rollSync,
  rowsToResend,
  SUSPENDED_CODE,
  tapIsRecent,
  UNANSWERED,
  unsavedText,
} from "@/components/classes/roll-state";
import {
  browserStorage,
  loadQueue,
  newTabId,
  newTap,
  nextSeq,
  type PersistedMark,
  purgeOtherUsers,
  readTab,
  type RollStorage,
  savedQueues,
  saveQueue,
  type TabRecord,
  writeTab,
} from "@/components/classes/roll-tab";
import type { AttendanceStatus } from "@/lib/classes/domain";
import { formatTimeRange } from "@/lib/classes/format";
import { rollPath } from "@/lib/classes/paths";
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
// Cada marcação vai com o id da aba e um seq que só cresce (roll-tab.ts): o banco ignora a marcação
// mais velha da mesma aba que chegar depois. As marcações sem confirmação (a caminho ou sem
// resposta) ficam também no sessionStorage da aba, cada uma com o que o banco tinha do aluno no
// toque: ao recarregar a página na mesma aba, elas voltam às linhas quando a chamada abre, e as dos
// alunos que ninguém mudou saem de novo (com o mesmo seq) assim que a tela lê o banco. Até lá, o aviso
// do layout diz de qual chamada elas são (sem conexão, o Next troca o link por uma navegação que
// recarrega a aba). Com a aula cancelada, elas saem da fila: o banco não as aceita, e a aula pode ser
// reaberta. As recusas do banco e o resto do estado são da memória da página: recarregar ou fechar
// perde isso, e por isso o navegador pergunta antes,
// em qualquer página (beforeunload: unsaved-rolls-guard.tsx, no layout raiz). Um link para fora da
// academia também pergunta (unsaved-rolls-notice.tsx): lá o aviso não aparece. "Sair" recarrega a
// página (POST /auth/sign-out), então a memória não passa para quem entra depois na mesma aba; e
// cada chamada guarda o usuário que a fez: o aviso só mostra as do usuário da página, abrir a
// chamada como outro usuário descarta o que estava guardado (inclusive a fila, na memória e no
// sessionStorage), o id de aba é outro para cada usuário, e o servidor recusa a marcação enviada
// com a sessão de outro usuário (recordAttendance) ou com o id de aba de outra conta
// (record_attendance). Só o navegador escreve aqui (efeitos e eventos); no servidor o módulo
// existe, mas nunca guarda nada (seria compartilhado entre requisições).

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
  /** A marcação que não foi salva; null é "Remover avulso" ou, com `undo`, "Desfazer marcações". */
  status: AttendanceStatus | null;
  /** Sem resposta do banco: pode ter sido gravada ("sem confirmação", e não "não foi salva"). */
  unsure: boolean;
  /** Marcação desfeita de quem é da turma (sem isto, `status` null é a remoção de um avulso). */
  undo?: true;
};

/** Chamada que saiu da tela com gravação a caminho ou que falhou. */
export type LeftRoll = {
  sessionId: string;
  label: RollLabel;
  /** Marcações ainda a caminho do banco. */
  saving: number;
  /** Marcações que não foram salvas, na ordem da chamada. */
  failed: UnsavedMark[];
  /**
   * A página recarregou, e a chamada ainda não abriu de novo: quantas marcações sem confirmação
   * ficaram guardadas na aba (só a contagem; elas saem de novo quando a chamada abrir).
   */
  stored?: number;
};

/** Marcação como vai ao servidor: com o id da aba e o seq dela. */
export type SentMark = {
  studentId: string;
  status: AttendanceStatus | null;
  tabId: string;
  seq: number;
};

/** Envio de uma parte da fila ao servidor (postMarks da aula: roll-send.ts). `signal`: o corte. */
export type RollSend = (
  entries: SentMark[],
  signal: AbortSignal,
) => Promise<RecordAttendanceResult>;

/**
 * Lê a chamada no banco, com o relógio da aba `tabId`, para a fila decidir o que sai (createRollStore: check).
 * Um texto: o servidor negou a leitura. Sem resposta: rejeita. Quem passa a função dá um corte a ela.
 */
export type RollRead = (tabId: string) => Promise<QueueReading | Denial>;

/** Maior seq que o banco já aplicou desta aba na aula (readTabClock); null: não deu. */
export type RollTabClock = (tabId: string) => Promise<number | null>;

/**
 * A leitura sem resposta que passou disto (ms) atravessou o aparelho dormindo, porque ela é cortada bem antes
 * (ROLL_REFRESH_TIMEOUT_MS): a internet pode ter voltado, e a fila lê de novo.
 */
const READING_MAX_MS = 15_000;

export type RollStore = {
  subscribe(listener: () => void): () => void;
  /**
   * Estado da chamada da aula enquanto ela está na tela ou tem gravação a caminho ou falha; senão
   * null (a página mostra o próprio retrato até a chamada abrir).
   */
  getState(sessionId: string): RollState | null;
  /**
   * Chamadas fora da tela com gravação a caminho ou falha, também as que a página perdeu ao
   * recarregar (`stored`). Mesmo array enquanto nada muda.
   */
  getLeftRolls(): readonly LeftRoll[];
  /**
   * Alguma chamada da aba (na tela ou fora dela, de qualquer academia) tem gravação a caminho,
   * falha ou marcação guardada: recarregar ou fechar a aba perderia isso.
   */
  hasUnsaved(): boolean;
  /** Chamadas da aba com gravação a caminho, falha ou marcação guardada, na tela ou fora dela. */
  unsavedRolls(): UnsavedRoll[];
  /** Há uma chamada na tela? */
  onScreen(): boolean;
  /**
   * A chamada da aula montou. Na primeira visita, o estado começa em `initial` (o mesmo objeto que
   * a tela já mostra). Numa visita seguinte do mesmo usuário, o estado guardado se reconstrói sobre
   * `groups`, o retrato da página que montou, feito no instante `renderedAt` do servidor
   * ("restore"; `cancelled`: a aula está cancelada nele), e a fila é a mesma (`send` fica de fora:
   * as respostas antigas ainda chegam). Guardado por outro usuário: descartado, com a fila, e a
   * chamada começa em `initial`. Sem nada na memória (primeira visita, ou a página recarregou), as
   * marcações sem confirmação guardadas na aba por este usuário voltam às linhas e esperam a primeira
   * leitura da tela (resume). Na aula cancelada, que não aceita
   * marcação, a fila é descartada. `closed`: a chamada está fechada no retrato. `canSend`: esta tela
   * pode gravar (ausente: pode). `changedAt`: a última mudança da aula. `read` lê a chamada antes de sair a
   * marcação que esperou na fila ou que veio de "Marcar todos presentes". `tabClock` (opcional) lê o
   * relógio da aba no banco, e o seq das marcações novas fica acima dele.
   */
  open(
    sessionId: string,
    options: {
      label: RollLabel;
      initial: RollState;
      groups: RollGroupsInput;
      renderedAt: number;
      cancelled?: boolean;
      closed?: boolean;
      canSend?: boolean;
      changedAt?: string;
      send: RollSend;
      read: RollRead;
      tabClock?: RollTabClock;
    },
  ): void;
  /** A chamada saiu da tela. A fila continua; o que falhar daqui em diante vai para o aviso. */
  close(sessionId: string): void;
  /** Aplica um evento ao estado da aula (com a chamada na tela ou fora dela). */
  dispatch(sessionId: string, event: RollEvent): void;
  /** Próximo número de requisição, crescente na aba inteira. */
  nextRequest(): number;
  /** Id de aba com que as marcações da aula saem; null: a aba não guarda essa chamada. */
  tabId(sessionId: string): string | null;
  /**
   * Põe marcações na fila de envio da aula (ver createRollSender). Sem `seq`, a marcação é nova e
   * ganha o próximo seq da aba; com `seq`, é a mesma marcação de novo ("Tentar de novo").
   */
  send(sessionId: string, entries: readonly OutboxEntry[]): void;
  /**
   * Depois de uma leitura que deu certo ("rebase"), manda de novo as marcações paradas que podem sair
   * sem ninguém tocar (rowsToResend), num envio só. Devolve quantas saíram.
   */
  resend(sessionId: string): number;
  /** Termina quando a fila da aula esvazia (na hora, se não há nada nela). */
  idle(sessionId: string): Promise<void>;
  /**
   * "Sair" confirmado: o que ainda não saiu não sai mais, e nada volta a ser guardado na aba (a
   * resposta de uma marcação no ar regravaria a fila, com o nome dos avulsos, depois de apagada).
   * Quem apaga o que já está guardado é o "Sair" (clearRollStorage). Se a saída não acontecer,
   * abrir uma chamada volta a guardar.
   */
  discardAll(): void;
};

type Session = {
  label: RollLabel;
  state: RollState;
  sender: RollSender;
  /** A chamada da aula está na tela. */
  mounted: boolean;
  /** Id da aba do usuário da chamada (o mesmo em todas as chamadas dele nesta aba). */
  tabId: string;
  /** A leitura para a fila, da última tela que abriu a chamada: continua valendo fora dela. */
  read: RollRead;
  /**
   * Marcações sem confirmação, por aluno: a caminho ou sem resposta (guardadas no sessionStorage
   * para recarregar). Saem com a gravação confirmada ou a recusa do banco.
   */
  pending: Map<string, PersistedMark>;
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
      ...(row.failure?.status === null && row.group !== "dropIns" ? { undo: true as const } : {}),
    })),
  };
}

/** A marcação guardada desta entrada (nada, quando a aba já guarda uma mais nova do aluno). */
function markOf(session: Session, entry: OutboxEntry): PersistedMark | undefined {
  const mark = session.pending.get(entry.studentId);
  return mark?.seq === entry.seq ? mark : undefined;
}

/**
 * O resultado encerra a marcação: ela sai da fila guardada. Só a gravação confirmada ou a recusa
 * do banco (com a chave do erro) dizem o que aconteceu; sem resposta, ela pode ou não ter sido
 * gravada, e continua guardada: recarregar a página manda de novo (o mesmo seq não muda nada se a
 * primeira chegou). A academia suspensa não diz nada da marcação: ela fica guardada até a academia voltar.
 */
function settlesMark(result: RecordAttendanceResult): boolean {
  return result.ok || (result.code !== undefined && result.code !== SUSPENDED_CODE);
}

/**
 * Cria a memória de chamadas de uma aba. `browserOnly` (a instância do app): abrir uma chamada
 * fora do navegador é um erro, porque no servidor este módulo é compartilhado entre requisições.
 * `sendTimeoutMs`: quando cada requisição é cortada (createRollSender; os testes encurtam).
 * `storage`: onde ficam o id e o seq da aba e a fila a caminho (o sessionStorage da aba; null: só
 * na memória). `now`: relógio do aparelho em ms (o seq novo fica no mínimo nele, ver nextSeq; e é ele que
 * diz quanto cada marcação esperou na fila).
 */
export function createRollStore(
  options: {
    browserOnly?: boolean;
    sendTimeoutMs?: number;
    storage?: () => RollStorage | null;
    now?: () => number;
  } = {},
): RollStore {
  const sessions = new Map<string, Session>();
  const listeners = new Set<() => void>();
  /** Id e último seq da aba de cada usuário (espelho do que está guardado). */
  const tabs = new Map<string, TabRecord>();
  const now = options.now ?? Date.now;
  let lastRequest = 0;
  let leftRolls: readonly LeftRoll[] = NO_LEFT_ROLLS;
  // A primeira leitura olha também o que a página anterior desta aba deixou guardado.
  let leftStale = true;

  let resolvedStorage: RollStorage | null | undefined;
  /** A pessoa saiu (discardAll): a aba não lê nem guarda mais nada. */
  let discarded = false;
  /** O armazenamento da aba, procurado uma vez só (no navegador, no primeiro uso). */
  function storage(): RollStorage | null {
    if (discarded) return null;
    if (resolvedStorage === undefined) resolvedStorage = options.storage?.() ?? null;
    return resolvedStorage;
  }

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
    // Com a lista parada, a de um retrato que esperava entra: é outro retrato para a fila também.
    if (event.type === "rebase" || event.type === "releasePlaces") settleQueue(sessionId, session);
    emit(!session.mounted);
  }

  /** Chamadas fora da tela que o aviso mostra: as da memória e as filas de antes de recarregar. */
  function getLeftRolls(): readonly LeftRoll[] {
    if (!leftStale) return leftRolls;
    const left = [...sessions]
      .filter(([, session]) => !session.mounted && hasUnsaved(session.state))
      .map(([sessionId, session]) => leftRoll(sessionId, session));
    for (const { userId, sessionId, label, marks } of savedQueues(storage(), now())) {
      // Com a chamada na memória, é ela que sabe o que falta.
      if (sessions.has(sessionId)) continue;
      const href = rollPath(label.slug, sessionId);
      left.push({
        sessionId,
        label: { userId, href, ...label },
        saving: 0,
        failed: [],
        stored: marks,
      });
    }
    leftRolls = left.length > 0 ? left : NO_LEFT_ROLLS;
    leftStale = false;
    return leftRolls;
  }

  const storedRolls = () => getLeftRolls().filter((roll) => roll.stored !== undefined);

  /** A aba do usuário: a guardada (sobrevive a recarregar), ou uma nova. */
  function tabOf(userId: string): TabRecord {
    let tab = tabs.get(userId);
    if (!tab) {
      tab = readTab(storage(), userId) ?? { tabId: newTabId(), seq: 0 };
      tabs.set(userId, tab);
      writeTab(storage(), userId, tab);
    }
    return tab;
  }

  /** Seq da próxima marcação nova do usuário nesta aba (guardado antes de sair). */
  function takeSeq(userId: string): number {
    const tab = tabOf(userId);
    tab.seq = nextSeq(tab.seq, now());
    writeTab(storage(), userId, tab);
    return tab.seq;
  }

  /** O banco já aplicou `seq` desta aba: as marcações novas ficam acima dele. */
  function raiseSeq(userId: string, tabId: string, seq: number) {
    const tab = tabOf(userId);
    if (tab.tabId !== tabId || tab.seq >= seq) return;
    tab.seq = seq;
    writeTab(storage(), userId, tab);
  }

  function persist(sessionId: string, session: Session) {
    const { userId, slug, title, startTime, endTime } = session.label;
    const label = { slug, title, startTime, endTime };
    saveQueue(storage(), userId, sessionId, [...session.pending.values()], now(), label);
  }

  /**
   * Retrato novo do banco: o que ele resolveu (o banco já tem a marcação, ou o aluno saiu da
   * chamada) sai da fila guardada, para não voltar como "sem confirmação" depois de recarregar. Com
   * a aula cancelada sai tudo, também o que ainda não foi enviado: senão, com a aula reaberta, uma
   * marcação de antes do cancelamento seria gravada sozinha. A requisição que já saiu não tem
   * volta: a resposta dela diz o que aconteceu.
   */
  function settleQueue(sessionId: string, session: Session) {
    if (session.state.cancelled) session.sender.clear();
    for (const studentId of [...session.pending.keys()]) {
      const sync = session.state.rows[studentId]?.sync;
      if (sync !== "pending" && sync !== "failed") session.pending.delete(studentId);
    }
    persist(sessionId, session);
  }

  /**
   * Põe na fila (com o seq de cada marcação) e guarda o que está a caminho. `alone`: ninguém tocou, e a
   * marcação continua com o toque de antes, com mais um envio na conta; senão, o toque é agora, sobre o
   * que a linha sabe do banco.
   */
  function enqueue(
    sessionId: string,
    session: Session,
    entries: readonly OutboxEntry[],
    alone = false,
  ) {
    const out = entries.map((entry): OutboxEntry & { seq: number } =>
      entry.seq === undefined
        ? { ...entry, seq: takeSeq(session.label.userId) }
        : { ...entry, seq: entry.seq, resend: true },
    );
    for (const entry of out) {
      const row = session.state.rows[entry.studentId];
      const last = session.pending.get(entry.studentId);
      const kept = alone && last?.tap ? { ...last.tap, sends: last.tap.sends + 1 } : null;
      session.pending.set(entry.studentId, {
        studentId: entry.studentId,
        status: entry.status,
        seq: entry.seq,
        tap:
          kept ??
          newTap(row?.saved ?? null, last, entry.seq, now(), session.state.changedAt, entry.all),
        // Avulso: o retrato depois de recarregar pode não trazê-lo (a inclusão ainda no ar, ou
        // removido e incluído de novo), e a linha é refeita com estes dados.
        ...(row && row.group === "dropIns"
          ? {
              dropIn: {
                fullName: row.fullName,
                registrationNumber: row.registrationNumber,
                minor: row.minor,
              },
            }
          : {}),
      });
    }
    persist(sessionId, session);
    void session.sender.push(out);
  }

  /**
   * Lê o banco antes de um envio com marcação que esperou na fila ou que veio de "Marcar todos presentes", e
   * devolve as que podem sair (checkQueued). Vale também com a chamada fora da tela. Sem resposta, todas voltam
   * à linha e esperam o sinal, como as outras. Se o servidor nega a leitura, elas saem assim mesmo: ele nega a
   * gravação também, e a recusa diz à pessoa o que fazer. `report`: a resposta de um envio.
   */
  async function check(
    sessionId: string,
    session: Session,
    batch: readonly OutboxEntry[],
    report: (batch: OutboxEntry[], result: RecordAttendanceResult) => void,
  ): Promise<OutboxEntry[]> {
    let reading: QueueReading | Denial | null = null;
    for (let tries = 0; tries < 2; tries += 1) {
      const started = now();
      reading = await session.read(session.tabId).catch(() => null);
      // Enquanto uma resposta lenta volta, outra pessoa pode marcar o aluno: ela já não diz que ninguém mudou. Duas
      // lentas seguidas valem, como nas leituras da tela (watchRoll): senão, com o 3G ruim, nada sairia.
      if (now() - started <= (reading === null ? READING_MAX_MS : ROLL_FRESH_MS)) break;
    }
    if (sessions.get(sessionId) !== session) return [];
    // A que a aba já não guarda foi superada por um toque mais novo, ou a pessoa saiu da conta.
    const live = batch.flatMap((entry) => {
      const tap = markOf(session, entry)?.tap;
      return tap ? [{ ...entry, tap }] : [];
    });
    if (reading === null) {
      if (live.length > 0) report(live, UNANSWERED);
      return [];
    }
    if (typeof reading === "string") {
      // O motivo já: a recusa da gravação nem sempre o diz, e a próxima leitura da tela pode demorar.
      dispatch(sessionId, { type: "denied", reason: reading });
      return live;
    }
    const { send, ask, yielded } = checkQueued(live, reading);
    if (yielded.length > 0) {
      for (const { studentId } of yielded) session.pending.delete(studentId);
      persist(sessionId, session);
      dispatch(sessionId, { type: "yield", entries: yielded });
    }
    if (ask.length > 0) {
      report(
        ask.map((entry) => ({ ...entry, unsent: true })),
        UNANSWERED,
      );
    }
    return send;
  }

  /**
   * Manda de novo, sem ninguém tocar, as marcações paradas que a trava deixa (rowsToResend), com o
   * mesmo seq: se a primeira chegou ao banco, a de agora não muda nada. As de um toque antigo demais
   * passam a esperar a pessoa. O aviso que já está na tela continua até a resposta.
   */
  function resend(sessionId: string, session: Session): number {
    const rows = rowsToResend(session.state);
    const old = rows.filter((row) => !tapIsRecent(row, now()));
    if (old.length > 0) {
      dispatch(sessionId, { type: "holdForTap", studentIds: old.map((row) => row.studentId) });
    }
    const marks = rows.filter((row) => !old.includes(row)).flatMap((row) => retryEntry(row) ?? []);
    if (marks.length === 0) return 0;
    const request = ++lastRequest;
    dispatch(sessionId, {
      type: "request",
      request,
      entries: marks.map(({ studentId, status }) => ({ studentId, status })),
      keepPlace: true,
    });
    enqueue(
      sessionId,
      session,
      marks.map((mark) => ({ ...mark, request })),
      true,
    );
    return marks.length;
  }

  /**
   * A página recarregou (ou a chamada abre pela primeira vez na aba) com marcações deste usuário
   * guardadas sem confirmação: elas voltam às linhas, comparadas com o retrato da página ("recover"). O
   * avulso incluído antes de recarregar (ainda sem confirmação) volta como linha, também com "Remover
   * avulso" pedido: o retrato não traz o avulso cuja inclusão ainda pode chegar ao banco. Uma marcação de
   * quem o retrato não traz e não é um avulso assim fica de fora, e a tela diz isso: o aluno não pode mais
   * ser marcado nesta chamada.
   * Nada sai daqui: a tela lê o banco antes (RollCall). O retrato da página não traz o relógio da aba, e
   * só ele diz se a marcação já tinha chegado. Se tinha, e outra pessoa a desfez depois, o banco ignoraria
   * a de agora, e a linha diria "Salvo" com ele vazio.
   */
  function resume(sessionId: string, session: Session) {
    const request = ++lastRequest;
    const gone: LostMark[] = [];
    for (const mark of loadQueue(storage(), session.label.userId, sessionId, now())) {
      if (!session.state.rows[mark.studentId] && mark.dropIn) {
        dispatch(sessionId, {
          type: "addDropIn",
          request,
          student: { id: mark.studentId, ...mark.dropIn },
        });
      }
      const { studentId, status } = mark;
      if (session.state.rows[studentId]) session.pending.set(studentId, mark);
      else if (status) gone.push({ studentId, fullName: null, status });
    }
    if (session.pending.size + gone.length === 0) return;
    dispatch(sessionId, {
      type: "recover",
      entries: [...session.pending.values()].map((mark) => ({ ...mark, request })),
      gone,
    });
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

    getLeftRolls,

    hasUnsaved() {
      for (const session of sessions.values()) {
        if (hasUnsaved(session.state)) return true;
      }
      return storedRolls().length > 0;
    },

    unsavedRolls() {
      const inMemory = [...sessions.values()].flatMap((session) => {
        const { pending, failed, unsure } = rollSync(session.state);
        return pending + failed > 0
          ? [{ label: session.label, onScreen: session.mounted, pending, failed, unsure }]
          : [];
      });
      const stored = storedRolls().map(({ label, stored: marks = 0 }) => {
        return { label, onScreen: false, pending: 0, failed: marks, unsure: marks };
      });
      return [...inMemory, ...stored];
    },

    onScreen: () => [...sessions.values()].some((session) => session.mounted),

    open(sessionId, { label, initial, groups, send, read, tabClock, ...snapshot }) {
      if (options.browserOnly && typeof window === "undefined") {
        throw new Error("A chamada só guarda estado no navegador.");
      }
      discarded = false;
      // O que outra conta deixou nesta aba (id de aba, filas guardadas) nunca sai com esta.
      purgeOtherUsers(storage(), label.userId);
      for (const userId of tabs.keys()) if (userId !== label.userId) tabs.delete(userId);
      const stored = sessions.get(sessionId);
      let session: Session;
      if (stored && stored.label.userId === label.userId) {
        session = stored;
        stored.label = label;
        stored.read = read;
        stored.mounted = true;
        stored.state = rollReducer(stored.state, { type: "restore", groups, ...snapshot });
      } else {
        // A fila de outro usuário não sai mais: o que já está no ar volta e é ignorado.
        stored?.sender.clear();
        const { tabId } = tabOf(label.userId);
        const created: Session = {
          label,
          state: initial,
          mounted: true,
          tabId,
          read,
          pending: new Map(),
          sender: createRollSender(
            (entries, signal) =>
              send(
                entries.map(({ studentId, status, seq }) => ({
                  studentId,
                  status,
                  tabId,
                  seq: seq ?? takeSeq(label.userId),
                })),
                signal,
              ),
            (sent, result) => {
              if (sessions.get(sessionId) !== created) return;
              // A falha leva o toque que a aba guardou: é com ele que a trava compara a leitura.
              const entries = sent.map((entry) => {
                const tap = markOf(created, entry)?.tap;
                return tap ? { ...entry, tap } : entry;
              });
              if (settlesMark(result)) {
                let changed = false;
                for (const entry of entries) {
                  if (!markOf(created, entry)) continue;
                  created.pending.delete(entry.studentId);
                  changed = true;
                }
                if (changed) persist(sessionId, created);
              }
              dispatch(sessionId, { type: "resolve", entries, result, now: now() });
            },
            undefined,
            undefined,
            options.sendTimeoutMs,
            now,
            (batch, report) => check(sessionId, created, batch, report),
          ),
        };
        session = created;
        sessions.set(sessionId, created);
        // Aula cancelada: o que ficou guardado não vale mais (settleQueue apaga).
        if (!snapshot.cancelled) resume(sessionId, created);
      }
      settleQueue(sessionId, session);
      if (tabClock) {
        const { tabId } = session;
        const userId = label.userId;
        tabClock(tabId).then(
          (max) => {
            if (max !== null) raiseSeq(userId, tabId, max);
          },
          () => {},
        );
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

    tabId: (sessionId) => sessions.get(sessionId)?.tabId ?? null,

    send(sessionId, entries) {
      const session = sessions.get(sessionId);
      if (session) enqueue(sessionId, session, entries);
    },

    resend(sessionId) {
      const session = sessions.get(sessionId);
      return session ? resend(sessionId, session) : 0;
    },

    idle(sessionId) {
      return sessions.get(sessionId)?.sender.idle() ?? Promise.resolve();
    },

    discardAll() {
      discarded = true;
      for (const session of sessions.values()) {
        session.sender.clear();
        session.pending.clear();
      }
      emit(true);
    },
  };
}

/** A memória de chamadas desta aba (uma instância por aba; nunca escrita no servidor). */
export const rollStore = createRollStore({ browserOnly: true, storage: browserStorage });

/** Sem nenhuma chamada fora da tela: o que o servidor e a hidratação mostram. */
export function noLeftRolls(): readonly LeftRoll[] {
  return NO_LEFT_ROLLS;
}

/**
 * As chamadas fora da tela que o aviso de uma página mostra: só as da academia da URL e do usuário
 * da página (o mesmo array quando nada fica de fora). Na página da própria chamada, a fila guardada
 * está saindo de novo: não há o que avisar.
 */
export function leftRollsOf(
  rolls: readonly LeftRoll[],
  scope: { slug: string; userId: string; pathname?: string | null },
): readonly LeftRoll[] {
  const mine = rolls.filter(
    ({ label, stored }) =>
      label.slug === scope.slug &&
      label.userId === scope.userId &&
      !(stored !== undefined && label.href === scope.pathname),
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
      return mark.undo
        ? `Remoção da marcação de ${who}, ${end}`
        : `Remoção do avulso ${who}, ${end}`;
  }
}

/**
 * Depois de a página recarregar, o que ficou guardado na aba: "2 marcações estão sem confirmação.
 * Volte para a chamada para enviá-las de novo." (a chamada as envia sozinha ao abrir).
 */
export function storedMarksText(marks: number): string {
  return `${unsavedText(0, marks)} Volte para a chamada para ${marks === 1 ? "enviá-la" : "enviá-las"} de novo.`;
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
