// Mundo falso para o teste de modelo da chamada (tests/unit/attendance-roll-model.test.ts). O
// código da chamada é o REAL (rollReducer dentro de createRollStore, que usa createRollSender);
// em volta dele, este arquivo imita o resto do sistema, do jeito que ele se comporta de verdade:
// - banco: record_attendance (tudo ou nada; marcação NOVA só para aluno não arquivado e
//   experimental, ativo ou afastado; avulso só "presente"; status null apaga; aula cancelada e
//   prazo do professor recusam), recordAttendance antes dela (sessão e usuário da chamada) e
//   o instante do servidor depois da gravação (`at`), close_session (faltas para quem ficou sem
//   marcação, menos afastados e arquivados), cancel_session (só sem marcação) e reopen_session (a
//   aula cancelada volta aberta, com o relógio da aba como estava);
// - o relógio da aba no banco (migration 20261222000100): cada marcação leva o id da aba e o seq,
//   e o banco aplica, por aluno e aba, só o seq maior que o último aplicado (a mais velha é
//   ignorada, sem erro); o id de aba usado por outra conta nesta aula é recusado
//   (session_changed);
// - rede em fases: a requisição sai do navegador, chega ao servidor, é processada e a resposta
//   volta; ou a conexão cai antes de chegar, ou depois de o servidor processar ("rede limpa"). As
//   marcações vão pelo caminho próprio da chamada (fetch, roll-send.ts): saem na hora, várias ao
//   mesmo tempo, e chegam ao servidor em qualquer ordem;
// - "Fechar chamada" também vai por um caminho próprio (closeRoll): sai na hora, a navegação não a
//   descarta, e ela é cortada em 20 s. A resposta não traz a página: até o refresh que vem depois dela, a
//   tela ainda é a da chamada aberta (roll-workspace.tsx);
// - fila de Server Actions do Next 16.5 (node_modules/next/dist/client/components/
//   app-router-instance.js) para o resto (cancelar, reabrir, buscar): uma ação por vez; a navegação
//   descarta a cabeça da fila (que continua no ar e ainda resolve a promessa) e as seguintes saem depois
//   dela; router.refresh() entra no fim da fila; a ação que revalida (cancelar, reabrir) invalida o cache
//   de voltar/avançar;
// - recarregar a página: a memória da página some (outro createRollStore), o sessionStorage da aba
//   fica (um falso, o mesmo objeto), e a fila guardada sai de novo na primeira leitura. As requisições no ar ficam
//   órfãs: a resposta não volta para ninguém, e cada uma já tinha saído inteira do navegador
//   (chega ao servidor antes de qualquer requisição da página nova, é processada na ordem de
//   chegada e antes de o servidor renderizar outra página pedida depois; só o retrato da própria
//   página recarregada pode sair antes dela) ou é perdida. Fora do modelo (risco residual): a órfã
//   que o servidor processa DEPOIS de requisições ou páginas pedidas pela página nova;
// - páginas: a chamada sai da tela (link), volta por link (retrato novo, renderizado e entregue em
//   dois passos, com marcações gravadas no meio) ou pelo voltar do navegador (retrato do cache de
//   voltar/avançar, um por endereço, com o instante antigo), e renderiza de novo na tela
//   (revalidação), como RollCall faz (open, close, rebase, refresh ao sair depois de marcar);
// - a leitura que a tela aberta faz sozinha (GET no caminho das marcações, roll-refresh.ts), feita e
//   entregue em dois passos: a que cruza com um envio é jogada fora, e a que vale manda de novo o que
//   ficou parado (a lista está sempre calma, e a leitura é sempre rápida: a pausa de 3 s e o limite de
//   2 s são provados em roll-refresh). "Tentar de novo", "Tentar todas" e "Fechar chamada" leem antes de
//   mandar;
// - a pessoa toca exatamente como os manipuladores de src/components/classes/roll-call.tsx;
// - o relógio do aparelho anda com o tempo do mundo: a marcação que esperou na fila mais de 2 s, atrás de uma
//   requisição presa ou lenta, e as de "Marcar todos presentes" pedem uma leitura à parte (rollStore.open: read),
//   também com a chamada fora da tela. O servidor a responde com o retrato do instante em que ela chegou, e a
//   resposta volta num passo à parte: outro aparelho pode mexer no meio, ou ela se perde, ou é cortada em 10 s;
// - relógio falso (vi.useFakeTimers) para o corte de 20 s de cada requisição. O corte não alcança o
//   servidor: a que já tinha saído inteira do navegador chega (antes de qualquer pedido mais novo) e
//   é processada, sem resposta para ninguém, como a de uma página que recarregou; a outra se perdeu;
// - outro aparelho (marca, arquiva, fecha a chamada, cancela e reabre a aula) e o fim do prazo de 48 h
//   do professor;
// - o envio sozinho (a marcação guardada que sai de novo sem ninguém tocar): o mundo sabe qual envio
//   foi assim e com qual leitura, e confere no banco que ele não trocou o que a leitura já mostrava.
//
// Limitação conhecida, fora do modelo de propósito (ROLL3-02): a resposta de uma marcação nunca
// se perde depois de ela ser gravada enquanto uma página da chamada estava em trânsito
// (renderizada e ainda não entregue). O retrato não traz o relógio da aba (a página é feita no
// servidor, que não conhece o id da aba), então a aba toma um retrato feito antes da gravação
// como prova de que ela não entrou. Ver canLoseResponse. A chegada fora de ordem (ROLL3-03) agora
// está no modelo: as marcações saem ao mesmo tempo e chegam em qualquer ordem, e o seq decide.
import { vi } from "vitest";

import { ROLL_REFRESH_TIMEOUT_MS, rollIsQuiet } from "@/components/classes/roll-refresh";
import {
  clearableRows,
  failedRows,
  hasAnyMark,
  initRollState,
  isUnsure,
  type MarkEntry,
  markTapAction,
  needsTabClock,
  noticeOf,
  type OutboxEntry,
  type QueueReading,
  refusedUnmarkedRows,
  removeDropInAction,
  retryAllRows,
  retryEntry,
  ROLL_FRESH_MS,
  ROLL_RESEND_MAX,
  ROLL_SEND_TIMEOUT_MS,
  type RollEntry,
  type RollGroupsInput,
  type RollRow,
  type RollState,
  rollSync,
  rowsToResend,
  unmarkedMainIds,
} from "@/components/classes/roll-state";
import {
  createRollStore,
  type RollRead,
  type RollStore,
  type SentMark,
} from "@/components/classes/roll-store";
import { leftRollsOf } from "@/components/classes/roll-store";
import { loadQueue, type RollStorage } from "@/components/classes/roll-tab";
import type { AttendanceStatus } from "@/lib/classes/domain";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { buildRoll, type RollStudentInput } from "@/lib/classes/roll";
import type { StudentStatus } from "@/lib/students/domain";

// ---------------------------------------------------------------- ganchos do remetente

/**
 * O teste embrulha o createRollSender REAL (vi.mock) só para saber qual envio é de qual fila e o
 * que aconteceu com ele, com os números de requisição de cada marcação.
 */
export type SenderTap = {
  onCreate: (senderId: number) => void;
  onSend: (senderId: number) => void;
  onResult: (senderId: number, batch: OutboxEntry[], result: RecordAttendanceResult) => void;
};

// ---------------------------------------------------------------- configuração e ações

export type ModelConfig = {
  name: string;
  /** Outro aparelho marca, arquiva e fecha a chamada; a pessoa é professor (prazo de 48 h). */
  external: boolean;
  /** Passos por sequência. */
  steps: number;
  /** Sementes (uma sequência por semente): firstSeed, firstSeed + 1, … */
  firstSeed: number;
  seeds: number;
  /** Quanto o sorteio multiplica a chance de cada passo (ausente: 1). */
  weights?: Partial<Record<Act["t"], number>>;
};

export type Act =
  | { t: "tap"; i: number; s: number }
  | { t: "markAll" }
  | { t: "retry"; k: number }
  | { t: "retryAll" }
  | { t: "addDropIn"; i: number }
  | { t: "removeDropIn"; k: number }
  | { t: "clearAll" }
  | { t: "settleSaved" }
  | { t: "search" }
  | { t: "beforeClose" }
  | { t: "close" }
  | { t: "cancel" }
  | { t: "reopen" }
  | { t: "fast"; k: number }
  | { t: "arrive"; k: number }
  | { t: "process" }
  | { t: "respond"; k: number }
  | { t: "netFail"; k: number }
  | { t: "serverError"; k: number }
  | { t: "time"; ms: number }
  | { t: "leave" }
  | { t: "go" }
  | { t: "back" }
  | { t: "rerender" }
  | { t: "render" }
  | { t: "deliver" }
  | { t: "read" }
  | { t: "readBack" }
  | { t: "readLost" }
  | { t: "checkBack" }
  | { t: "checkLost" }
  | { t: "other"; i: number; s: number }
  | { t: "archive"; i: number }
  | { t: "extClose" }
  | { t: "extRedo" }
  | { t: "expire" }
  | { t: "reload"; s: number };

export type Violation = { cat: string; step: number; msg: string };

// ---------------------------------------------------------------- constantes do mundo

export const SESSION = "eeeeeeee-0000-4000-8000-0000000000a1";
export const USER = "dddddddd-0000-4000-8000-0000000000a1";
/** Outra conta da equipe (entra na mesma aba depois do "Sair"). */
export const OTHER_USER = "dddddddd-0000-4000-8000-0000000000b2";
const SLUG = "academia-demo";
const DATE = "2026-12-18";
export const STATUSES: readonly AttendanceStatus[] = ["present", "absent", "excused"];
/** Quem pode receber marcação NOVA (record_attendance). */
const ELIGIBLE: readonly StudentStatus[] = ["experimental", "active", "on_leave"];
/** Quem leva falta ao fechar (close_session). */
const CLOSE_ABSENT: readonly StudentStatus[] = ["experimental", "active"];

const uuid = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;

export type Student = {
  key: string;
  id: string;
  name: string;
  reg: number;
  enrolled: boolean;
  status: StudentStatus;
  archived: boolean;
};

function baseStudents(): Student[] {
  return [
    {
      key: "A",
      id: uuid(1),
      name: "Ana (fictício)",
      reg: 1,
      enrolled: true,
      status: "active",
      archived: false,
    },
    {
      key: "B",
      id: uuid(2),
      name: "Bia (fictício)",
      reg: 2,
      enrolled: true,
      status: "active",
      archived: false,
    },
    {
      key: "C",
      id: uuid(3),
      name: "Caio (fictício)",
      reg: 3,
      enrolled: true,
      status: "experimental",
      archived: false,
    },
    {
      key: "D",
      id: uuid(4),
      name: "Duda (fictício)",
      reg: 4,
      enrolled: true,
      status: "on_leave",
      archived: false,
    },
    // Avulsos da busca. Hugo ficou inativo depois da busca: a marcação NOVA dele é recusada.
    {
      key: "G",
      id: uuid(7),
      name: "Gil (fictício)",
      reg: 7,
      enrolled: false,
      status: "active",
      archived: false,
    },
    {
      key: "H",
      id: uuid(8),
      name: "Hugo (fictício)",
      reg: 8,
      enrolled: false,
      status: "inactive",
      archived: false,
    },
  ];
}
const DROP_KEYS = ["G", "H"];

type Props = { canEdit: boolean; canClose: boolean; canCancel: boolean; canReopen: boolean };

/** Retrato da página da chamada (getSessionRoll), com o instante do servidor em que foi feito. */
export type Snap = {
  renderedAt: number;
  groups: RollGroupsInput;
  cancelled: boolean;
  closed: boolean;
  /** Última mudança da aula (class_sessions.updated_at): fechar, cancelar e reabrir. */
  changedAt: string;
  props: Props;
  /** Alunos com requisição que ainda podia gravar quando o retrato foi feito. */
  alive: string[];
};

type Kind = "record" | "close" | "cancel" | "reopen" | "search";
/** Os pedidos de caminho próprio (fetch): saem na hora, fora da fila de Server Actions do Next. */
const OWN_PATH: readonly Kind[] = ["record", "close"];
/** Ações que revalidam: a resposta traz a página renderizada de novo. */
const REVALIDATES: readonly Kind[] = ["cancel", "reopen"];

export type Call = {
  id: number;
  kind: Kind;
  /** record: a fila da chamada (remetente) que mandou. */
  senderId: number;
  entries: RollEntry[];
  /** record: como foi ao servidor (id da aba e seq de cada marcação). */
  marks: SentMark[];
  /** record: os alunos cuja marcação saiu sozinha, com o instante da leitura que a deixou sair. */
  alone: Map<string, number>;
  /** Conta da sessão (cookie) quando a requisição saiu do navegador. */
  sessionUser: string;
  /** Relógio do mundo quando a requisição saiu do navegador. */
  sentClock: number;
  /** Quantos ms (do relógio falso) tinham passado quando ela saiu: o corte vem 20 s depois. */
  sentMs: number;
  /** Página (documento) que mandou a requisição. */
  epoch: number;
  /** record: a conta que fez a chamada (recordAttendance confere contra a sessão). */
  userId: string;
  /** record: o envio com os números de requisição (vem do remetente). */
  batch: OutboxEntry[] | null;
  /** close, cancel e reopen: a chamada montada que pediu (o formulário trava a chamada). */
  mountId: number;
  /** "orphan": cortada, ou a página recarregou com ela no ar. O servidor a processa, sem resposta. */
  client: "queued" | "inflight" | "settled" | "orphan";
  /** A navegação tirou a ação da cabeça da fila do Next (ela continua no ar). */
  discarded: boolean;
  resolve: (result: RecordAttendanceResult) => void;
  reject: (error: unknown) => void;
  server: "none" | "arrived" | "processed" | "lost";
  arrival: number;
  result: RecordAttendanceResult | null;
  committed: boolean;
  /** Gravada com uma página da chamada em trânsito (renderizada e ainda não entregue). */
  committedInTransit: boolean;
  /** cancel e reopen: a página renderizada pela ação que revalida. */
  snapshot: Snap | null;
  respLost: boolean;
  /** O remetente já recebeu o resultado. */
  answered: boolean;
};

/** sessionStorage falso da aba (sobrevive a recarregar). */
class TabStorage implements RollStorage {
  map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

type Page = { id: number; kind: "go" | "refresh"; snap: Snap | null };
type QItem = { call: Call; page?: undefined } | { page: Page; call?: undefined };

type Mount = { id: number; props: Props; lockedBy: number | null; changed: boolean };

/** A leitura da tela aberta que está no ar: o que o servidor leu e quantos envios a tela já tinha feito. */
type Reading = { snap: Snap; clock: Record<string, number> | undefined; sends: number };

/** A leitura que a fila pediu antes de mandar, no ar. `userId`: a conta da chamada que a pediu. */
type QueueRead = {
  snap: Snap;
  clock: Record<string, number>;
  userId: string;
  resolve: (reading: Awaited<ReturnType<RollRead>>) => void;
  reject: (error: unknown) => void;
};

type Write = {
  by: "record" | "close" | "other";
  callId: number;
  clock: number;
  /** A aba que mandou a marcação (SentMark). */
  tabId?: string;
  /** A falta que nasceu do fechamento feito em outro aparelho. */
  closing?: true;
};

// ---------------------------------------------------------------- utilidades

/** Gerador pseudoaleatório com semente (mulberry32): a mesma semente dá a mesma sequência. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deixa as promessas encadeadas da fila andarem (a fila não usa outro relógio além do tempo-limite). */
export const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const short = (s: AttendanceStatus | null | undefined) =>
  s === null || s === undefined ? "—" : s === "present" ? "P" : s === "absent" ? "F" : "J";

// ---------------------------------------------------------------- o mundo

export class World {
  readonly cfg: ModelConfig;
  clock = 1_000;
  db = new Map<string, { status: AttendanceStatus; dropIn: boolean; fromClosing?: boolean }>();
  lastWrite = new Map<string, Write>();
  /** Gravações de marcação feitas por esta aba, na ordem do banco. */
  commits: {
    studentId: string;
    callId: number;
    status: AttendanceStatus | null;
    clock: number;
    seq: number;
    tabId: string;
    /** De outra conta que usou a aba: para a página atual, é como outro aparelho. */
    foreign: boolean;
  }[] = [];
  /** Relógio da aba no banco (attendance_mark_clock): último seq e a conta, por aluno e aba. */
  markClock = new Map<string, { seq: number; by: string }>();
  sessionStatus: "open" | "closed" | "cancelled" = "open";
  /** Quantas vezes a aula mudou no banco (class_sessions.updated_at). */
  sessionVersion = 0;
  windowExpired = false;
  /** Quantos ms do relógio falso já passaram (o teste o começa em zero). */
  get ms() {
    return Date.now();
  }
  /** A requisição cortada antes de chegar tinha saído inteira do navegador? */
  cutArrives = (call: Call) => call.id % 2 === 0;
  students = baseStudents();
  calls: Call[] = [];
  /** Fila de Server Actions e navegações do Next (a cabeça é a que está andando). */
  queue: QItem[] = [];
  storage = new TabStorage();
  store: RollStore = this.newStore();
  /** Conta que fez a chamada nesta página (label.userId) e a conta da sessão (cookie). */
  user = USER;
  sessionUser = USER;
  /** Página do documento (recarregar começa outra); o remetente de outra página não conta mais. */
  epoch = 0;
  /** A última página em que a chamada abriu: na primeira vez em cada uma, ela lê o que ficou na aba. */
  openedIn = 0;
  senderEpoch = new Map<number, number>();
  /** Maior pedido e o seq que já saiu, por aluno (nesta página): o seq segue a ordem dos toques. */
  sentSeq = new Map<string, { request: number; seq: number; status: AttendanceStatus | null }>();
  /** Como estava a aula no último retrato que a chamada aplicou (o que ela sabe). */
  clientCancelled = false;
  clientClosed = false;
  clientChangedAt = "";
  /** Enquanto a chamada manda sozinha: o instante da leitura em que ela se baseou. */
  aloneAt: number | null = null;
  /** A última marcação de cada aluno que saiu sozinha, e quantas vezes. Um toque nele a tira daqui. */
  alone = new Map<string, { seq: number; readAt: number; times: number }>();
  /** O que a tela sabia do banco no último toque em cada aluno. */
  tapSaw = new Map<string, AttendanceStatus | null>();
  /** Até que instante do banco a tela sabia do aluno no último toque. */
  tapAsOf = new Map<string, number>();
  /** A última mudança da aula que a tela conhecia no último toque em cada aluno. */
  tapChangedAt = new Map<string, string>();
  /** Quando (ms) a tela decidiu mandar a marcação de cada aluno: no toque, ou logo depois de ler o banco. */
  decidedMs = new Map<string, number>();
  /** As marcações (aluno|seq) que já saíram do navegador alguma vez. */
  left = new Set<string>();
  reading: Reading | null = null;
  queueRead: QueueRead | null = null;
  /** Enquanto a fila manda o que a leitura dela liberou: essa leitura. */
  checked: Snap | null = null;
  /** A leitura da fila se perdeu neste passo: as marcações voltam à linha sem requisição nenhuma. */
  checkLost = false;
  /** Quem "Marcar todos presentes" marcou, sem outro toque depois. */
  fromAll = new Set<string>();
  /** Neste passo, quem saiu de lá porque já tinha marcação no banco. */
  gaveWay = new Set<string>();
  /** Quantos envios esta tela já pôs na fila (RollCall: sends). */
  sends = 0;
  /** Marcações (aluno|seq) de páginas anteriores que a página atual retomou da fila guardada. */
  resumed = new Set<string>();
  /** Página em que a conta atual entrou na aba (antes dela, outra conta usou a aba). */
  userSince = 0;
  mount: Mount | null = null;
  /** Cache de voltar/avançar do endereço da chamada (bfcache.js: um por endereço). */
  bfRoll: Snap | null = null;
  bfValid = false;
  /** Ação descartada que revalidou: o Next pede um refresh quando a fila esvazia. */
  needsRefresh = false;
  /** Última escolha da pessoa em cada linha (toque, desistência, avulso). */
  intent = new Map<string, AttendanceStatus | null>();
  /** Instante do retrato mais novo que a aba conhece. */
  knownUpTo = 0;
  /** Quando outro aparelho mexeu em cada aluno (marcação, arquivo, prazo). */
  externalAt = new Map<string, number>();
  stats: Record<string, number> = {};
  log: string[] = [];
  logging: boolean;
  violation: Violation | null = null;
  step = 0;
  /** A pessoa mexeu nesta linha neste passo. */
  touched = new Set<string>();
  /** Gravação desta fila confirmada neste passo (qualquer momento: resposta, tardia): o pedido. */
  confirmedNow = new Map<string, number>();
  /** Maior pedido, por aluno, que terminou sem resposta nesta página (pode ter sido gravado). */
  unknownReq = new Map<string, number>();
  /** Relógio do mundo quando a chamada soube da última requisição do aluno que ficou sem resposta. */
  learnedAt = new Map<string, number>();
  currentSender = 0;
  sendingSender = 0;
  private seq = { call: 0, page: 0, mount: 0, arrival: 0 };

  constructor(
    cfg: ModelConfig,
    tap: SenderTap,
    options: { logging?: boolean; preset?: () => number } = {},
  ) {
    this.cfg = cfg;
    this.logging = options.logging ?? false;
    tap.onCreate = (id) => {
      this.currentSender = id;
      this.senderEpoch.set(id, this.epoch);
    };
    tap.onSend = (id) => {
      this.sendingSender = id;
    };
    tap.onResult = (id, batch, result) => this.onSenderResult(id, batch, result);
    const preset = options.preset;
    if (preset) {
      for (const s of this.students) {
        if (!s.enrolled) continue;
        const r = preset();
        if (r < 0.25)
          this.db.set(s.id, { status: STATUSES[Math.floor(r * 100) % 3]!, dropIn: false });
      }
    }
  }

  /** A memória de chamadas de uma página. O relógio do aparelho é o tempo que passou no mundo. */
  newStore(): RollStore {
    return createRollStore({ storage: () => this.storage, now: () => this.ms });
  }

  // ------------------------------------------------------------ leituras

  student(id: string): Student {
    return this.students.find((s) => s.id === id)!;
  }
  key(id: string): string {
    return this.student(id).key;
  }
  state(): RollState | null {
    return this.store.getState(SESSION);
  }
  dbStatus(id: string): AttendanceStatus | null {
    return this.db.get(id)?.status ?? null;
  }
  count(key: string) {
    this.stats[key] = (this.stats[key] ?? 0) + 1;
  }
  note(line: string) {
    if (this.logging) this.log.push(`  ${line}`);
  }
  fail(cat: string, msg: string) {
    if (this.violation) return;
    this.violation = { cat, step: this.step, msg };
    this.log.push(`  !!! ${cat}: ${msg}`);
  }

  // ------------------------------------------------------------ retrato (página renderizada)

  takeSnapshot(): Snap {
    const renderedAt = ++this.clock;
    const input = (s: Student): RollStudentInput => ({
      id: s.id,
      fullName: s.name,
      registrationNumber: s.reg,
      birthDate: "1990-01-01",
      status: s.status,
      archived: s.archived,
    });
    const roll = buildRoll({
      sessionDate: DATE,
      enrolled: this.students.filter((s) => s.enrolled).map(input),
      marks: [...this.db].map(([id, m]) => ({
        student: input(this.student(id)),
        status: m.status,
        dropIn: m.dropIn,
        fromClosing: m.fromClosing,
      })),
    });
    const cancelled = this.sessionStatus === "cancelled";
    const inWindow = !(this.cfg.external && this.windowExpired);
    const canEdit = !cancelled && inWindow;
    return {
      alive: this.students.map((s) => s.id).filter((id) => this.aliveAtServer(id)),
      renderedAt,
      groups: {
        main: roll.main,
        onLeave: roll.onLeave,
        dropIns: roll.dropIns,
        others: roll.others,
      },
      cancelled,
      closed: this.sessionStatus === "closed",
      changedAt: String(this.sessionVersion),
      props: {
        canEdit,
        canClose: canEdit && this.sessionStatus === "open",
        canCancel: canEdit && this.sessionStatus === "open",
        canReopen: cancelled && inWindow,
      },
    };
  }

  /**
   * Alguma página da chamada está em trânsito: renderizada no servidor e ainda não aplicada pela
   * aba (navegação ou refresh na cabeça da fila do Next, ou cancelar/reabrir já processado com a
   * resposta a caminho).
   */
  inTransit(): boolean {
    if (this.queue.some((q) => q.page?.snap)) return true;
    return this.calls.some(
      (c) =>
        REVALIDATES.includes(c.kind) &&
        c.snapshot !== null &&
        c.client === "inflight" &&
        !c.respLost,
    );
  }

  /** Relógio da aba no banco agora (attendance_tab_clock), quando a tela o pede. */
  tabClockNow(): Record<string, number> | undefined {
    const st = this.state();
    return st && needsTabClock(st) ? this.clockOf(this.store.tabId(SESSION)) : undefined;
  }

  clockOf(tabId: string | null): Record<string, number> {
    return Object.fromEntries(
      [...this.markClock]
        .filter(([key, c]) => key.endsWith(`|${tabId}`) && c.by === this.sessionUser)
        .map(([key, c]) => [key.split("|")[0]!, c.seq]),
    );
  }

  /** A tela pode ler o banco agora (RollCall: quiet). */
  canRead(): boolean {
    const st = this.state();
    return !!this.mount && this.mount.lockedBy === null && !!st && rollIsQuiet(st);
  }

  /**
   * A leitura volta: a tela a aplica, atualiza a página (outro status) ou a joga fora (RollCall). Só a
   * aplicada vale para o que vem depois dela.
   */
  applyReading({ snap, clock, sends }: Reading): boolean {
    const st = this.state();
    if (!st || !this.canRead() || sends !== this.sends || snap.renderedAt <= st.snapshotAt) {
      this.count("leitura:jogada-fora");
      return false;
    }
    if (snap.cancelled !== this.clientCancelled || snap.closed !== this.clientClosed) {
      this.count("leitura:outro-status");
      this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
      return false;
    }
    this.count("leitura:aplicada");
    this.applyRebase(snap, { clock });
    return true;
  }

  /** A lista está parada (ou a pessoa foi fechar a chamada): o que esperava por isso entra. */
  releaseList() {
    if (this.state()?.list) this.count("lista:entrou");
    this.store.dispatch(SESSION, { type: "releasePlaces" });
  }

  /** A leitura da tela aberta volta. Depois da que vale, sai o que ficou parado (RollCall: parked). */
  screenReadBack(reading: Reading) {
    if (!this.applyReading(reading)) return;
    this.aloneAt = reading.snap.renderedAt;
    if (this.store.resend(SESSION) > 0) {
      this.mount!.changed = true;
      this.sends += 1;
      this.count("sozinha:depois-da-leitura");
    }
    this.aloneAt = null;
    for (const row of failedRows(this.state()!)) {
      if (this.heldByLock({ studentId: row.studentId })) this.count("sozinha:a-trava-segurou");
      if (row.failure?.system === "reopened") this.count("sozinha:a-aula-mudou");
    }
  }

  /** Um botão lê o banco antes de mandar (RollCall: readNow). Com algo a caminho, ele espera. */
  readForButton(): boolean {
    this.reading = null;
    const reading = this.startReading();
    this.reading = null;
    return reading !== null && this.applyReading(reading);
  }

  /**
   * O que "Fechar chamada" manda antes de fechar (RollCall: saveBeforeClosing). É um toque no botão, e
   * não nas marcações: a trava vale, e o limite de envios recomeça.
   */
  sendBeforeClosing() {
    const entries = rowsToResend(this.state()!, true).flatMap((row) => retryEntry(row) ?? []);
    if (entries.length === 0) return;
    this.count("antes-de-fechar:saiu");
    this.checkButton("Fechar chamada", entries);
    for (const { studentId } of entries) {
      this.alone.delete(studentId);
      this.decidedMs.set(studentId, this.ms);
    }
    const request = this.store.nextRequest();
    this.store.dispatch(SESSION, { type: "request", request, entries, keepPlace: true });
    this.mount!.changed = true;
    this.sends += 1;
    this.store.send(
      SESSION,
      entries.map((e) => ({ ...e, request })),
    );
  }

  /** "Tentar de novo" (o aluno) e "Tentar todas" ("all"), como RollCall: retry. */
  retry(target: string) {
    const asking = this.state()!.rows[target];
    if (asking?.failure?.system === "changed") {
      // A pessoa leu a pergunta da linha e respondeu: vai na hora.
      this.count("tentar:respondeu");
      this.submit([retryEntry(asking)!]);
      return;
    }
    if (!this.readForButton()) return;
    if (failedRows(this.state()!).some((row) => row.failure?.system === "changed"))
      this.count("tentar:deixou-para-a-pessoa");
    const left = retryAllRows(this.state()!);
    const rows = left.filter((row) => target === "all" || row.studentId === target);
    const entries = rows.flatMap((row) => retryEntry(row) ?? []);
    if (entries.length === 0) return;
    this.count(target === "all" ? "tentar:todas" : "tentar:uma");
    this.checkButton(target === "all" ? "Tentar todas" : "Tentar de novo", entries);
    // A mesma marcação de novo continua sendo a de "Marcar todos presentes".
    const again = entries.filter((e) => e.seq !== undefined && this.fromAll.has(e.studentId));
    this.submit(entries, true);
    for (const e of again) this.fromAll.add(e.studentId);
  }

  /** "Marcar todos presentes" (RollCall: markAllPresent): a tela marca já, e a fila lê o banco antes de mandar. */
  markAll() {
    const ids = unmarkedMainIds(this.state()!);
    this.count("marcar-todos");
    this.submit(ids.map((studentId) => ({ studentId, status: "present", all: true })));
    for (const id of ids) this.fromAll.add(id);
  }

  // ------------------------------------------------------------ a leitura da fila

  /** O `read` que a chamada passa a rollStore.open (RollCall: readForQueue). O servidor a atende já. */
  makeRead(): RollRead {
    const userId = this.user;
    const epoch = this.epoch;
    return (tabId) =>
      new Promise((resolve, reject) => {
        if (epoch !== this.epoch) return;
        this.processOrphans();
        const clock = this.clockOf(tabId);
        const read = { snap: this.takeSnapshot(), clock, userId, resolve, reject };
        this.queueRead = read;
        this.note(`a fila lê o banco @${read.snap.renderedAt}`);
        setTimeout(() => {
          if (this.queueRead === read) this.loseQueueRead();
        }, ROLL_REFRESH_TIMEOUT_MS);
      });
  }

  loseQueueRead() {
    this.checkLost = true;
    this.count("fila:leitura-perdida");
    this.note("a leitura da fila se perde");
    this.queueRead?.reject(new TypeError("Failed to fetch"));
    this.queueRead = null;
  }

  /** A resposta volta, e a fila manda o que ela libera. */
  async answerQueueRead() {
    const read = this.queueRead;
    if (!read) return;
    this.queueRead = null;
    if (this.sessionUser !== read.userId) {
      this.count("fila:leitura-negada");
      read.resolve("other_account");
      return;
    }
    const { groups, renderedAt, cancelled, closed, changedAt } = read.snap;
    this.count("fila:leu");
    if ([...this.fromAll].some((id) => this.markIn(read.snap, id)))
      this.count("marcar-todos:deixou-como-estava");
    this.checked = read.snap;
    read.resolve({
      groups,
      renderedAt,
      cancelled,
      closed,
      changedAt,
      clock: read.clock,
    } satisfies QueueReading);
    await settle();
    this.checked = null;
    // As que ela deixou como estavam: a pessoa vê o que está no sistema, e a escolha dela não vale mais.
    for (const id of this.fromAll) {
      const row = this.state()?.rows[id];
      if (row?.sync !== "idle") continue;
      this.fromAll.delete(id);
      this.intent.set(id, row.shown);
    }
    const known = cancelled === this.clientCancelled && closed === this.clientClosed;
    if (this.mount && !known) {
      this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
    }
  }

  markIn({ groups }: Snap, id: string) {
    return Object.values(groups)
      .flat()
      .find((s) => s.studentId === id)?.mark;
  }

  /**
   * L-fila e L-todos ("Marcar todos presentes"): o que sai depois da leitura da fila não troca o que outro aparelho
   * marcou e ela mostrava, nem vai para uma aula que mudou desde o toque. O toque de agora, no envio seguinte, não
   * passa por ela.
   */
  checkQueued(marks: SentMark[], read: Snap) {
    for (const { studentId: id, status } of marks) {
      const name = this.key(id);
      const all = this.fromAll.has(id);
      if (!all && this.ms - (this.decidedMs.get(id) ?? this.ms) <= ROLL_FRESH_MS) continue;
      // Quem outra pessoa desmarcou está sem marcação, e "Marcar todos" vale para ele.
      const unmarked = all && !this.markIn(read, id);
      const other = unmarked ? null : this.overOther(id, status, read.renderedAt);
      if (other)
        this.fail(
          all ? "L-todos" : "L-fila",
          `${name}=${short(status)} saiu da fila por cima de ${short(this.dbStatus(id))}, que outro aparelho gravou @${other.clock} e a leitura @${read.renderedAt} já mostrava`,
        );
      const moved = this.tapChangedAt.get(id) !== read.changedAt;
      if (moved && (!all || read.closed || read.cancelled))
        this.fail("L-fila", `${name} saiu da fila, e a aula mudou desde o toque`);
    }
  }

  /** A tela lê o banco (o servidor lê o relógio da aba antes das listas: a rota). */
  startReading(): Reading | null {
    if (this.reading || !this.canRead()) return null;
    this.processOrphans();
    const clock = this.tabClockNow();
    this.reading = { snap: this.takeSnapshot(), clock, sends: this.sends };
    this.note(`a tela lê o banco @${this.reading.snap.renderedAt}`);
    return this.reading;
  }

  // ------------------------------------------------------------ fila de ações do Next

  enqueue(item: QItem) {
    this.queue.push(item);
    if (this.queue.length === 1) this.startHead();
  }

  /** A cabeça da fila sai do navegador (com a sessão que a aba tem agora). */
  startHead() {
    const call = this.queue[0]?.call;
    if (call && call.client === "queued") call.client = "inflight";
  }

  finishQueue(call: Call) {
    if (this.queue[0]?.call === call) {
      this.queue.shift();
      this.startHead();
    }
    if (this.queue.length === 0 && this.needsRefresh) {
      this.needsRefresh = false;
      this.note("(fila do Next vazia: refresh pedido pela ação descartada que revalidou)");
      this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
    }
  }

  /** Navegação (link, voltar): a cabeça da fila é descartada (continua no ar) e a navegação roda. */
  preempt() {
    const head = this.queue.shift();
    if (!head) return;
    this.count(`navegacao-descarta:${head.call ? head.call.kind : head.page.kind}`);
    if (head.call) {
      head.call.discarded = true;
      this.note(`(navegação descarta da fila do Next: #${head.call.id} ${head.call.kind})`);
    } else {
      this.note(`(navegação descarta a página ${head.page.kind})`);
    }
  }

  headPage(): Page | null {
    return this.queue[0]?.page ?? null;
  }

  // ------------------------------------------------------------ Server Actions

  /** O `send` que a chamada passa a rollStore.open: postMarks da aula (caminho próprio, fetch). */
  makeSend() {
    const userId = this.user;
    const epoch = this.epoch;
    return (marks: SentMark[], signal: AbortSignal) =>
      new Promise<RecordAttendanceResult>((resolve, reject) => {
        // A página que recarregou não roda mais nada (no navegador, o JavaScript dela acabou;
        // aqui, os relógios falsos dela ainda disparam).
        if (epoch !== this.epoch) return;
        if (this.checked) this.checkQueued(marks, this.checked);
        else if (this.aloneAt !== null) this.leftAlone(marks, this.aloneAt);
        else this.checkWait(marks);
        for (const m of marks) this.left.add(`${m.studentId}|${m.seq}`);
        const call = this.newCall("record", {
          senderId: this.sendingSender,
          entries: marks.map(({ studentId, status }) => ({ studentId, status })),
          marks,
          userId,
          resolve,
          reject,
        });
        signal.addEventListener("abort", () => this.cut(call));
        this.note(
          `envio #${call.id} [${marks.map((e) => `${this.key(e.studentId)}=${short(e.status)}/s${e.seq}`).join(" ")}]`,
        );
      });
  }

  newCall(
    kind: Kind,
    o: {
      senderId?: number;
      entries?: RollEntry[];
      marks?: SentMark[];
      userId?: string;
      resolve?: (result: RecordAttendanceResult) => void;
      reject?: (error: unknown) => void;
      mountId?: number;
    },
  ): Call {
    const call: Call = {
      id: ++this.seq.call,
      kind,
      senderId: o.senderId ?? 0,
      entries: (o.entries ?? []).map((e) => ({ ...e })),
      marks: (o.marks ?? []).map((m) => ({ ...m })),
      alone: new Map(
        (o.marks ?? []).flatMap(({ studentId, seq }) => {
          const last = this.alone.get(studentId);
          return last?.seq === seq ? [[studentId, last.readAt] as const] : [];
        }),
      ),
      sessionUser: this.sessionUser,
      sentClock: this.clock,
      sentMs: this.ms,
      epoch: this.epoch,
      userId: o.userId ?? this.user,
      batch: null,
      mountId: o.mountId ?? 0,
      client: OWN_PATH.includes(kind) ? "inflight" : "queued",
      discarded: false,
      resolve: o.resolve ?? (() => {}),
      reject: o.reject ?? (() => {}),
      server: "none",
      arrival: 0,
      result: null,
      committed: false,
      committedInTransit: false,
      snapshot: null,
      respLost: false,
      answered: false,
    };
    this.calls.push(call);
    if (!OWN_PATH.includes(kind)) this.enqueue({ call });
    return call;
  }

  onSenderResult(senderId: number, batch: OutboxEntry[], result: RecordAttendanceResult) {
    // O remetente de uma página que já recarregou: ninguém mais ouve (a página sumiu).
    if (this.senderEpoch.get(senderId) !== this.epoch) return;
    if (batch.every((e) => e.unsent)) {
      // Esperaram demais na fila e nem saíram: não há requisição para achar.
      this.count("fila:esperou-demais");
      this.note(`fila: voltaram sem sair [${batch.map((e) => this.key(e.studentId)).join(" ")}]`);
      for (const e of batch) this.learnedAt.set(e.studentId, this.clock);
      return;
    }
    const same = (c: Call) =>
      c.kind === "record" &&
      c.senderId === senderId &&
      c.marks.length === batch.length &&
      c.marks.every(
        (m, i) =>
          m.studentId === batch[i]!.studentId &&
          m.status === batch[i]!.status &&
          m.seq === batch[i]!.seq,
      );
    const call = this.calls.find((c) => same(c) && !c.answered);
    if (!call && this.checkLost) {
      for (const e of batch) this.learnedAt.set(e.studentId, this.clock);
      return;
    }
    if (!call) {
      this.fail("MODELO", `resultado sem envio que bata (remetente ${senderId})`);
      return;
    }
    call.answered = true;
    // S (seq): na mesma página, um pedido mais novo do mesmo aluno leva um seq maior; ou o mesmo
    // seq com a mesma marcação ("Tentar de novo", reenvio).
    for (const e of batch) {
      if (e.seq === undefined) {
        this.fail("S-seq", `${this.key(e.studentId)} saiu sem seq`);
        continue;
      }
      const prev = this.sentSeq.get(e.studentId);
      if (prev && e.request > prev.request) {
        const ok = e.seq > prev.seq || (e.seq === prev.seq && e.status === prev.status);
        if (!ok)
          this.fail(
            "S-seq",
            `${this.key(e.studentId)}: r${e.request}/s${e.seq} depois de r${prev.request}/s${prev.seq}`,
          );
      }
      if (!prev || e.request >= prev.request)
        this.sentSeq.set(e.studentId, { request: e.request, seq: e.seq, status: e.status });
    }
    this.count(`fila:${result.ok ? "ok" : result.code ? "recusa" : "sem-resposta"}`);
    call.batch = batch;
    const label = result.ok
      ? `ok@${result.at}`
      : result.code
        ? `recusa(${result.code})`
        : "sem resposta";
    this.note(
      `fila: #${call.id} ${label} [${batch.map((e) => `${this.key(e.studentId)}=${short(e.status)}/r${e.request}`).join(" ")}]`,
    );
    if (senderId === this.currentSender) {
      for (const e of batch) {
        // O sucesso de um reenvio (o mesmo seq) num envio em que nem tudo mudou é ambíguo: o banco
        // pode ter ignorado esta marcação (a chamada fica em dúvida até um retrato novo).
        if (result.ok && !(e.resend && result.saved < batch.length))
          this.confirmedNow.set(
            e.studentId,
            Math.max(this.confirmedNow.get(e.studentId) ?? 0, e.request),
          );
        else if (!result.ok && result.code === undefined) {
          this.unknownReq.set(
            e.studentId,
            Math.max(this.unknownReq.get(e.studentId) ?? 0, e.request),
          );
          this.learnedAt.set(e.studentId, this.clock);
        }
      }
    }
  }

  /** recordAttendance + record_attendance, como o servidor faria agora. */
  rpc(call: Call): RecordAttendanceResult {
    const refuse = (code: string): RecordAttendanceResult => ({
      ok: false,
      error: `Recusado (${code}).`,
      code,
    });
    // recordAttendance: a marcação vale só com a sessão de quem fez a chamada.
    if (call.sessionUser !== call.userId) return refuse("session_changed");
    if (this.sessionStatus === "cancelled") return refuse("session_cancelled");
    if (this.cfg.external && this.windowExpired) return refuse("correction_window_expired");
    const ids = call.entries.map((e) => e.studentId);
    if (ids.length < 1 || ids.length > 300 || new Set(ids).size !== ids.length)
      return refuse("invalid_attendance");
    for (const e of call.entries) {
      const s = this.student(e.studentId);
      if (
        e.status !== null &&
        !this.db.has(e.studentId) &&
        (s.archived || !ELIGIBLE.includes(s.status))
      ) {
        return refuse("student_not_eligible");
      }
    }
    for (const e of call.entries) {
      if (!this.student(e.studentId).enrolled && e.status !== null && e.status !== "present") {
        return refuse("invalid_attendance");
      }
    }
    // O id de aba já usado por outra conta nesta aula: recusa tudo.
    for (const m of call.marks) {
      for (const [key, c] of this.markClock)
        if (key.endsWith(`|${m.tabId}`) && c.by !== call.sessionUser)
          return refuse("session_changed");
    }
    const commit = ++this.clock;
    let saved = 0;
    for (const m of call.marks) {
      const key = `${m.studentId}|${m.tabId}`;
      const last = this.markClock.get(key);
      if (last && last.seq >= m.seq) {
        // Mais velha (ou a mesma) que a última aplicada desta aba: ignorada, sem erro.
        this.count("banco-ignora-pelo-seq");
        this.note(
          `banco ignora ${this.key(m.studentId)}=${short(m.status)}/s${m.seq} (aplicado s${last.seq})`,
        );
        continue;
      }
      this.markClock.set(key, { seq: m.seq, by: call.sessionUser });
      this.checkLock(call, m);
      const s = this.student(m.studentId);
      if (m.status === null) this.db.delete(m.studentId);
      else this.db.set(m.studentId, { status: m.status, dropIn: !s.enrolled });
      // De outra conta, ou de antes de outra conta usar a aba (a fila de quem saiu é apagada): para
      // a página atual, é como outro aparelho. Da mesma conta, de uma página que recarregou, é
      // desta aba: a fila guardada continua valendo para ela.
      const foreign =
        (call.sessionUser !== this.user || call.epoch < this.userSince) &&
        !this.resumed.has(`${m.studentId}|${m.seq}`);
      this.lastWrite.set(m.studentId, {
        by: foreign ? "other" : "record",
        callId: call.id,
        clock: commit,
        tabId: m.tabId,
      });
      if (foreign) this.externalAt.set(m.studentId, commit);
      this.commits.push({
        studentId: m.studentId,
        callId: call.id,
        status: m.status,
        clock: commit,
        seq: m.seq,
        tabId: m.tabId,
        foreign,
      });
      saved += 1;
    }
    if (saved > 0) {
      call.committed = true;
      call.committedInTransit = this.inTransit();
    }
    // Date.now() depois da gravação (recordAttendance).
    return { ok: true, saved, at: ++this.clock };
  }

  // ------------------------------------------------------------ a trava do envio sozinho

  /**
   * L-fila: a marcação que sai direto, sem uma leitura, é de um toque de agora. A que esperou atrás de uma
   * requisição presa ou lenta passaria por cima do que outra pessoa fez nesse tempo. A repetida na mesma
   * entrega (o envio recusado por um aluno, em metades) já tinha saído.
   */
  checkWait(marks: SentMark[]) {
    for (const m of marks) {
      const waited = this.ms - (this.decidedMs.get(m.studentId) ?? this.ms);
      if (waited > ROLL_FRESH_MS && !this.left.has(`${m.studentId}|${m.seq}`))
        this.fail("L-fila", `${this.key(m.studentId)} saiu direto depois de ${waited} ms na fila`);
    }
  }

  /** Estas marcações saíram sem ninguém tocar, com a leitura feita em `readAt`. */
  leftAlone(marks: SentMark[], readAt: number) {
    for (const m of marks) {
      const times = (this.alone.get(m.studentId)?.times ?? 0) + 1;
      this.alone.set(m.studentId, { seq: m.seq, readAt, times });
      this.count("sozinha:saiu");
      if (times > ROLL_RESEND_MAX)
        this.fail("L-limite", `${this.key(m.studentId)} saiu sozinha ${times} vezes`);
      if (m.status === null)
        this.fail("L-toque", `${this.key(m.studentId)}: desfazer ou remover saiu sem toque`);
    }
    // L-fechada: a chamada que a tela já sabe fechada nunca muda sozinha.
    if (this.clientClosed || this.clientCancelled)
      this.fail("L-fechada", `saiu sozinha para uma aula ${this.sessionStatus}`);
    // L-reaberta: a marcação da aula de antes não entra sozinha na que foi cancelada e reaberta.
    for (const m of marks) {
      const known = this.tapChangedAt.get(m.studentId);
      if (known !== undefined && known !== this.clientChangedAt)
        this.fail(
          "L-reaberta",
          `${this.key(m.studentId)} saiu sozinha: a aula era a @${known} no toque, e agora é a @${this.clientChangedAt}`,
        );
    }
  }

  /**
   * Mandar esta marcação trocaria o que outro aparelho marcou e a tela, com o que leu até `readAt`, já
   * mostrava? Fica de fora o que ela não tem como ver: o outro aparelho gravou depois da leitura, ou
   * deixou o aluno como a última marcação desta aba que chegou, ou como estava no toque sem que nenhuma
   * desta aba tivesse chegado no meio. A falta do fechamento não é marcação de ninguém, e a que saiu com
   * o id desta aba é dela, mesmo que outra conta tenha entrado e saído no meio. De quem foi arquivado e está sem
   * marcação, o banco recusa a nova: nada é trocado.
   */
  overOther(id: string, status: AttendanceStatus | null, readAt: number): Write | null {
    if (this.student(id).archived && !this.db.has(id)) return null;
    const tabId = this.store.tabId(SESSION);
    const last = this.lastWrite.get(id);
    const db = this.dbStatus(id);
    if (last?.by !== "other" || last.tabId === tabId || last.closing || last.clock > readAt) {
      return null;
    }
    const own = this.commits
      .filter((c) => c.studentId === id && (!c.foreign || c.tabId === tabId))
      .at(-1);
    if (db === status || db === own?.status) return null;
    const arrived = own !== undefined && own.clock > (this.tapAsOf.get(id) ?? 0);
    return db === this.tapSaw.get(id) && !arrived ? null : last;
  }

  /**
   * L-botao: "Tentar de novo", "Tentar todas" e "Fechar chamada" não passam por cima do que outro
   * aparelho marcou e a leitura deles mostrou, também antes de fechar a chamada. Quem troca é o toque que
   * responde à pergunta da linha.
   */
  checkButton(button: string, entries: RollEntry[]) {
    const readAt = this.state()!.snapshotAt;
    for (const { studentId, status } of entries) {
      const other = this.overOther(studentId, status, readAt);
      if (other)
        this.fail(
          "L-botao",
          `${button} mandou ${this.key(studentId)}=${short(status)} por cima de ${short(this.dbStatus(studentId))}, que outro aparelho gravou @${other.clock} e a leitura @${readAt} já mostrava`,
        );
    }
  }

  /** L (a trava): a marcação que sai sozinha nunca troca o que a leitura já mostrava (overOther). */
  checkLock(call: Call, m: SentMark) {
    const readAt = call.alone.get(m.studentId);
    const last = readAt === undefined ? null : this.overOther(m.studentId, m.status, readAt);
    if (last)
      this.fail(
        "L-trava",
        `${this.key(m.studentId)}=${short(m.status)} saiu sozinha e trocou ${short(this.dbStatus(m.studentId))}, que outro aparelho gravou @${last.clock} e a leitura @${readAt} já mostrava`,
      );
  }

  closeSession(by: "close" | "other", callId: number) {
    const at = ++this.clock;
    for (const s of this.students) {
      if (!s.enrolled || s.archived || !CLOSE_ABSENT.includes(s.status) || this.db.has(s.id))
        continue;
      this.db.set(s.id, { status: "absent", dropIn: false, fromClosing: true });
      this.lastWrite.set(s.id, { by, callId, clock: at, closing: true });
      if (by === "other") this.externalAt.set(s.id, at);
    }
    this.setSession("closed");
  }

  /** A aula muda no banco, e updated_at com ela. */
  setSession(status: World["sessionStatus"]) {
    this.sessionStatus = status;
    this.sessionVersion += 1;
  }

  doProcess(call: Call) {
    call.server = "processed";
    switch (call.kind) {
      case "record":
        call.result = this.rpc(call);
        break;
      case "close":
        // closeSession: como a marcação, só com a sessão de quem abriu a chamada.
        if (call.sessionUser !== call.userId)
          call.result = { ok: false, error: "outra conta", code: "session_changed" };
        else if (this.sessionStatus === "cancelled")
          call.result = { ok: false, error: "cancelada", code: "session_cancelled" };
        else if (this.cfg.external && this.windowExpired)
          call.result = { ok: false, error: "prazo", code: "correction_window_expired" };
        else {
          if (this.sessionStatus === "open") this.closeSession("close", call.id);
          call.result = { ok: true, saved: 0 };
        }
        break;
      case "cancel":
        if (this.sessionStatus === "cancelled") call.result = { ok: true, saved: 0 };
        else if (this.sessionStatus === "closed")
          call.result = { ok: false, error: "fechada", code: "session_closed" };
        else if (this.cfg.external && this.windowExpired)
          call.result = { ok: false, error: "prazo", code: "correction_window_expired" };
        else if (this.db.size > 0)
          call.result = { ok: false, error: "tem marcação", code: "session_has_attendance" };
        else {
          this.setSession("cancelled");
          ++this.clock;
          call.result = { ok: true, saved: 0 };
        }
        if (call.result.ok) call.snapshot = this.takeSnapshot();
        break;
      case "reopen":
        if (this.sessionStatus === "closed")
          call.result = { ok: false, error: "fechada", code: "session_not_cancelled" };
        else if (this.cfg.external && this.windowExpired)
          call.result = { ok: false, error: "prazo", code: "correction_window_expired" };
        else {
          if (this.sessionStatus === "cancelled") this.setSession("open");
          ++this.clock;
          call.result = { ok: true, saved: 0 };
          call.snapshot = this.takeSnapshot();
        }
        break;
      case "search":
        call.result = { ok: true, saved: 0 };
        break;
    }
    this.count(`servidor:${call.kind}:${call.result!.ok ? "ok" : "recusa"}`);
    if (call.discarded) this.count("servidor-processa-acao-descartada");
    if (call.client === "orphan") {
      // Da página que recarregou: processada, mas a resposta não volta para ninguém.
      call.client = "settled";
      call.respLost = true;
      this.count(`servidor-processa-orfa:${call.kind}`);
    }
    const r = call.result!;
    this.note(
      `servidor processa #${call.id} ${call.kind}: ${r.ok ? "ok" : (r.code ?? "erro")}${call.committed ? " (gravou)" : ""}`,
    );
  }

  arrived(): Call[] {
    return this.calls.filter((c) => c.server === "arrived").sort((a, b) => a.arrival - b.arrival);
  }
  inflight(): Call[] {
    return this.calls.filter((c) => c.client === "inflight");
  }

  /** O servidor processa na ordem de chegada até processar `call`. */
  processUpTo(call: Call) {
    for (let guard = 0; call.server === "arrived" && guard < 50; guard += 1)
      this.doProcess(this.arrived()[0]!);
  }

  /**
   * A requisição de uma página que recarregou já estava no servidor: ele a processa dentro do tempo
   * dela (a RPC tem 8 s), antes de uma página ou leitura pedida depois. Só o retrato da própria
   * página recarregada pode sair antes dela (reloadPage).
   */
  processOrphans() {
    for (const c of this.calls)
      if (c.client === "orphan" && c.server === "arrived") this.processUpTo(c);
  }

  arrive(call: Call): boolean {
    if (call.server !== "none" || (call.client !== "inflight" && call.client !== "orphan"))
      return false;
    call.server = "arrived";
    call.arrival = ++this.seq.arrival;
    this.note(`#${call.id} chega ao servidor`);
    return true;
  }

  respond(call: Call): boolean {
    if (call.client !== "inflight" || call.server !== "processed" || call.respLost) return false;
    call.client = "settled";
    this.note(
      `resposta de #${call.id} chega${call.discarded ? " (ação descartada da fila do Next: a promessa ainda resolve)" : ""}`,
    );
    if (OWN_PATH.includes(call.kind)) call.resolve(call.result!);
    else if (REVALIDATES.includes(call.kind)) {
      if (call.result!.ok) {
        // serverActionReducer: a ação revalidou → invalidateBfCache(); descartada, pede refresh.
        this.bfValid = false;
        if (call.discarded) this.needsRefresh = true;
      }
      this.formSettled(call, call.result!.ok);
    }
    this.finishQueue(call);
    return true;
  }

  /**
   * A resposta desta requisição pode se perder agora? Sempre antes de chegar ao servidor (nada foi
   * gravado). Depois de chegar, não quando ela é (ou foi) gravada com uma página da chamada em
   * trânsito: essa é a limitação conhecida (ROLL3-02), que só o número de requisição no banco
   * resolve. Fechar, cancelar e buscar podem perder a resposta sempre.
   */
  canLoseResponse(call: Call): boolean {
    if (call.kind !== "record" || call.server === "none") return true;
    if (call.server === "arrived") return !this.inTransit();
    return !(call.committed && call.committedInTransit);
  }

  /** O navegador corta a requisição sem resposta em 20 s (createRollSender e closeRoll). */
  cut(call: Call) {
    if (call.client !== "inflight") return;
    this.count(`cortada:${call.server}`);
    if (call.server === "none" && !this.inTransit() && this.cutArrives(call)) this.arrive(call);
    this.note(`#${call.id} é cortada (${call.server})`);
    if (call.server === "arrived") call.client = "orphan";
    else {
      call.client = "settled";
      if (call.server === "none") call.server = "lost";
      else call.respLost = true;
    }
    call.reject(new DOMException("cortada", "AbortError"));
  }

  /** Passar `ms` corta uma requisição que não pode perder a resposta agora (canLoseResponse)? */
  cutsOutsideModel(ms: number): boolean {
    return this.inflight().some(
      (c) =>
        c.kind === "record" &&
        c.server !== "none" &&
        c.sentMs + ROLL_SEND_TIMEOUT_MS <= this.ms + ms &&
        !this.canLoseResponse(c),
    );
  }

  netFail(call: Call): boolean {
    if (call.client !== "inflight") return false;
    if (!this.canLoseResponse(call)) {
      this.count("rede:perda-fora-do-modelo");
      return false;
    }
    // Rede limpa: a conexão cai antes de a requisição chegar, ou depois de o servidor processar.
    if (call.server === "arrived") this.processUpTo(call);
    call.client = "settled";
    this.count(`conexao-cai:${call.server}`);
    if (call.server === "none") call.server = "lost";
    else call.respLost = true;
    this.note(
      `conexão de #${call.id} cai (${call.server === "lost" ? "não chegou ao servidor" : "resposta perdida"})`,
    );
    if (OWN_PATH.includes(call.kind)) call.reject(new TypeError("Failed to fetch"));
    else if (REVALIDATES.includes(call.kind)) this.formSettled(call, false);
    this.finishQueue(call);
    return true;
  }

  /**
   * Fechar, cancelar ou reabrir terminou: o formulário destrava; deu certo, a página renderiza de
   * novo.
   */
  formSettled(call: Call, ok: boolean) {
    const m = this.mount;
    if (!m || m.id !== call.mountId || m.lockedBy !== call.id) return;
    m.lockedBy = null;
    if (ok && call.snapshot && !call.discarded) {
      this.note(
        `${call.kind} concluído: a página renderiza de novo (retrato @${call.snapshot.renderedAt})`,
      );
      this.applyRebase(call.snapshot);
    }
  }

  /**
   * "Fechar chamada" terminou (closed: a resposta chegou, e a chamada fechou). O formulário destrava e não
   * oferece fechar de novo, e a página nova é pedida, também com a pessoa já fora da chamada (RollWorkspace).
   */
  closeSettled(call: Call, closed: boolean) {
    // A página que recarregou não ouve mais nada.
    if (call.epoch !== this.epoch) return;
    const m = this.mount?.id === call.mountId ? this.mount : null;
    if (m?.lockedBy === call.id) m.lockedBy = null;
    if (!closed) return;
    if (m) m.props = { ...m.props, canClose: false };
    this.count(m ? "fechou:na-chamada" : "fechou:fora-dela");
    this.note(`fechada (#${call.id}): a página nova é pedida`);
    this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
  }

  // ------------------------------------------------------------ páginas (RollCall)

  doMount(snap: Snap, how: string, fresh: boolean) {
    this.count(`monta:${how}`);
    this.mount = { id: ++this.seq.mount, props: snap.props, lockedBy: null, changed: false };
    this.learnSession(snap);
    const kept = loadQueue(this.storage, this.user, SESSION, 0);
    this.aloneAt = snap.renderedAt;
    this.store.open(SESSION, {
      label: {
        userId: this.user,
        slug: SLUG,
        href: `/app/${SLUG}/attendance/${SESSION}`,
        title: "Treino (fictício), 18/12",
        startTime: "19:00",
        endTime: "20:00",
      },
      initial: initRollState(snap.groups, {
        renderedAt: snap.renderedAt,
        cancelled: snap.cancelled,
        closed: snap.closed,
        canSend: snap.props.canEdit,
        changedAt: snap.changedAt,
      }),
      groups: snap.groups,
      renderedAt: snap.renderedAt,
      cancelled: snap.cancelled,
      closed: snap.closed,
      canSend: snap.props.canEdit,
      changedAt: snap.changedAt,
      send: this.makeSend(),
      read: this.makeRead(),
    });
    this.aloneAt = null;
    // A página nova só soube agora das marcações que a anterior deixou sem resposta: para ela, uma
    // delas ainda pode gravar depois deste retrato.
    if (this.openedIn !== this.epoch)
      for (const m of kept) {
        this.learnedAt.set(m.studentId, snap.renderedAt);
        if (this.heldByLock(m)) this.count("sozinha:a-trava-segurou");
        const st = this.state();
        const told = !st || st.rows[m.studentId] || st.cancelled || m.status === null;
        if (!told && !st.lost.some((mark) => mark.studentId === m.studentId))
          this.fail("I2-lista", `${this.key(m.studentId)} não está na página nova, sem aviso`);
      }
    this.openedIn = this.epoch;
    if (fresh) {
      this.bfRoll = snap;
      this.bfValid = true;
    }
    this.note(
      `monta a chamada (${how}) com retrato @${snap.renderedAt}${snap.cancelled ? " cancelada" : ""}`,
    );
    this.afterSnapshot(snap, fresh);
    // A tela confere já o banco quando a página é mais velha que o que ela leu, ou com falha.
    const st = this.state();
    if (st && (st.snapshotAt > snap.renderedAt || rollSync(st).failed > 0)) this.startReading();
  }

  /** Outra pessoa mudou o aluno desta marcação parada, e a linha pergunta em vez de sair sozinha. */
  heldByLock(m: { studentId: string }): boolean {
    const row = this.state()?.rows[m.studentId];
    return row?.failure?.system === "changed" && this.lastWrite.get(m.studentId)?.by === "other";
  }

  /** A chamada sai da tela; com marcações feitas, o refresh entra na fila quando a fila esvazia. */
  unmount() {
    const m = this.mount;
    if (!m) return;
    this.mount = null;
    this.reading = null;
    this.store.close(SESSION);
    if (m.changed) {
      void this.store.idle(SESSION).then(() => {
        this.note("(fila da chamada vazia: router.refresh() entra na fila do Next)");
        this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
      });
    }
  }

  /**
   * Um retrato novo na tela. `read`: veio da leitura da tela aberta, e a página do Next não muda. A lista de
   * alunos, se for outra, espera a da tela parar (settleSaved, Fechar chamada).
   */
  applyRebase(snap: Snap, read?: { clock: Record<string, number> | undefined }) {
    if (!this.mount) return;
    this.count("rebase");
    this.store.dispatch(SESSION, {
      type: "rebase",
      groups: snap.groups,
      renderedAt: snap.renderedAt,
      cancelled: snap.cancelled,
      closed: snap.closed,
      canSend: read ? this.mount.props.canEdit : snap.props.canEdit,
      changedAt: snap.changedAt,
      clock: read?.clock,
      hold: true,
    });
    if (this.state()?.list) this.count("lista:espera-parar");
    if (!read) {
      this.mount.props = snap.props;
      this.bfRoll = snap;
      this.bfValid = true;
    }
    this.note(`rebase com retrato @${snap.renderedAt}${snap.cancelled ? " cancelada" : ""}`);
    this.afterSnapshot(snap, true);
  }

  /**
   * A página recarrega (F5, ou o celular devolve uma aba descartada), com a conta `user` na sessão
   * depois disso (outra conta: "Sair", que recarrega, e outra pessoa entra). A memória da página
   * some; o sessionStorage da aba fica. As requisições no ar ficam órfãs; o que estava só na fila
   * do Next não sai mais. Se a chamada estava na tela, ela monta de novo com um retrato novo, e a
   * fila guardada volta às linhas e espera a primeira leitura (roll-store.ts: resume).
   */
  reloadPage(user: string = this.user, orphansArrive = true) {
    const wasMounted = this.mount !== null;
    const kept = new Set(loadQueue(this.storage, this.user, SESSION, 0).map((m) => m.studentId));
    // As falhas eram da memória da página (o navegador perguntou antes de recarregar): a escolha
    // que não estava mais a caminho se perde. A que estava a caminho sai de novo.
    const st = this.state();
    if (st)
      for (const row of failedRows(st))
        if (!kept.has(row.studentId)) this.intent.delete(row.studentId);
    // Outra pessoa: as escolhas de quem saiu não são dela.
    if (user !== this.user) this.intent.clear();
    if (kept.size > 0 && user === this.user) this.count("recarregar-com-fila");
    for (const c of this.calls) {
      if (c.client === "queued") {
        // Só estava na fila do Next: não sai mais.
        c.client = "settled";
        c.server = "lost";
      } else if (c.client === "inflight") {
        if (c.server === "arrived") c.client = "orphan";
        else if (c.server === "none") {
          // Já tinha saído inteira (chega agora, antes de tudo da página nova) ou se perdeu.
          if (OWN_PATH.includes(c.kind) && orphansArrive) {
            c.client = "orphan";
            this.arrive(c);
          } else {
            c.client = "settled";
            c.server = "lost";
          }
        } else {
          // Já processada: a resposta não volta para ninguém.
          c.client = "settled";
          c.respLost = true;
        }
      }
    }
    this.queue = [];
    this.needsRefresh = false;
    this.bfRoll = null;
    this.bfValid = false;
    this.mount = null;
    this.reading = null;
    this.queueRead = null;
    this.epoch += 1;
    if (user !== this.user) this.userSince = this.epoch;
    this.user = user;
    this.sessionUser = user;
    this.sentSeq.clear();
    this.unknownReq.clear();
    // O que a página nova vai retomar (a de outra conta é apagada ao abrir a chamada).
    this.resumed = new Set(
      loadQueue(this.storage, user, SESSION, 0).map((m) => `${m.studentId}|${m.seq}`),
    );
    // A de "Marcar todos presentes" continua sendo dela depois de recarregar.
    const queued = new Set(loadQueue(this.storage, user, SESSION, 0).map((m) => m.studentId));
    for (const id of this.fromAll) if (!queued.has(id)) this.fromAll.delete(id);
    this.store = this.newStore();
    this.count("recarregar");
    this.note(
      `a página recarrega${wasMounted ? " na chamada" : ""} (conta ${user === USER ? "A" : "B"})`,
    );
    if (wasMounted) this.doMount(this.takeSnapshot(), "recarregar", true);
  }

  // ------------------------------------------------------------ a pessoa (roll-call.tsx)

  canUi(): boolean {
    const m = this.mount;
    return !!m && m.props.canEdit && m.lockedBy === null;
  }

  /** O que um toque no aluno muda para o mundo: a escolha, e o que a tela sabia do banco nele. */
  tapped(id: string, status: AttendanceStatus | null) {
    this.intent.set(id, status);
    this.touched.add(id);
    this.alone.delete(id);
    this.fromAll.delete(id);
    this.decidedMs.set(id, this.ms);
    const st = this.state();
    const row = st?.rows[id];
    this.tapSaw.set(id, row?.saved ?? null);
    this.tapAsOf.set(id, Math.max(st?.snapshotAt ?? 0, row?.confirmedAt ?? 0));
    this.tapChangedAt.set(id, this.clientChangedAt);
  }

  submit(entries: MarkEntry[], waited = false) {
    if (entries.length === 0) return;
    const request = this.store.nextRequest();
    this.store.dispatch(SESSION, { type: "request", request, entries, keepPlace: waited });
    this.mount!.changed = true;
    for (const e of entries) this.tapped(e.studentId, e.status);
    this.note(
      `pedido r${request}: ${entries.map((e) => `${this.key(e.studentId)}=${short(e.status)}`).join(" ")}`,
    );
    this.sends += 1;
    this.store.send(
      SESSION,
      entries.map((e) => ({ ...e, request })),
    );
  }

  handleMark(id: string, status: AttendanceStatus) {
    const row = this.state()?.rows[id];
    if (!row) return;
    const what = markTapAction(row, status);
    this.note(`toque ${this.key(id)} ${short(status)} -> ${what}`);
    if (what === "send") this.submit([{ studentId: id, status }]);
    else if (what === "dismiss") {
      this.store.dispatch(SESSION, { type: "dismissFailure", studentId: id });
      this.intent.set(id, row.saved);
      this.touched.add(id);
    }
  }

  editableIds(state: RollState): string[] {
    return [...state.order.main, ...state.order.onLeave, ...state.order.others];
  }

  // ------------------------------------------------------------ passos

  /** Escolhe a próxima ação possível agora, com peso (para gerar sequências). */
  pick(rand: () => number): Act {
    const acts: [Act, number][] = [];
    const add = (a: Act, w: number) => acts.push([a, w * (this.cfg.weights?.[a.t] ?? 1)]);
    const r = (n: number) => Math.floor(rand() * n);
    const st = this.state();
    const m = this.mount;
    if (this.canUi() && st) {
      add({ t: "tap", i: r(8), s: r(3) }, 20);
      if (unmarkedMainIds(st).length > 0) add({ t: "markAll" }, 3);
      if (failedRows(st).length > 0) add({ t: "retry", k: r(8) }, 7);
      if (retryAllRows(st).length > 1) add({ t: "retryAll" }, 3);
      add({ t: "addDropIn", i: r(2) }, 4);
      if (st.order.dropIns.length > 0) add({ t: "removeDropIn", k: r(4) }, 4);
      if (clearableRows(st).length > 0) add({ t: "clearAll" }, 3);
      const sync = rollSync(st);
      if (m!.props.canClose && sync.pending === 0) add({ t: "close" }, 1);
      if (m!.props.canClose && sync.failed > 0) add({ t: "beforeClose" }, 3);
      // Só há o que cancelar antes de qualquer marcação: quando dá, a chance é maior.
      if (m!.props.canCancel && !hasAnyMark(st)) add({ t: "cancel" }, 8);
    }
    if (m && m.lockedBy === null && m.props.canReopen) add({ t: "reopen" }, 8);
    if (m && st && Object.values(st.rows).some((x) => x.sync === "saved"))
      add({ t: "settleSaved" }, 1);
    if (m && m.lockedBy === null && st) add({ t: "search" }, 1);
    const inflight = this.inflight();
    if (inflight.length > 0) {
      add({ t: "fast", k: r(4) }, 14);
      add({ t: "netFail", k: r(4) }, 4);
      add({ t: "serverError", k: r(4) }, 1);
      if (inflight.some((c) => c.server === "none")) add({ t: "arrive", k: r(4) }, 4);
      if (inflight.some((c) => c.server === "processed" && !c.respLost))
        add({ t: "respond", k: r(4) }, 5);
    }
    if (this.arrived().length > 0) add({ t: "process" }, 5);
    add({ t: "reload", s: r(8) }, 2);
    add({ t: "time", ms: 1_000 }, 2);
    if (inflight.some((c) => c.kind === "record")) add({ t: "time", ms: 21_000 }, 6);
    add({ t: "time", ms: 300_000 }, 1);
    const hp = this.headPage();
    if (hp) add({ t: hp.snap ? "deliver" : "render" }, 8);
    if (this.queueRead) {
      add({ t: "checkBack" }, 14);
      add({ t: "checkLost" }, 2);
    }
    if (this.reading) {
      add({ t: "readBack" }, 14);
      add({ t: "readLost" }, 1);
    } else if (this.canRead()) add({ t: "read" }, 4);
    if (m) {
      add({ t: "leave" }, 5);
      add({ t: "rerender" }, 2);
    } else if (!(hp && hp.kind === "go")) {
      add({ t: "go" }, 5);
      add({ t: "back" }, 3);
    }
    if (this.cfg.external) {
      add({ t: "other", i: r(6), s: r(4) }, 2);
      add({ t: "archive", i: r(6) }, 1);
      if (this.sessionStatus === "open") add({ t: "extClose" }, 1);
      // Só dá para cancelar sem nenhuma marcação no banco: quando dá, a chance é maior.
      if (this.sessionStatus === "open" && this.db.size === 0) add({ t: "extRedo" }, 6);
      if (!this.windowExpired) add({ t: "expire" }, 1);
    }
    let total = 0;
    for (const [, w] of acts) total += w;
    let x = rand() * total;
    for (const [a, w] of acts) {
      x -= w;
      if (x <= 0) return a;
    }
    return acts[acts.length - 1]![0];
  }

  pickCall(list: Call[], k: number): Call | null {
    if (list.length === 0) return null;
    return [...list].sort((a, b) => a.id - b.id)[k % list.length]!;
  }

  async apply(a: Act) {
    this.step += 1;
    this.checkLost = false;
    this.touched.clear();
    this.gaveWay.clear();
    this.confirmedNow.clear();
    let before = this.failuresNow();
    if (this.logging) this.log.push(`${this.step}. ${JSON.stringify(a)}`);
    const st = this.state();
    const noticed = this.noticesNow();
    let released = false;
    switch (a.t) {
      case "tap": {
        if (!this.canUi() || !st) break;
        const ids = this.editableIds(st);
        if (ids.length > 0) this.handleMark(ids[a.i % ids.length]!, STATUSES[a.s % 3]!);
        break;
      }
      case "markAll":
        if (this.canUi() && unmarkedMainIds(st!).length > 0) this.markAll();
        break;
      case "checkBack":
        await this.answerQueueRead();
        break;
      case "checkLost":
        if (this.queueRead) this.loseQueueRead();
        break;
      case "retry": {
        if (!this.canUi() || !st) break;
        const rows = failedRows(st);
        if (rows.length === 0) break;
        this.retry(rows[a.k % rows.length]!.studentId);
        break;
      }
      case "retryAll":
        if (this.canUi() && st && retryAllRows(st).length > 1) this.retry("all");
        break;
      case "addDropIn": {
        if (!this.canUi() || !st) break;
        const s = this.students.find((x) => x.key === DROP_KEYS[a.i % 2])!;
        if (st.rows[s.id]) {
          this.handleMark(s.id, "present");
          break;
        }
        const request = this.store.nextRequest();
        this.store.dispatch(SESSION, {
          type: "addDropIn",
          request,
          student: { id: s.id, fullName: s.name, registrationNumber: s.reg, minor: false },
        });
        this.mount!.changed = true;
        this.tapped(s.id, "present");
        this.note(`incluir avulso ${s.key} r${request}`);
        this.sends += 1;
        this.store.send(SESSION, [{ studentId: s.id, status: "present", request }]);
        break;
      }
      case "removeDropIn": {
        if (!this.canUi() || !st) break;
        const ids = st.order.dropIns;
        if (ids.length === 0) break;
        const row = st.rows[ids[a.k % ids.length]!]!;
        const what = removeDropInAction(row);
        this.note(`remover avulso ${this.key(row.studentId)} -> ${what}`);
        if (what === "send") this.submit([{ studentId: row.studentId, status: null }]);
        else if (what === "discard") {
          this.store.dispatch(SESSION, { type: "discardRow", studentId: row.studentId });
          this.intent.delete(row.studentId);
          this.touched.add(row.studentId);
        }
        break;
      }
      case "clearAll": {
        // clearMarks (roll-call.tsx): as recusadas saem da tela, o resto vai ao banco.
        if (!this.canUi() || !st) break;
        const rows = clearableRows(st);
        if (rows.length === 0) break;
        for (const { studentId, group } of refusedUnmarkedRows(st)) {
          const type = group === "dropIns" ? "discardRow" : "dismissFailure";
          this.store.dispatch(SESSION, { type, studentId });
          if (type === "discardRow") this.intent.delete(studentId);
          else this.intent.set(studentId, null);
          this.touched.add(studentId);
        }
        this.count("desfazer-marcacoes");
        this.note(`Desfazer marcações: ${rows.map((row) => this.key(row.studentId)).join(" ")}`);
        this.submit(rows.map(({ studentId }) => ({ studentId, status: null })));
        break;
      }
      case "settleSaved":
        // O tempo de "Salvo" passa, e a lista fica parada.
        if (!this.mount) break;
        this.store.dispatch(SESSION, { type: "settleSaved" });
        this.releaseList();
        released = true;
        break;
      case "search":
        if (this.mount && this.mount.lockedBy === null && st)
          this.newCall("search", { mountId: this.mount.id });
        break;
      case "beforeClose": {
        if (!this.canUi() || !this.mount!.props.canClose) break;
        this.releaseList();
        released = true;
        if (this.readForButton()) this.sendBeforeClosing();
        break;
      }
      case "close": {
        const m = this.mount;
        if (!m || !this.canUi() || !m.props.canClose || !st || rollSync(st).pending > 0) break;
        this.releaseList();
        released = true;
        const call = this.newCall("close", {
          mountId: m.id,
          resolve: (result) => this.closeSettled(call, result.ok),
          reject: () => this.closeSettled(call, false),
        });
        m.lockedBy = call.id;
        setTimeout(() => this.cut(call), ROLL_SEND_TIMEOUT_MS);
        this.note(`Fechar chamada: #${call.id}`);
        break;
      }
      case "cancel": {
        const m = this.mount;
        if (!m || !this.canUi() || !m.props.canCancel || !st || hasAnyMark(st)) break;
        const call = this.newCall("cancel", { mountId: m.id });
        m.lockedBy = call.id;
        this.note(`Cancelar aula: #${call.id}`);
        break;
      }
      case "reopen": {
        const m = this.mount;
        if (!m || m.lockedBy !== null || !m.props.canReopen) break;
        const call = this.newCall("reopen", { mountId: m.id });
        m.lockedBy = call.id;
        this.note(`Reabrir aula: #${call.id}`);
        break;
      }
      case "fast": {
        const call = this.pickCall(this.inflight(), a.k);
        if (!call) break;
        this.arrive(call);
        this.processUpTo(call);
        this.respond(call);
        break;
      }
      case "arrive": {
        const call = this.pickCall(
          this.inflight().filter((c) => c.server === "none"),
          a.k,
        );
        if (call) this.arrive(call);
        break;
      }
      case "process": {
        const call = this.arrived()[0];
        if (call) this.doProcess(call);
        break;
      }
      case "respond": {
        const call = this.pickCall(
          this.inflight().filter((c) => c.server === "processed" && !c.respLost),
          a.k,
        );
        if (call) this.respond(call);
        break;
      }
      case "netFail": {
        const call = this.pickCall(this.inflight(), a.k);
        if (call) this.netFail(call);
        break;
      }
      case "serverError": {
        // Erro sem a chave do banco antes da RPC (exceção, 500): nada gravado, sem resposta útil.
        const call = this.pickCall(
          this.inflight().filter((c) => c.kind === "record"),
          a.k,
        );
        if (!call) break;
        if (call.server === "none") this.arrive(call);
        if (call.server === "arrived" && this.arrived()[0] === call) {
          call.server = "processed";
          call.result = { ok: false, error: "Não foi possível concluir a ação. Tente de novo." };
          this.note(`servidor responde #${call.id} com erro sem chave (nada gravado)`);
          this.respond(call);
        }
        break;
      }
      case "time":
        if (this.cutsOutsideModel(a.ms)) break;
        this.note(`(o tempo passa ${a.ms / 1000} s)`);
        await vi.advanceTimersByTimeAsync(a.ms);
        break;
      case "leave":
        if (!this.mount) break;
        this.preempt();
        this.unmount();
        this.note("sai da chamada (link para outra página da academia)");
        this.startHead();
        break;
      case "go": {
        if (this.mount) break;
        const hp = this.headPage();
        if (hp && hp.kind === "go") break;
        this.preempt();
        this.queue.unshift({ page: { id: ++this.seq.page, kind: "go", snap: null } });
        this.note("toca no link da chamada (navegação)");
        break;
      }
      case "back": {
        if (this.mount) break;
        const hp = this.headPage();
        if (hp && hp.kind === "go") break;
        this.preempt();
        if (this.bfRoll && this.bfValid) {
          this.doMount(this.bfRoll, "voltar do navegador, retrato do cache", false);
          this.startHead();
        } else {
          // Cache invalidado: o voltar busca a página no servidor (como um link).
          this.queue.unshift({ page: { id: ++this.seq.page, kind: "go", snap: null } });
          this.note("voltar do navegador sem cache válido: a página é buscada de novo");
        }
        break;
      }
      case "rerender":
        if (!this.mount) break;
        this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
        this.note("a página da chamada vai renderizar de novo (revalidação)");
        break;
      case "render": {
        const hp = this.headPage();
        if (!hp || hp.snap) break;
        this.processOrphans();
        if (hp.kind === "refresh") this.bfValid = false; // refreshReducer: invalidateBfCache()
        hp.snap = this.takeSnapshot();
        this.note(`servidor renderiza a página (${hp.kind}) @${hp.snap.renderedAt}`);
        break;
      }
      case "deliver": {
        const hp = this.headPage();
        if (!hp || !hp.snap) break;
        this.queue.shift();
        if (hp.kind === "go") {
          if (!this.mount) this.doMount(hp.snap, "link, retrato novo", true);
        } else if (this.mount) {
          this.applyRebase(hp.snap);
        }
        this.startHead();
        break;
      }
      case "read":
        this.startReading();
        break;
      case "readBack": {
        const reading = this.reading;
        this.reading = null;
        if (reading) this.screenReadBack(reading);
        break;
      }
      case "readLost":
        this.reading = null;
        break;
      case "other": {
        if (!this.cfg.external) break;
        const s = this.students[a.i % this.students.length]!;
        const status = a.s % 4 === 3 ? null : STATUSES[a.s % 4]!;
        if (this.sessionStatus === "cancelled") break;
        if (status === null) {
          if (!this.db.has(s.id)) break;
        } else if (!this.db.has(s.id) && (s.archived || !ELIGIBLE.includes(s.status))) break;
        else if (!s.enrolled && status !== "present") break;
        const at = ++this.clock;
        if (status === null) this.db.delete(s.id);
        else this.db.set(s.id, { status, dropIn: !s.enrolled });
        this.lastWrite.set(s.id, { by: "other", callId: 0, clock: at });
        this.externalAt.set(s.id, at);
        this.note(`outro aparelho grava ${s.key}=${short(status)} @${at}`);
        break;
      }
      case "archive": {
        if (!this.cfg.external) break;
        const s = this.students[a.i % this.students.length]!;
        s.archived = !s.archived;
        const at = ++this.clock;
        this.externalAt.set(s.id, at);
        this.note(`outro aparelho ${s.archived ? "arquiva" : "desarquiva"} ${s.key} @${at}`);
        break;
      }
      case "extClose":
        if (!this.cfg.external || this.sessionStatus !== "open") break;
        this.closeSession("other", 0);
        this.note("outro aparelho fecha a chamada");
        break;
      case "extRedo":
        if (!this.cfg.external || this.sessionStatus !== "open" || this.db.size > 0) break;
        this.setSession("cancelled");
        this.setSession("open");
        ++this.clock;
        this.count("outro-aparelho:cancela-e-reabre");
        this.note("outro aparelho cancela a aula e a reabre");
        break;
      case "expire":
        if (!this.cfg.external || this.windowExpired) break;
        this.windowExpired = true;
        for (const s of this.students) this.externalAt.set(s.id, this.clock);
        this.note("o prazo de 48 h do professor termina");
        break;
      case "reload":
        // s: as órfãs chegam (par) ou se perdem (ímpar); 7: outra conta entra na aba ("Sair").
        if (a.s % 8 === 7) {
          this.count("troca-de-conta");
          this.reloadPage(this.user === USER ? OTHER_USER : USER, true);
        } else this.reloadPage(this.user, a.s % 2 === 0);
        // As falhas da página que recarregou se perderam de propósito (I2 não vale neste passo).
        before = new Map();
        break;
    }
    await settle();
    this.checkStep(before);
    if (!released) this.checkPlaces(noticed);
  }

  // ------------------------------------------------------------ invariantes

  /** Os alunos com um aviso de falha na tela, também o que só guarda o lugar, e a ordem das linhas, nesta visita à chamada. */
  noticesNow(): { mountId: number; ids: string[]; order: RollState["order"] | undefined } {
    const st = this.mount ? this.state() : null;
    const ids = Object.values(st?.rows ?? {}).filter(noticeOf);
    return { mountId: this.mount?.id ?? 0, ids: ids.map((r) => r.studentId), order: st?.order };
  }

  /**
   * P (a lista não anda sozinha): o aviso de falha só libera o lugar na linha com um toque nela, com a
   * lista parada, com a aula cancelada ou com a chamada montando de novo. E a linha de quem ninguém tocou só
   * entra, sai ou troca de lugar nessas mesmas horas (o avulso sai quando a remoção dele é confirmada).
   */
  checkPlaces(noticed: { mountId: number; ids: string[]; order: RollState["order"] | undefined }) {
    const st = this.state();
    if (!st || this.mount?.id !== noticed.mountId || st.cancelled) return;
    for (const id of noticed.ids) {
      const row = st.rows[id];
      if (row && !noticeOf(row) && !this.touched.has(id))
        this.fail("P-lugar", `o aviso de ${this.key(id)} saiu, e as linhas de baixo subiram`);
    }
    for (const group of ["main", "onLeave"] as const) {
      const before = noticed.order?.[group].join();
      if (before !== undefined && before !== st.order[group].join())
        this.fail("P-linhas", `as linhas de ${group} mudaram com a pessoa na lista`);
    }
  }

  failuresNow(): Map<string, { status: AttendanceStatus | null; unsure: boolean }> {
    const map = new Map<string, { status: AttendanceStatus | null; unsure: boolean }>();
    const st = this.state();
    if (!st) return map;
    for (const row of failedRows(st))
      map.set(row.studentId, { status: row.failure!.status, unsure: row.failure!.unsure });
    return map;
  }

  /** Alguma requisição com o aluno ainda pode mudar o banco (na fila, no ar ou no servidor). */
  aliveAtServer(id: string): boolean {
    return this.calls.some(
      (c) =>
        c.kind === "record" &&
        c.entries.some((e) => e.studentId === id) &&
        (c.server === "arrived" || (c.server === "none" && c.client !== "settled")),
    );
  }

  /** A fila desta chamada ainda espera uma requisição com o aluno. */
  unsettled(id: string): boolean {
    return this.calls.some(
      (c) =>
        c.kind === "record" &&
        c.senderId === this.currentSender &&
        c.entries.some((e) => e.studentId === id) &&
        c.client === "inflight",
    );
  }

  lastCommitClock(id: string): number {
    return this.lastWrite.get(id)?.clock ?? 0;
  }

  /** A linha parada: nada a caminho, sem falha e sem dúvida. A tela diz "é isto que está salvo". */
  atRest(row: RollRow): boolean {
    return (row.sync === "idle" || row.sync === "saved") && row.failure === null && !isUnsure(row);
  }

  /**
   * O banco mudou por outro caminho que a aba ainda não viu num retrato: outro aparelho, ou faltas
   * do fechamento depois do último retrato.
   */
  foreignUnknown(id: string): boolean {
    const w = this.lastWrite.get(id);
    if (w && w.by !== "record" && w.clock > this.knownUpTo) return true;
    return this.cfg.external && (this.externalAt.get(id) ?? 0) > this.knownUpTo;
  }

  /**
   * O que a chamada fica sabendo da aula por este retrato. Um mais velho que o último (a volta pelo
   * navegador), com a aula na mesma situação, não traz nada: ela já leu coisa mais nova.
   */
  learnSession(snap: Snap) {
    const same = snap.cancelled === this.clientCancelled && snap.closed === this.clientClosed;
    if (snap.renderedAt < this.knownUpTo && same) return;
    this.clientCancelled = snap.cancelled;
    this.clientClosed = snap.closed;
    this.clientChangedAt = snap.changedAt;
  }

  afterSnapshot(snap: Snap, fresh: boolean) {
    this.learnSession(snap);
    this.knownUpTo = Math.max(this.knownUpTo, snap.renderedAt);
    // A tela mostrou a aula cancelada, sem marcação: o que a pessoa tinha escolhido nela (e o banco
    // não tem) não vale mais, nem com a aula reaberta.
    if (snap.cancelled) this.intent.clear();
    const st = this.state();
    // T-todos: quem só entrou em "Marcar todos presentes" não vira pergunta quando outra pessoa o marcou. A linha fica
    // com o que está no sistema, e o que a pessoa escolheu em massa não vale para ele.
    for (const id of this.fromAll) {
      const row = st?.rows[id];
      if (!row) continue;
      if (row.failure?.system === "changed" && row.saved !== null)
        this.fail("T-todos", `${this.key(id)} pergunta, e só "Marcar todos" o marcou`);
      // Também a que veio de um toque de antes de a página recarregar: escolhida para o aluno, vale mais que a em massa.
      const theirs = this.markIn(snap, id)?.status;
      if (!theirs || theirs === "present" || row.sync !== "idle" || row.shown !== row.saved)
        continue;
      this.count("marcar-todos:deu-lugar");
      this.fromAll.delete(id);
      this.gaveWay.add(id);
      this.intent.set(id, row.shown);
    }
    if (!st || !fresh) return;
    // I3 (a dúvida acaba): retrato novo, feito depois da última gravação da linha, e nada vivo
    // que ainda possa gravar o aluno: a dúvida tem de acabar.
    for (const row of Object.values(st.rows)) {
      if (!isUnsure(row)) continue;
      const id = row.studentId;
      if (this.aliveAtServer(id) || this.unsettled(id)) continue;
      if (this.lastCommitClock(id) >= snap.renderedAt) continue;
      if ((this.externalAt.get(id) ?? 0) >= snap.renderedAt) continue;
      // Retrato feito com uma requisição do aluno ainda podendo gravar: ele não sabe dela.
      if (snap.alive.includes(id)) continue;
      // Retrato feito antes de a chamada saber que a requisição terminou sem resposta: para a
      // chamada, ela ainda podia gravar depois dele.
      if (snap.renderedAt <= (this.learnedAt.get(id) ?? 0)) continue;
      // Retrato feito antes de a requisição sair (a marcação não espera mais a página em trânsito
      // na fila do Next): ele não tem como saber o que aconteceu com ela.
      if (
        this.calls.some(
          (c) =>
            c.kind === "record" &&
            c.entries.some((e) => e.studentId === id) &&
            c.sentClock >= snap.renderedAt,
        )
      )
        continue;
      this.fail(
        "I3-retrato",
        `${this.key(id)} continua em dúvida depois do retrato @${snap.renderedAt}, sem nada vivo (${JSON.stringify(row)})`,
      );
    }
  }

  checkStep(before: Map<string, { status: AttendanceStatus | null; unsure: boolean }>) {
    const st = this.state();
    // S (estrutura): falha ⟺ "failed".
    for (const row of Object.values(st?.rows ?? {})) {
      if ((row.sync === "failed") !== (row.failure !== null)) {
        this.fail(
          "S-falha",
          `${this.key(row.studentId)} sync=${row.sync} failure=${JSON.stringify(row.failure)}`,
        );
      }
      if (row.failure && row.place) this.fail("S-lugar", `${this.key(row.studentId)} tem os dois`);
    }
    // I2 (nenhuma falha some em silêncio): a falha só sai da tela quando a marcação foi salva,
    // quando a pessoa mexeu na linha, com a aula cancelada ou com o banco mudado por outro
    // aparelho. A falha de desfazer também sai quando o banco tem a falta do fechamento: ela só
    // nasce em quem já estava sem marcação, que é o que a pessoa pediu. O que a linha mostra aí é
    // com I1.
    for (const [id, f] of before) {
      const row = st?.rows[id];
      if (row && row.sync === "failed" && row.failure) {
        if (
          row.failure.status !== f.status &&
          !this.touched.has(id) &&
          this.intent.get(id) !== row.failure.status
        ) {
          this.fail(
            "I2-troca",
            `a falha de ${this.key(id)} passou de ${short(f.status)} para ${short(row.failure.status)} sem toque`,
          );
        }
        continue;
      }
      if (this.touched.has(id)) continue;
      // A linha saiu da lista com a marcação sem resposta: a tela diz que ela não entrou.
      const told = !st || row || st.cancelled || !f.unsure || f.status === null;
      if (!told && !st.lost.some((mark) => mark.studentId === id))
        this.fail("I2-lista", `${this.key(id)} saiu da lista com ${short(f.status)}, sem aviso`);
      else if (!told) this.count("lista:saiu-com-marcacao");
      if (row && row.sync === "pending" && row.shown === f.status) continue; // a fila reenvia a mesma
      if (this.dbStatus(id) === f.status || this.sessionStatus === "cancelled") continue;
      if (this.gaveWay.has(id)) continue;
      if (this.cfg.external && (this.externalAt.get(id) ?? 0) > 0) continue;
      if (f.status === null && this.lastWrite.get(id)?.by === "close") continue;
      this.fail(
        "I2",
        `a falha de ${this.key(id)} (${f.unsure ? "Sem confirmação" : "Não salvo"}: ${short(f.status)}) sumiu; o banco tem ${short(this.dbStatus(id))}`,
      );
    }
    // I6 (o aviso): fora da chamada, a marcação da pessoa que ficou sem confirmação está no aviso
    // do topo, também depois de recarregar; e o aviso nunca fala do que não está guardado nem na
    // memória.
    const kept = loadQueue(this.storage, this.user, SESSION, 0).length;
    const rolls = leftRollsOf(this.store.getLeftRolls(), { slug: SLUG, userId: this.user });
    if (this.mount ? rolls.length > 0 : rolls.length === 0 && kept > 0) {
      this.fail(
        "I6",
        `chamada ${this.mount ? "na" : "fora da"} tela: ${JSON.stringify(rolls)}, ${kept} na aba`,
      );
    }
    if (!this.mount) {
      const [roll] = rolls;
      if (roll?.stored !== undefined && roll.stored !== kept)
        this.fail("I6", `o aviso conta ${roll.stored}, a aba guarda ${kept}`);
      if (roll?.stored !== undefined) this.count("aviso-da-fila-guardada");
    }
    if (kept > 0 && !this.store.hasUnsaved())
      this.fail("I6", `${kept} marcação guardada, e recarregar ou fechar não pergunta`);
    if (!this.mount || !st) return;
    // I1 (a tela parada diz a verdade): a linha sem nada a caminho, sem falha e sem dúvida mostra o
    // que o banco tem; e mostra a última escolha da pessoa, se ninguém mais mexeu no aluno.
    for (const row of Object.values(st.rows)) {
      if (!this.atRest(row)) continue;
      const id = row.studentId;
      const db = this.dbStatus(id);
      if (row.shown !== db) {
        if (this.foreignUnknown(id)) continue;
        this.fail(
          "I1",
          `${this.key(id)} aparece salvo como ${short(row.shown)}, o banco tem ${short(db)} (${JSON.stringify(row)})`,
        );
        continue;
      }
      const w = this.lastWrite.get(id);
      if (
        this.intent.has(id) &&
        this.intent.get(id) !== row.shown &&
        (!w || w.by === "record") &&
        !this.cfg.external &&
        this.sessionStatus !== "cancelled"
      ) {
        this.fail(
          "I1-escolha",
          `${this.key(id)} mostra ${short(row.shown)} como salvo, mas a última escolha foi ${short(this.intent.get(id))}`,
        );
      }
    }
    // I1 (linha que falta): o banco tem marcação gravada por esta aba de quem não aparece na chamada.
    for (const [id] of this.db) {
      if (st.rows[id] || this.lastWrite.get(id)?.by !== "record" || this.foreignUnknown(id))
        continue;
      this.fail(
        "I1-sumiu",
        `${this.key(id)} tem ${short(this.dbStatus(id))} no banco e não aparece na chamada`,
      );
    }
    // I3 (a dúvida acaba): gravação confirmada, tão nova quanto toda requisição do aluno que ficou
    // sem resposta, e nada mais vivo para o aluno: a dúvida acaba. (Uma confirmada mais velha que
    // uma sem resposta não diz nada: o banco pode ter ficado com a mais nova e ignorado a velha.)
    for (const [id, request] of this.confirmedNow) {
      const row = st.rows[id];
      if (!row || !isUnsure(row) || this.aliveAtServer(id) || this.unsettled(id)) continue;
      if (request < (this.unknownReq.get(id) ?? 0)) continue;
      this.fail(
        "I3-gravacao",
        `${this.key(id)} teve gravação confirmada, nada mais vivo, e continua em dúvida (${JSON.stringify(row)})`,
      );
    }
  }

  // ------------------------------------------------------------ fim: tudo termina, e confere

  quiet(): boolean {
    return (
      this.queue.length === 0 &&
      !this.queueRead &&
      !this.calls.some((c) => c.client !== "settled") &&
      !this.calls.some((c) => c.server === "arrived")
    );
  }

  async senderIdle(): Promise<boolean> {
    let done = false;
    void this.store.idle(SESSION).then(() => {
      done = true;
    });
    await settle();
    return done;
  }

  /** Tudo o que está no ar termina (chega, é processado e responde), páginas incluídas. */
  async settleAll() {
    for (let i = 0; i < 400 && !this.violation; i += 1) {
      if (this.quiet() && (await this.senderIdle())) break;
      const hp = this.headPage();
      if (hp) await this.apply({ t: hp.snap ? "deliver" : "render" });
      else if (this.queueRead) await this.apply({ t: "checkBack" });
      else if (this.arrived().length > 0) await this.apply({ t: "process" });
      else {
        const first = this.inflight().sort((a, b) => a.id - b.id)[0];
        if (first)
          await this.apply(first.server === "none" ? { t: "arrive", k: 0 } : { t: "fast", k: 0 });
        else await this.apply({ t: "time", ms: 1_000 });
      }
    }
  }

  async drain() {
    if (this.logging)
      this.log.push("--- fim: tudo o que está no ar termina (chega, é processado e responde) ---");
    await this.settleAll();
    if (this.violation) return;
    // I5 (a fila nunca trava): quando toda requisição termina, a fila esvazia.
    if (!(this.quiet() && (await this.senderIdle()))) {
      this.fail(
        "I5",
        `a fila não parou: ${JSON.stringify(this.calls.filter((c) => c.client !== "settled").map((c) => [c.id, c.client, c.server]))}`,
      );
      return;
    }
    // De volta à chamada (retrato novo), se estiver fora dela.
    if (!this.mount) {
      await this.apply({ t: "go" });
      await this.apply({ t: "render" });
      await this.apply({ t: "deliver" });
    }
    // O que a chamada mandou ao montar termina também.
    await this.settleAll();
    if (this.violation) return;
    const st = this.state()!;
    for (const row of Object.values(st.rows)) {
      if (row.sync === "pending")
        this.fail("I5", `${this.key(row.studentId)} continua "Salvando…" com a fila parada`);
    }
    if (this.violation) return;
    // R (o envio sozinho acontece): com a rede boa, uma leitura manda o que podia sair, e a seguinte
    // não acha mais nada parado.
    for (let i = 0; i < 2 && !this.violation; i += 1) {
      this.reading = null;
      await this.apply({ t: "read" });
      await this.apply({ t: "readBack" });
      if (i > 0 && !rollIsQuiet(this.state()!)) this.fail("R", "saiu sozinha de novo, já salva");
      await this.settleAll();
    }
    for (const row of this.canUi() ? rowsToResend(this.state()!) : [])
      this.fail("R", `${this.key(row.studentId)} continua parada com a rede boa`);
    if (this.violation) return;
    // Retrato novo com tudo parado: a dúvida acabou, e a tela é o banco.
    if (this.logging) this.log.push("--- retrato novo com tudo parado ---");
    await this.apply({ t: "rerender" });
    await this.apply({ t: "render" });
    await this.apply({ t: "deliver" });
    await this.apply({ t: "settleSaved" });
    if (this.violation) return;
    const fin = this.state()!;
    for (const row of Object.values(fin.rows)) {
      const id = row.studentId;
      if (isUnsure(row))
        this.fail("I3-fim", `${this.key(id)} em dúvida com tudo parado e retrato novo`);
      if (row.shown !== this.dbStatus(id))
        this.fail(
          "I1-fim",
          `${this.key(id)} mostra ${short(row.shown)}, o banco tem ${short(this.dbStatus(id))}`,
        );
      if (row.sync === "failed" && row.failure && row.failure.status === this.dbStatus(id)) {
        this.fail(
          "I2-falha-velha",
          `${this.key(id)} oferece ${short(row.failure.status)}, que o banco já tem`,
        );
      }
    }
    for (const [id] of this.db)
      if (!fin.rows[id])
        this.fail("I1-fim", `${this.key(id)} está no banco e não aparece na chamada`);
    this.checkOrder();
  }

  /**
   * I4 (ordem): nenhuma marcação mais velha da aba vence uma mais nova no banco. Os números de
   * requisição crescem na aba inteira; para cada aluno, a gravação que ficou no banco tem de ser a
   * da requisição mais nova que chegou a gravar (senão, uma antiga chegou depois e venceu).
   */
  checkOrder() {
    // Por página (remetente): os números de requisição recomeçam quando a página recarrega.
    const byStudent = new Map<string, { req: number; status: AttendanceStatus | null }[]>();
    const lastSender = new Map<string, number>();
    for (const c of this.commits) {
      const call = this.calls.find((x) => x.id === c.callId)!;
      lastSender.set(c.studentId, call.senderId);
    }
    for (const c of this.commits) {
      const call = this.calls.find((x) => x.id === c.callId)!;
      if (call.senderId !== lastSender.get(c.studentId)) continue;
      const entry = call.batch?.find((e) => e.studentId === c.studentId);
      if (!entry) continue;
      const list = byStudent.get(c.studentId) ?? [];
      list.push({ req: entry.request, status: c.status });
      byStudent.set(c.studentId, list);
    }
    for (const [id, list] of byStudent) {
      if (this.lastWrite.get(id)?.by !== "record") continue;
      const last = list[list.length - 1]!;
      const newest = list.reduce((a, b) => (b.req > a.req ? b : a));
      if (
        newest.req > last.req &&
        newest.status !== last.status &&
        this.dbStatus(id) === last.status
      ) {
        this.fail(
          "I4",
          `${this.key(id)}: r${last.req}=${short(last.status)} (mais velha) gravou depois de r${newest.req}=${short(newest.status)} e ficou no banco`,
        );
      }
    }
  }
}
