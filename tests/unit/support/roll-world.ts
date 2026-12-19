// Mundo falso para o teste de modelo da chamada (tests/unit/attendance-roll-model.test.ts). O
// código da chamada é o REAL (rollReducer dentro de createRollStore, que usa createRollSender);
// em volta dele, este arquivo imita o resto do sistema, do jeito que ele se comporta de verdade:
// - banco: record_attendance (tudo ou nada; marcação NOVA só para aluno não arquivado e
//   experimental, ativo ou afastado; avulso só "presente"; status null apaga; aula cancelada e
//   prazo do professor recusam), recordAttendanceAction antes dela (sessão e usuário da chamada) e
//   o instante do servidor depois da gravação (`at`), close_session (faltas para quem ficou sem
//   marcação, menos afastados e arquivados) e cancel_session (só sem marcação);
// - rede em fases: a requisição sai do navegador, chega ao servidor, é processada e a resposta
//   volta; ou a conexão cai antes de chegar, ou depois de o servidor processar ("rede limpa");
// - fila de Server Actions do Next 16.5 (node_modules/next/dist/client/components/
//   app-router-instance.js): uma ação por vez; a navegação descarta a cabeça da fila (que continua
//   no ar e ainda resolve a promessa) e as seguintes saem depois dela; router.refresh() entra no
//   fim da fila; a ação que revalida (fechar, cancelar) invalida o cache de voltar/avançar;
// - páginas: a chamada sai da tela (link), volta por link (retrato novo, renderizado e entregue em
//   dois passos, com marcações gravadas no meio) ou pelo voltar do navegador (retrato do cache de
//   voltar/avançar, um por endereço, com o instante antigo), e renderiza de novo na tela
//   (revalidação), como RollCall faz (open, close, rebase, refresh ao sair depois de marcar);
// - a pessoa toca exatamente como os manipuladores de src/components/classes/roll-call.tsx;
// - relógio falso (vi.useFakeTimers) para o tempo-limite de 20 s de cada requisição;
// - outro aparelho (marca, arquiva, fecha a chamada) e o fim do prazo de 48 h do professor.
//
// Limitação conhecida, fora do modelo de propósito (decisão pendente do fundador, ROLL3-02 e
// ROLL3-03): a resposta de uma marcação nunca se perde depois de ela ser gravada enquanto uma
// página da chamada estava em trânsito (renderizada e ainda não entregue), e o servidor processa
// na ordem de chegada. Nesses dois casos só o banco sabe a ordem (número de requisição por aba,
// gravado e devolvido no retrato): sem isso, a aba toma um retrato feito antes da gravação como
// prova de que ela não entrou. Ver canLoseResponse.
import { vi } from "vitest";

import {
  failedRows,
  hasAnyMark,
  initRollState,
  isUnsure,
  markTapAction,
  type OutboxEntry,
  removeDropInAction,
  retriableRows,
  retryEntries,
  type RollEntry,
  rollHasHung,
  type RollGroupsInput,
  type RollRow,
  type RollState,
  rollSync,
  type SendTiming,
  unmarkedMainIds,
} from "@/components/classes/roll-state";
import { createRollStore, type RollStore } from "@/components/classes/roll-store";
import type { AttendanceStatus } from "@/lib/classes/domain";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { buildRoll, type RollStudentInput } from "@/lib/classes/roll";
import type { StudentStatus } from "@/lib/students/domain";

// ---------------------------------------------------------------- ganchos do remetente

/**
 * O teste embrulha o createRollSender REAL (vi.mock) só para saber qual envio é de qual fila e o
 * que aconteceu com ele ("answer", "hang", "late"), com os números de requisição de cada marcação.
 */
export type SenderTap = {
  onCreate: (senderId: number) => void;
  onSend: (senderId: number) => void;
  onResult: (
    senderId: number,
    batch: OutboxEntry[],
    result: RecordAttendanceResult,
    timing: SendTiming,
  ) => void;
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
};

export type Act =
  | { t: "tap"; i: number; s: number }
  | { t: "markAll" }
  | { t: "retry"; k: number }
  | { t: "retryAll" }
  | { t: "addDropIn"; i: number }
  | { t: "removeDropIn"; k: number }
  | { t: "settleSaved" }
  | { t: "search" }
  | { t: "close" }
  | { t: "cancel" }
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
  | { t: "other"; i: number; s: number }
  | { t: "archive"; i: number }
  | { t: "extClose" }
  | { t: "expire" };

export type Violation = { cat: string; step: number; msg: string };

// ---------------------------------------------------------------- constantes do mundo

export const SESSION = "eeeeeeee-0000-4000-8000-0000000000a1";
export const USER = "dddddddd-0000-4000-8000-0000000000a1";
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

type Props = { canEdit: boolean; canClose: boolean; canCancel: boolean };

/** Retrato da página da chamada (getSessionRoll), com o instante do servidor em que foi feito. */
export type Snap = {
  renderedAt: number;
  groups: RollGroupsInput;
  cancelled: boolean;
  props: Props;
};

type Kind = "record" | "close" | "cancel" | "search";

export type Call = {
  id: number;
  kind: Kind;
  /** record: a fila da chamada (remetente) que mandou. */
  senderId: number;
  entries: RollEntry[];
  /** record: o envio com os números de requisição (vem do remetente). */
  batch: OutboxEntry[] | null;
  /** close e cancel: a chamada montada que pediu (o formulário trava a chamada). */
  mountId: number;
  client: "queued" | "inflight" | "settled";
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
  /** close e cancel: a página renderizada pela ação que revalida. */
  snapshot: Snap | null;
  respLost: boolean;
  hang: boolean;
  late: boolean;
  /** Alunos cuja linha contou esta requisição em `hung` (o tempo-limite chegou com a linha). */
  hungStudents: string[];
};

type Page = { id: number; kind: "go" | "refresh"; snap: Snap | null };
type QItem = { call: Call; page?: undefined } | { page: Page; call?: undefined };

type Mount = { id: number; props: Props; lockedBy: number | null; changed: boolean };

type Write = { by: "record" | "close" | "other"; callId: number; clock: number };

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
  db = new Map<string, { status: AttendanceStatus; dropIn: boolean }>();
  lastWrite = new Map<string, Write>();
  /** Gravações de marcação feitas por esta aba, na ordem do banco. */
  commits: { studentId: string; callId: number; status: AttendanceStatus | null; clock: number }[] =
    [];
  sessionStatus: "open" | "closed" | "cancelled" = "open";
  windowExpired = false;
  students = baseStudents();
  calls: Call[] = [];
  /** Fila de Server Actions e navegações do Next (a cabeça é a que está andando). */
  queue: QItem[] = [];
  store: RollStore = createRollStore();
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
  /** Gravação desta fila confirmada neste passo (qualquer momento: resposta, tardia). */
  confirmedNow = new Set<string>();
  currentSender = 0;
  sendingSender = 0;
  lastCallBySender = new Map<number, Call>();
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
    };
    tap.onSend = (id) => {
      this.sendingSender = id;
    };
    tap.onResult = (id, batch, result, timing) => this.onSenderResult(id, batch, result, timing);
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
      })),
    });
    const cancelled = this.sessionStatus === "cancelled";
    const canEdit = !cancelled && !(this.cfg.external && this.windowExpired);
    return {
      renderedAt,
      groups: {
        main: roll.main,
        onLeave: roll.onLeave,
        dropIns: roll.dropIns,
        others: roll.others,
      },
      cancelled,
      props: {
        canEdit,
        canClose: canEdit && this.sessionStatus === "open",
        canCancel: canEdit && this.sessionStatus === "open" && this.db.size === 0,
      },
    };
  }

  /**
   * Alguma página da chamada está em trânsito: renderizada no servidor e ainda não aplicada pela
   * aba (navegação ou refresh na cabeça da fila do Next, ou fechar/cancelar já processado com a
   * resposta a caminho).
   */
  inTransit(): boolean {
    if (this.queue.some((q) => q.page?.snap)) return true;
    return this.calls.some(
      (c) =>
        (c.kind === "close" || c.kind === "cancel") &&
        c.snapshot !== null &&
        c.client === "inflight" &&
        !c.respLost,
    );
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

  /** O `send` que a chamada passa a rollStore.open: recordAttendanceAction da aula. */
  makeSend() {
    return (entries: RollEntry[]) =>
      new Promise<RecordAttendanceResult>((resolve, reject) => {
        const call = this.newCall("record", {
          senderId: this.sendingSender,
          entries,
          resolve,
          reject,
        });
        this.lastCallBySender.set(call.senderId, call);
        this.note(
          `envio #${call.id} [${entries.map((e) => `${this.key(e.studentId)}=${short(e.status)}`).join(" ")}]${call.client === "queued" ? " (na fila do Next)" : ""}`,
        );
      });
  }

  newCall(
    kind: Kind,
    o: {
      senderId?: number;
      entries?: RollEntry[];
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
      batch: null,
      mountId: o.mountId ?? 0,
      client: "queued",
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
      hang: false,
      late: false,
      hungStudents: [],
    };
    this.calls.push(call);
    this.enqueue({ call });
    return call;
  }

  onSenderResult(
    senderId: number,
    batch: OutboxEntry[],
    result: RecordAttendanceResult,
    timing: SendTiming,
  ) {
    const call = this.lastCallBySender.get(senderId);
    if (!call) {
      this.fail("MODELO", `resultado sem envio (remetente ${senderId})`);
      return;
    }
    const same =
      call.entries.length === batch.length &&
      call.entries.every(
        (e, i) => e.studentId === batch[i]!.studentId && e.status === batch[i]!.status,
      );
    if (!same) this.fail("MODELO", `resultado ${timing} não bate com o último envio #${call.id}`);
    this.count(`fila:${timing}:${result.ok ? "ok" : result.code ? "recusa" : "sem-resposta"}`);
    if (timing === "late" && !result.ok && result.code && batch.length > 1)
      this.count("isolamento-depois-do-tempo-limite");
    call.batch = batch;
    if (timing === "hang") {
      call.hang = true;
      // O estado já recebeu o evento (o embrulho chama o gancho depois): quem contou em `hung`.
      const st = this.state();
      call.hungStudents =
        st && !st.cancelled ? batch.map((e) => e.studentId).filter((id) => st.rows[id]) : [];
    } else if (timing === "late") {
      call.late = true;
    }
    const label = result.ok
      ? `ok@${result.at}`
      : result.code
        ? `recusa(${result.code})`
        : "sem resposta";
    this.note(
      `fila: ${timing} #${call.id} ${label} [${batch.map((e) => `${this.key(e.studentId)}=${short(e.status)}/r${e.request}`).join(" ")}]`,
    );
    if (result.ok && senderId === this.currentSender)
      for (const e of batch) this.confirmedNow.add(e.studentId);
  }

  /** recordAttendanceAction + record_attendance, como o servidor faria agora. */
  rpc(call: Call): RecordAttendanceResult {
    const refuse = (code: string): RecordAttendanceResult => ({
      ok: false,
      error: `Recusado (${code}).`,
      code,
    });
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
    const commit = ++this.clock;
    for (const e of call.entries) {
      const s = this.student(e.studentId);
      if (e.status === null) this.db.delete(e.studentId);
      else this.db.set(e.studentId, { status: e.status, dropIn: !s.enrolled });
      this.lastWrite.set(e.studentId, { by: "record", callId: call.id, clock: commit });
      this.commits.push({
        studentId: e.studentId,
        callId: call.id,
        status: e.status,
        clock: commit,
      });
    }
    call.committed = true;
    call.committedInTransit = this.inTransit();
    // Date.now() depois da gravação (recordAttendanceAction).
    return { ok: true, saved: call.entries.length, at: ++this.clock };
  }

  closeSession(by: "close" | "other", callId: number) {
    const at = ++this.clock;
    for (const s of this.students) {
      if (!s.enrolled || s.archived || !CLOSE_ABSENT.includes(s.status) || this.db.has(s.id))
        continue;
      this.db.set(s.id, { status: "absent", dropIn: false });
      this.lastWrite.set(s.id, { by, callId, clock: at });
      if (by === "other") this.externalAt.set(s.id, at);
    }
    this.sessionStatus = "closed";
  }

  doProcess(call: Call) {
    call.server = "processed";
    switch (call.kind) {
      case "record":
        call.result = this.rpc(call);
        break;
      case "close":
        if (this.sessionStatus === "cancelled")
          call.result = { ok: false, error: "cancelada", code: "session_cancelled" };
        else if (this.cfg.external && this.windowExpired)
          call.result = { ok: false, error: "prazo", code: "correction_window_expired" };
        else {
          if (this.sessionStatus === "open") this.closeSession("close", call.id);
          call.result = { ok: true, saved: 0 };
          call.snapshot = this.takeSnapshot();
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
          this.sessionStatus = "cancelled";
          ++this.clock;
          call.result = { ok: true, saved: 0 };
        }
        if (call.result.ok) call.snapshot = this.takeSnapshot();
        break;
      case "search":
        call.result = { ok: true, saved: 0 };
        break;
    }
    this.count(`servidor:${call.kind}:${call.result!.ok ? "ok" : "recusa"}`);
    if (call.discarded) this.count("servidor-processa-acao-descartada");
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

  arrive(call: Call): boolean {
    if (call.server !== "none" || call.client !== "inflight") return false;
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
    if (call.kind === "record") call.resolve(call.result!);
    else if (call.kind === "close" || call.kind === "cancel") {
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
    if (call.kind === "record") call.reject(new TypeError("Failed to fetch"));
    else if (call.kind === "close" || call.kind === "cancel") this.formSettled(call, false);
    this.finishQueue(call);
    return true;
  }

  /** Fechar ou cancelar terminou: o formulário destrava; deu certo, a página renderiza de novo. */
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

  // ------------------------------------------------------------ páginas (RollCall)

  doMount(snap: Snap, how: string, fresh: boolean) {
    this.count(`monta:${how}`);
    this.mount = { id: ++this.seq.mount, props: snap.props, lockedBy: null, changed: false };
    this.store.open(SESSION, {
      label: {
        userId: USER,
        slug: SLUG,
        href: `/app/${SLUG}/attendance/${SESSION}`,
        title: "Treino (fictício), 18/12",
        startTime: "19:00",
        endTime: "20:00",
      },
      initial: initRollState(snap.groups, {
        renderedAt: snap.renderedAt,
        cancelled: snap.cancelled,
      }),
      groups: snap.groups,
      renderedAt: snap.renderedAt,
      cancelled: snap.cancelled,
      send: this.makeSend(),
    });
    if (fresh) {
      this.bfRoll = snap;
      this.bfValid = true;
    }
    this.note(
      `monta a chamada (${how}) com retrato @${snap.renderedAt}${snap.cancelled ? " cancelada" : ""}`,
    );
    this.afterSnapshot(snap, fresh);
  }

  /** A chamada sai da tela; com marcações feitas, o refresh entra na fila quando a fila esvazia. */
  unmount() {
    const m = this.mount;
    if (!m) return;
    this.mount = null;
    this.store.close(SESSION);
    if (m.changed) {
      void this.store.idle(SESSION).then(() => {
        this.note("(fila da chamada vazia: router.refresh() entra na fila do Next)");
        this.enqueue({ page: { id: ++this.seq.page, kind: "refresh", snap: null } });
      });
    }
  }

  applyRebase(snap: Snap) {
    if (!this.mount) return;
    this.count("rebase");
    this.store.dispatch(SESSION, {
      type: "rebase",
      groups: snap.groups,
      renderedAt: snap.renderedAt,
      cancelled: snap.cancelled,
    });
    this.mount.props = snap.props;
    this.bfRoll = snap;
    this.bfValid = true;
    this.note(`rebase com retrato @${snap.renderedAt}${snap.cancelled ? " cancelada" : ""}`);
    this.afterSnapshot(snap, true);
  }

  // ------------------------------------------------------------ a pessoa (roll-call.tsx)

  canUi(): boolean {
    const m = this.mount;
    return !!m && m.props.canEdit && m.lockedBy === null;
  }

  submit(entries: RollEntry[]) {
    if (entries.length === 0) return;
    const request = this.store.nextRequest();
    this.store.dispatch(SESSION, { type: "request", request, entries });
    this.mount!.changed = true;
    for (const e of entries) {
      this.intent.set(e.studentId, e.status);
      this.touched.add(e.studentId);
    }
    this.note(
      `pedido r${request}: ${entries.map((e) => `${this.key(e.studentId)}=${short(e.status)}`).join(" ")}`,
    );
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

  /** A busca de avulso e a inclusão ficam paradas com uma requisição no ar depois do tempo-limite. */
  searchOpen(state: RollState): boolean {
    return !rollHasHung(state);
  }

  // ------------------------------------------------------------ passos

  /** Escolhe a próxima ação possível agora, com peso (para gerar sequências). */
  pick(rand: () => number): Act {
    const acts: [Act, number][] = [];
    const add = (a: Act, w: number) => acts.push([a, w]);
    const r = (n: number) => Math.floor(rand() * n);
    const st = this.state();
    const m = this.mount;
    if (this.canUi() && st) {
      add({ t: "tap", i: r(8), s: r(3) }, 20);
      if (unmarkedMainIds(st).length > 0) add({ t: "markAll" }, 3);
      const retriable = retriableRows(st).length;
      if (retriable > 0) add({ t: "retry", k: r(8) }, 7);
      if (retriable > 1) add({ t: "retryAll" }, 3);
      if (this.searchOpen(st)) add({ t: "addDropIn", i: r(2) }, 4);
      if (st.order.dropIns.length > 0) add({ t: "removeDropIn", k: r(4) }, 4);
      const sync = rollSync(st);
      if (m!.props.canClose && sync.pending === 0 && !rollHasHung(st)) add({ t: "close" }, 1);
      // Só há o que cancelar antes de qualquer marcação: quando dá, a chance é maior.
      if (m!.props.canCancel && !hasAnyMark(st)) add({ t: "cancel" }, 8);
    }
    if (m && st && Object.values(st.rows).some((x) => x.sync === "saved"))
      add({ t: "settleSaved" }, 1);
    if (m && m.lockedBy === null && st && this.searchOpen(st)) add({ t: "search" }, 1);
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
    add({ t: "time", ms: 1_000 }, 2);
    if (this.calls.some((c) => c.kind === "record" && c.client !== "settled" && !c.hang))
      add({ t: "time", ms: 21_000 }, 6);
    add({ t: "time", ms: 300_000 }, 1);
    const hp = this.headPage();
    if (hp) add({ t: hp.snap ? "deliver" : "render" }, 8);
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
    this.touched.clear();
    this.confirmedNow.clear();
    const before = this.failuresNow();
    if (this.logging) this.log.push(`${this.step}. ${JSON.stringify(a)}`);
    const st = this.state();
    switch (a.t) {
      case "tap": {
        if (!this.canUi() || !st) break;
        const ids = this.editableIds(st);
        if (ids.length > 0) this.handleMark(ids[a.i % ids.length]!, STATUSES[a.s % 3]!);
        break;
      }
      case "markAll":
        if (this.canUi() && st)
          this.submit(
            unmarkedMainIds(st).map((studentId) => ({ studentId, status: "present" as const })),
          );
        break;
      case "retry": {
        if (!this.canUi() || !st) break;
        const rows = retriableRows(st);
        if (rows.length === 0) break;
        const row = rows[a.k % rows.length]!;
        this.submit([{ studentId: row.studentId, status: row.failure!.status }]);
        break;
      }
      case "retryAll":
        if (this.canUi() && st && retriableRows(st).length > 1) this.submit(retryEntries(st));
        break;
      case "addDropIn": {
        if (!this.canUi() || !st || !this.searchOpen(st)) break;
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
        this.intent.set(s.id, "present");
        this.touched.add(s.id);
        this.note(`incluir avulso ${s.key} r${request}`);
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
      case "settleSaved":
        if (this.mount) this.store.dispatch(SESSION, { type: "settleSaved" });
        break;
      case "search":
        if (this.mount && this.mount.lockedBy === null && st && this.searchOpen(st))
          this.newCall("search", { mountId: this.mount.id });
        break;
      case "close": {
        const m = this.mount;
        if (
          !m ||
          !this.canUi() ||
          !m.props.canClose ||
          !st ||
          rollSync(st).pending > 0 ||
          rollHasHung(st)
        )
          break;
        const call = this.newCall("close", { mountId: m.id });
        m.lockedBy = call.id;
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
      case "expire":
        if (!this.cfg.external || this.windowExpired) break;
        this.windowExpired = true;
        for (const s of this.students) this.externalAt.set(s.id, this.clock);
        this.note("o prazo de 48 h do professor termina");
        break;
    }
    await settle();
    this.checkStep(before);
  }

  // ------------------------------------------------------------ invariantes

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
        (c.client !== "settled" || (c.hang && !c.late)),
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

  afterSnapshot(snap: Snap, fresh: boolean) {
    this.knownUpTo = Math.max(this.knownUpTo, snap.renderedAt);
    const st = this.state();
    if (!st || !fresh) return;
    // I3 (a dúvida acaba): retrato novo, feito depois da última gravação da linha, e nada vivo
    // que ainda possa gravar o aluno: a dúvida tem de acabar.
    for (const row of Object.values(st.rows)) {
      if (!isUnsure(row)) continue;
      const id = row.studentId;
      if (this.aliveAtServer(id) || this.unsettled(id)) continue;
      if (this.lastCommitClock(id) >= snap.renderedAt) continue;
      if ((this.externalAt.get(id) ?? 0) >= snap.renderedAt) continue;
      this.fail(
        "I3-retrato",
        `${this.key(id)} continua em dúvida depois do retrato @${snap.renderedAt}, sem nada vivo (${JSON.stringify(row)})`,
      );
    }
  }

  checkStep(before: Map<string, { status: AttendanceStatus | null; unsure: boolean }>) {
    const st = this.state();
    if (st) {
      for (const row of Object.values(st.rows)) {
        // S (estrutura): falha ⟺ "failed"; `hung` conta exatamente as requisições desta fila que
        // passaram do tempo-limite e ainda não terminaram.
        if ((row.sync === "failed") !== (row.failure !== null)) {
          this.fail(
            "S-falha",
            `${this.key(row.studentId)} sync=${row.sync} failure=${JSON.stringify(row.failure)}`,
          );
        }
        const expected = this.calls.filter(
          (c) =>
            c.kind === "record" &&
            c.senderId === this.currentSender &&
            c.hang &&
            !c.late &&
            c.hungStudents.includes(row.studentId),
        ).length;
        if (row.hung !== expected)
          this.fail("S-hung", `${this.key(row.studentId)} hung=${row.hung}, esperado ${expected}`);
        // S (estrutura): com a requisição ainda no ar, a linha está "a caminho" (a escolha mais nova
        // espera na fila) ou mostra a falha sem confirmação; nunca parece parada e salva. É isso que
        // deixa a tela honesta mesmo onde o código não olha `hung` (a fila manda uma por vez).
        if (
          row.hung > 0 &&
          !st.cancelled &&
          row.sync !== "pending" &&
          !(row.sync === "failed" && row.failure?.unsure)
        ) {
          this.fail(
            "S-presa",
            `${this.key(row.studentId)} tem requisição no ar e aparece ${row.sync} (${JSON.stringify(row)})`,
          );
        }
      }
    }
    // I2 (nenhuma falha some em silêncio): a falha só sai da tela quando a marcação foi salva, quando
    // a pessoa mexeu na linha, com a aula cancelada ou com o banco mudado por outro aparelho.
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
      if (row && row.sync === "pending" && row.shown === f.status) continue; // a fila reenvia a mesma
      if (this.dbStatus(id) === f.status || this.sessionStatus === "cancelled") continue;
      if (this.cfg.external && (this.externalAt.get(id) ?? 0) > 0) continue;
      this.fail(
        "I2",
        `a falha de ${this.key(id)} (${f.unsure ? "Sem confirmação" : "Não salvo"}: ${short(f.status)}) sumiu; o banco tem ${short(this.dbStatus(id))}`,
      );
    }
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
    // I3 (a dúvida acaba): gravação confirmada e nada mais vivo para o aluno: a dúvida acaba.
    for (const id of this.confirmedNow) {
      const row = st.rows[id];
      if (!row || !isUnsure(row) || this.aliveAtServer(id) || this.unsettled(id)) continue;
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

  async drain() {
    if (this.logging)
      this.log.push("--- fim: tudo o que está no ar termina (chega, é processado e responde) ---");
    for (let i = 0; i < 400 && !this.violation; i += 1) {
      if (this.quiet() && (await this.senderIdle())) break;
      const hp = this.headPage();
      if (hp) await this.apply({ t: hp.snap ? "deliver" : "render" });
      else if (this.arrived().length > 0) await this.apply({ t: "process" });
      else {
        const first = this.inflight().sort((a, b) => a.id - b.id)[0];
        if (first)
          await this.apply(first.server === "none" ? { t: "arrive", k: 0 } : { t: "fast", k: 0 });
        else await this.apply({ t: "time", ms: 1_000 });
      }
    }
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
    for (let i = 0; i < 20 && !this.quiet() && !this.violation; i += 1) {
      const hp = this.headPage();
      if (!hp) break;
      await this.apply({ t: hp.snap ? "deliver" : "render" });
    }
    if (this.violation) return;
    const st = this.state()!;
    for (const row of Object.values(st.rows)) {
      if (row.sync === "pending")
        this.fail("I5", `${this.key(row.studentId)} continua "Salvando…" com a fila parada`);
      if (row.hung !== 0)
        this.fail("I5", `${this.key(row.studentId)} continua com hung=${row.hung} com nada no ar`);
    }
    if (this.violation) return;
    // Retrato novo com tudo parado: a dúvida acabou, e a tela é o banco.
    if (this.logging) this.log.push("--- retrato novo com tudo parado ---");
    await this.apply({ t: "rerender" });
    await this.apply({ t: "render" });
    await this.apply({ t: "deliver" });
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
    const byStudent = new Map<string, { req: number; status: AttendanceStatus | null }[]>();
    for (const c of this.commits) {
      const call = this.calls.find((x) => x.id === c.callId)!;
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
