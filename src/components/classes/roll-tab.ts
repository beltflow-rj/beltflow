import { ATTENDANCE_STATUSES, type AttendanceStatus } from "@/lib/classes/domain";

// Aba da chamada no navegador (defesa contra a inversão de marcações, docs/sprints/
// ATTENDANCE_ORDERING_PLAN.md, migration 20261222000100). Sem React e sem servidor (testado em
// tests/unit/attendance-roll-tab.test.ts). O sessionStorage é desta aba do navegador: sobrevive a
// recarregar a página, mas não passa para outra aba (só "Duplicar aba" copia tudo; ver nextSeq).
// - id de aba: um UUID por (aba, usuário). Outra conta na mesma aba ganha outro id, e o banco
//   recusa uma marcação com o id de aba de outra conta (session_changed);
// - número de sequência (seq): só cresce na aba. Cada marcação nova leva um seq novo; mandar de novo
//   a MESMA marcação ("Tentar de novo", reenvio depois de recarregar) leva o mesmo. O banco ignora,
//   por aula, aluno e aba, a marcação com seq menor ou igual ao último aplicado;
// - fila guardada: as marcações ainda a caminho de cada chamada, para recomeçar o envio depois de
//   recarregar a página. Só a conta que as fez as manda. O rótulo da aula vai junto (turma, dia e
//   horário, sem nome de aluno), para o aviso do topo dizer de qual chamada elas são.
// Com o sessionStorage fora do ar (modo privado antigo, cota cheia), tudo continua na memória da
// página: a ordem dentro da página vale, só não sobrevive a recarregar.

/** O pedaço do Storage que a aba usa (o sessionStorage do navegador, ou um falso nos testes). */
export type RollStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
};

/** Id e último seq da aba de um usuário. */
export type TabRecord = { tabId: string; seq: number };

/** Marcação mais velha desta aba, sem resposta no toque seguinte: pode ter chegado ao banco. */
export type OwnMark = { status: AttendanceStatus | null; seq: number };

/**
 * O que a aba guarda do toque até o banco confirmar a marcação. É a trava do envio sozinho: com ela,
 * a tela sabe se outra pessoa mudou o aluno depois do toque (systemView, roll-state.ts).
 */
export type MarkTap = {
  /**
   * O que o banco tinha do aluno no toque, até onde esta tela sabia. Uma leitura posterior não mexe
   * aqui: senão, na segunda leitura, a marcação de outra pessoa passaria pela de antes do toque.
   */
  before: AttendanceStatus | null;
  /** As marcações desta aba para o aluno que estavam sem resposta no toque, da mais velha à mais nova. */
  mine: OwnMark[];
  /** Quando foi o toque, no relógio do aparelho (ms). */
  at: number;
  /** Quantas vezes a marcação já saiu sozinha depois dele. */
  sends: number;
  /** A última mudança da aula que a tela conhecia no toque (SessionRoll: changedAt). */
  changedAt?: string;
  /** Veio de "Marcar todos presentes": só vale para quem continua sem marcação no banco (gaveWay, em roll-state.ts). */
  all?: true;
};

/** Quantas a aba guarda por aluno (`mine`): só o vaivém de toques sem sinal passa disso. */
const OWN_MARKS_MAX = 20;

/** Marcação ainda a caminho, guardada para recomeçar o envio depois de recarregar a página. */
export type PersistedMark = {
  studentId: string;
  status: AttendanceStatus | null;
  seq: number;
  /** O toque que a pediu. Sem ele (guardada por uma versão anterior), ela não sai sozinha. */
  tap?: MarkTap;
  /** Avulso incluído agora: o retrato depois de recarregar ainda não o traz, e a linha é refeita. */
  dropIn?: { fullName: string; registrationNumber: number; minor: boolean };
};

/** A chamada de uma fila guardada, como o aviso a nomeia depois de a página recarregar. */
export type QueueLabel = { slug: string; title: string; startTime: string; endTime: string };

/** Fila guardada na aba: de quem, de qual chamada e quantas marcações sem confirmação. */
export type SavedQueue = { userId: string; sessionId: string; label: QueueLabel; marks: number };

const TAB_PREFIX = "beltflow.roll-tab.v1.";
const QUEUE_PREFIX = "beltflow.roll-queue.v1.";

/**
 * Por quanto tempo depois do toque uma marcação guardada vale. Depois disso ela é descartada sem
 * enviar: uma marcação de horas atrás chegando de repente surpreenderia mais do que ajudaria (a
 * pessoa já saiu do tatame). Com a tela aberta esse tempo todo, ela fica à vista e só sai no toque.
 */
export const QUEUE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O sessionStorage desta aba, ou null quando o navegador não deixa usar. */
export function browserStorage(): RollStorage | null {
  try {
    if (typeof window === "undefined") return null;
    const storage = window.sessionStorage;
    const probe = `${TAB_PREFIX}probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function read(storage: RollStorage | null, key: string): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function write(storage: RollStorage | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Cota cheia ou modo privado: fica só na memória da página.
  }
}

function remove(storage: RollStorage | null, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Sem acesso ao armazenamento: nada a apagar.
  }
}

/** As chaves guardadas na aba (vazio sem acesso ao armazenamento). */
function storedKeys(storage: RollStorage | null): string[] {
  const keys: string[] = [];
  if (!storage) return keys;
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key) keys.push(key);
    }
  } catch {
    return [];
  }
  return keys;
}

function isSeq(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/** UUID v4 novo. `crypto.randomUUID` só existe em contexto seguro; getRandomValues, sempre. */
export function newTabId(): string {
  const c = globalThis.crypto;
  if (typeof c.randomUUID === "function") {
    try {
      return c.randomUUID();
    } catch {
      // Contexto inseguro (http fora de localhost): cai no getRandomValues abaixo.
    }
  }
  const bytes = c.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Id e último seq guardados da aba do usuário (null: nada guardado, ou guardado com defeito). */
export function readTab(storage: RollStorage | null, userId: string): TabRecord | null {
  const value = read(storage, `${TAB_PREFIX}${userId}`);
  if (!value || typeof value !== "object") return null;
  const { tabId, seq } = value as { tabId?: unknown; seq?: unknown };
  if (typeof tabId !== "string" || !UUID.test(tabId)) return null;
  if (seq !== 0 && !isSeq(seq)) return null;
  return { tabId: tabId.toLowerCase(), seq };
}

export function writeTab(storage: RollStorage | null, userId: string, record: TabRecord): void {
  write(storage, `${TAB_PREFIX}${userId}`, record);
}

/**
 * O seq da próxima marcação nova: maior que o último da aba e, no mínimo, o relógio do aparelho
 * em ms. O relógio não é necessário para a ordem dentro da aba (o último guardado já garante), mas
 * deixa duas abas com o mesmo id ("Duplicar aba" copia o sessionStorage) com números diferentes,
 * na ordem dos toques: entre elas vale a última marcação tocada, como entre dois aparelhos, em vez
 * de uma ignorar a outra por empate.
 */
export function nextSeq(last: number, now: number): number {
  return Math.max(last + 1, Math.floor(now));
}

function queueKey(userId: string, sessionId: string): string {
  return `${QUEUE_PREFIX}${userId}.${sessionId}`;
}

/** Guarda as marcações a caminho da chamada, com o rótulo dela (vazia: apaga). */
export function saveQueue(
  storage: RollStorage | null,
  userId: string,
  sessionId: string,
  marks: readonly PersistedMark[],
  now: number,
  label?: QueueLabel,
): void {
  const key = queueKey(userId, sessionId);
  if (marks.length === 0) remove(storage, key);
  else write(storage, key, { savedAt: now, label, marks });
}

function isMarkStatus(value: unknown): value is AttendanceStatus | null {
  return value === null || ATTENDANCE_STATUSES.some((status) => status === value);
}

function isOwnMark(value: unknown): value is OwnMark {
  if (!value || typeof value !== "object") return false;
  const { status, seq } = value as Record<string, unknown>;
  return isMarkStatus(status) && isSeq(seq);
}

function parseTap(value: unknown): MarkTap | null {
  if (!value || typeof value !== "object") return null;
  const { before, mine, at, sends, changedAt, all } = value as Record<string, unknown>;
  if (!isMarkStatus(before) || !Array.isArray(mine) || !mine.every(isOwnMark)) return null;
  if (typeof at !== "number" || (sends !== 0 && !isSeq(sends))) return null;
  return {
    before,
    mine: mine.map(({ status, seq }) => ({ status, seq })),
    at,
    sends,
    ...(typeof changedAt === "string" ? { changedAt } : {}),
    ...(all === true ? { all } : {}),
  };
}

/**
 * O toque de uma marcação, feito em `now`: `saved` é o que a linha sabe do banco agora, e `last`, a
 * marcação do aluno que a aba ainda guardava sem confirmação (com o mesmo seq, é ela de novo).
 * `changedAt`: a última mudança da aula que a tela conhece. `all`: veio de "Marcar todos presentes", e a mesma
 * marcação de novo continua vindo de lá.
 */
export function newTap(
  saved: AttendanceStatus | null,
  last: PersistedMark | undefined,
  seq: number,
  now: number,
  changedAt?: string,
  all?: true,
): MarkTap {
  const older = last?.tap?.mine ?? [];
  const mine =
    !last || last.seq === seq ? older : [...older, { status: last.status, seq: last.seq }];
  return {
    before: saved,
    mine: mine.slice(-OWN_MARKS_MAX),
    at: now,
    sends: 0,
    ...(changedAt !== undefined ? { changedAt } : {}),
    ...(all || (last?.seq === seq && last.tap?.all) ? { all: true } : {}),
  };
}

function parseMark(value: unknown): PersistedMark | null {
  if (!value || typeof value !== "object") return null;
  const { studentId, status, seq, dropIn, tap: rawTap } = value as Record<string, unknown>;
  if (typeof studentId !== "string" || !UUID.test(studentId)) return null;
  if (!isMarkStatus(status) || !isSeq(seq)) return null;
  const tap = parseTap(rawTap);
  const mark: PersistedMark = { studentId, status, seq, ...(tap ? { tap } : {}) };
  if (dropIn && typeof dropIn === "object") {
    const { fullName, registrationNumber, minor } = dropIn as Record<string, unknown>;
    if (
      typeof fullName === "string" &&
      typeof registrationNumber === "number" &&
      Number.isSafeInteger(registrationNumber) &&
      typeof minor === "boolean"
    ) {
      mark.dropIn = { fullName, registrationNumber, minor };
    }
  }
  return mark;
}

function parseLabel(value: unknown): QueueLabel | null {
  if (!value || typeof value !== "object") return null;
  const { slug, title, startTime, endTime } = value as Record<string, unknown>;
  return typeof slug === "string" &&
    typeof title === "string" &&
    typeof startTime === "string" &&
    typeof endTime === "string"
    ? { slug, title, startTime, endTime }
    : null;
}

/** A fila guardada, sem as marcações vencidas (QUEUE_MAX_AGE_MS); null: toda vencida ou com defeito. */
function parseQueue(
  value: object,
  now: number,
): { marks: PersistedMark[]; label: QueueLabel | null } | null {
  const { savedAt, marks, label } = value as Record<string, unknown>;
  if (typeof savedAt !== "number" || !Array.isArray(marks) || now - savedAt > QUEUE_MAX_AGE_MS) {
    return null;
  }
  const byStudent = new Map<string, PersistedMark>();
  for (const raw of marks) {
    const mark = parseMark(raw);
    if (!mark || (mark.tap && now - mark.tap.at > QUEUE_MAX_AGE_MS)) continue;
    const seen = byStudent.get(mark.studentId);
    if (!seen || seen.seq < mark.seq) byStudent.set(mark.studentId, mark);
  }
  return { marks: [...byStudent.values()], label: parseLabel(label) };
}

/**
 * As marcações guardadas da chamada, do usuário. Vencida (QUEUE_MAX_AGE_MS) ou com defeito: nada (e
 * apaga). Um aluno aparece uma vez só (vale o maior seq).
 */
export function loadQueue(
  storage: RollStorage | null,
  userId: string,
  sessionId: string,
  now: number,
): PersistedMark[] {
  const key = queueKey(userId, sessionId);
  const value = read(storage, key);
  if (!value || typeof value !== "object") return [];
  const queue = parseQueue(value, now);
  if (!queue) remove(storage, key);
  return queue?.marks ?? [];
}

/**
 * As filas guardadas nesta aba que ainda valem, de qualquer conta, para o aviso contar o que ficou
 * sem confirmação quando a página recarregou. Só lê: a vencida sai quando a chamada dela abre
 * (loadQueue). Fica de fora a que não diz de qual chamada é (guardada por uma versão anterior).
 */
export function savedQueues(storage: RollStorage | null, now: number): SavedQueue[] {
  return storedKeys(storage).flatMap((key) => {
    if (!key.startsWith(QUEUE_PREFIX)) return [];
    const [userId = "", sessionId = ""] = key.slice(QUEUE_PREFIX.length).split(".");
    const value = read(storage, key);
    if (!UUID.test(sessionId) || !value || typeof value !== "object") return [];
    const queue = parseQueue(value, now);
    if (!queue?.label || queue.marks.length === 0) return [];
    return [{ userId, sessionId, label: queue.label, marks: queue.marks.length }];
  });
}

/**
 * Apaga da aba o que é de outra conta (id de aba e filas guardadas): o que uma pessoa marcou nunca
 * sai com a sessão de quem entrou depois na mesma aba.
 */
export function purgeOtherUsers(storage: RollStorage | null, userId: string): void {
  for (const key of storedKeys(storage)) {
    const owner = key.startsWith(TAB_PREFIX)
      ? key.slice(TAB_PREFIX.length)
      : key.startsWith(QUEUE_PREFIX)
        ? key.slice(QUEUE_PREFIX.length).split(".")[0]
        : null;
    if (owner !== null && owner !== userId) remove(storage, key);
  }
}
