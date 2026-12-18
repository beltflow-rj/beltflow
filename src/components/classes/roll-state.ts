import { ATTENDANCE_STATUS_SHORT_LABELS, type AttendanceStatus } from "@/lib/classes/domain";
import { formatStudentCount } from "@/lib/classes/format";
import {
  ATTENDANCE_ENTRY_ERROR_CODES,
  type DropInCandidate,
  type RecordAttendanceResult,
} from "@/lib/classes/results";
import type { RollStudent } from "@/lib/classes/roll";
import { NETWORK_ERROR } from "@/lib/errors";
import type { StudentStatus } from "@/lib/students/domain";

export { NETWORK_ERROR };

// Estado da chamada no navegador (componente RollCall): o que a tela mostra, o que o banco já
// confirmou e as gravações em andamento. Sem React e sem servidor (testado em
// tests/unit/attendance-roll-state.test.ts). O banco é a autoridade: isto só organiza a tela.
//
// Regras:
// - cada toque mostra a escolha na hora (otimista) e entra na fila de envio (outbox);
// - cada linha guarda o número da última requisição que mexeu nela (`latest`). A resposta de uma
//   requisição superada nunca muda o que a tela mostra (o último toque vence); se deu certo, ela
//   só atualiza o que o banco tem (`saved`), para uma falha posterior voltar ao estado certo;
// - se a última requisição falha, a linha volta ao que o banco tem e oferece "Tentar de novo";
// - falha "sem resposta" não é falha "recusada": só um erro com a chave do banco (`code`) diz que
//   nada foi gravado (record_attendance é tudo ou nada). Sem a chave (sem conexão, erro do
//   sistema), a requisição pode ter sido gravada e só a resposta se perdeu: a linha fica em dúvida
//   (`unsureAfter`) até uma gravação confirmada ou um retrato mais novo, e nada nela some só da
//   tela (a desistência e "Remover avulso" vão ao banco);
// - a fila manda uma requisição por vez (o Next também despacha as Server Actions uma por vez) e
//   junta os toques que chegam enquanto uma está no ar, no máximo 300 por envio;
// - uma requisição sem resposta em ROLL_SEND_TIMEOUT_MS mostra a falha (em dúvida, `hung`), mas
//   continua no ar: o navegador não tem como cancelá-la, e ela ainda pode ser gravada. A fila
//   espera por ela antes de mandar a próxima (senão uma marcação nova chegaria ao banco antes da
//   antiga, depois de uma navegação, e a antiga venceria em silêncio). Enquanto ela está no ar,
//   nada encerra a dúvida (nem retrato novo, nem outra gravação); quando ela termina, o resultado
//   tardio vale ("late");
// - record_attendance é tudo ou nada: se UM aluno do envio derruba o envio (ex.: foi arquivado em
//   outro aparelho), a fila reenvia em metades até isolar quem falhou, e só essa linha falha;
// - a página pode renderizar de novo com o que o banco tem (fechar, cancelar, revalidação): o
//   estado se reconstrói com esse retrato ("rebase"), sem perder o que está a caminho ou falhou;
// - um retrato pode ser mais velho que uma gravação já confirmada (a página foi feita no servidor
//   antes de a gravação chegar ao banco, ou veio do cache de voltar/avançar): cada linha guarda o
//   instante do servidor da última gravação confirmada (`confirmedAt`), o retrato traz o instante
//   em que foi feito (`renderedAt`), e vale o mais novo dos dois. O avulso cuja remoção foi
//   confirmada sai da chamada, e o instante da remoção fica guardado (`removedAt`): um retrato
//   mais velho que ela não o traz de volta;
// - o estado mora fora do React, na aba (roll-store.ts): sair da chamada não para a fila de envio.
//   Ao voltar para a mesma chamada, ele se reconstrói sobre o retrato novo ("restore"): as
//   gravações a caminho e as falhas reaparecem nas linhas, como se a pessoa nunca tivesse saído.

export type RollGroupName = "main" | "onLeave" | "dropIns" | "others";

/** Situação da gravação de uma linha: "saved" é o "Salvo" passageiro depois de gravar. */
export type RowSync = "idle" | "pending" | "saved" | "failed";

export type RollRow = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  /** null no avulso incluído agora (a busca não traz o status; ele pode treinar). */
  studentStatus: StudentStatus | null;
  archived: boolean;
  minor: boolean;
  experimental: boolean;
  group: RollGroupName;
  /** Presença avulsa (sem matrícula na turma na data da aula). */
  dropIn: boolean;
  /** O que o banco tem, até onde a tela sabe (última resposta de sucesso aplicada). */
  saved: AttendanceStatus | null;
  /** O que a tela mostra: a última escolha (otimista). */
  shown: AttendanceStatus | null;
  /** Última requisição que mexeu na linha (0 = nenhuma). */
  latest: number;
  /** Requisição mais recente cujo sucesso já foi aplicado em `saved` (0 = nenhuma). */
  confirmed: number;
  /**
   * Instante do servidor (ms) em que a gravação `confirmed` foi feita (0 = nenhuma, ou sem o
   * instante): um retrato da página feito antes dele não sabe dessa gravação.
   */
  confirmedAt: number;
  sync: RowSync;
  /** Falha da última requisição: o motivo e a marcação que "Tentar de novo" manda de novo. */
  failure: RollFailure | null;
  /**
   * Alguma requisição da linha ficou sem resposta do banco e pode ter sido gravada. O valor é o
   * instante do servidor (ms) depois do qual ela foi enviada: só um retrato feito depois dele diz
   * o que o banco tem. null: toda requisição da linha teve resposta, e o banco tem `saved`.
   */
  unsureAfter: number | null;
  /**
   * Requisições da linha que passaram do tempo-limite e ainda estão no ar (0 = nenhuma): a
   * marcação delas pode ser gravada a qualquer momento. Enquanto houver uma, nada encerra a
   * dúvida, nem um retrato novo nem outra gravação confirmada.
   */
  hung: number;
};

/** Marcação que não foi salva: o motivo e o que "Tentar de novo" manda de novo. */
export type RollFailure = {
  message: string;
  status: AttendanceStatus | null;
  /**
   * Sem resposta do banco (sem conexão, tempo-limite): a marcação pode ter sido gravada. false: o
   * banco recusou (com a chave do erro), e nada foi gravado.
   */
  unsure: boolean;
};

export type RollState = {
  rows: Record<string, RollRow>;
  /** Ids de cada grupo, na ordem da tela. */
  order: Record<RollGroupName, string[]>;
  /** Instante do servidor (ms) mais recente que a chamada conhece: retratos e gravações. */
  serverTime: number;
  /**
   * Avulsos cuja remoção foi confirmada: o instante do servidor da remoção, por aluno. Um retrato
   * feito antes dele ainda traz o avulso, e ele não volta à chamada por isso.
   */
  removedAt: Record<string, number>;
  /** A aula está cancelada no último retrato: o banco não tem nem aceita marcação nela. */
  cancelled: boolean;
  /** Muda a cada gravação confirmada: o "Salvo" some um pouco depois da última. */
  savedVersion: number;
  /** Resultados ainda não anunciados ao leitor de tela (juntados para não inundar). */
  unannounced: { saved: number; failed: string[] };
  /** Último anúncio (aria-live). `version` deixa repetir o mesmo texto. */
  announcement: { text: string; version: number };
};

/** Uma marcação a gravar. status null apaga (só para "Remover avulso"). */
export type RollEntry = { studentId: string; status: AttendanceStatus | null };

/** Marcação na fila de envio, com o número da requisição que a pediu. */
export type OutboxEntry = RollEntry & { request: number };

export type RollEvent =
  /** Toque (ou "Marcar todos presentes", ou "Tentar de novo"): mostra na hora e espera o banco. */
  | { type: "request"; request: number; entries: readonly RollEntry[] }
  /** "Incluir avulso": cria a linha como presente e espera o banco. */
  | { type: "addDropIn"; request: number; student: DropInCandidate }
  /**
   * Tira da tela um avulso que nunca chegou a ser gravado (inclusão recusada pelo banco). Não vale
   * para a linha em dúvida: a inclusão pode ter sido gravada (removeDropInAction).
   */
  | { type: "discardRow"; studentId: string }
  /**
   * Tocar de novo na marcação que a tela mostra, numa linha com falha: a pessoa ficou com o que o
   * banco tem e desistiu da mudança que não foi salva. Não vale para a linha em dúvida: a mudança
   * pode ter sido gravada (markTapAction).
   */
  | { type: "dismissFailure"; studentId: string }
  /** Resposta de um envio (ou falha de rede). */
  | { type: "resolve"; entries: readonly OutboxEntry[]; result: RecordAttendanceResult }
  /**
   * O envio passou do tempo-limite e continua no ar: a linha mostra a falha (em dúvida), e a
   * marcação ainda pode ser gravada (`hung`).
   */
  | { type: "hang"; entries: readonly OutboxEntry[] }
  /** O envio que tinha passado do tempo-limite terminou: o resultado tardio vale. */
  | { type: "late"; entries: readonly OutboxEntry[]; result: RecordAttendanceResult }
  /** O "Salvo" passageiro volta ao normal. */
  | { type: "settleSaved" }
  /** Junta os resultados pendentes num anúncio só. */
  | { type: "announce" }
  /**
   * Retrato novo do banco (a página renderizou de novo). As linhas paradas passam a mostrar o que
   * o banco tem; as que têm gravação a caminho ou falha continuam como estão na tela. Com
   * `renderedAt` (instante do servidor em que o retrato foi feito), uma linha com gravação
   * confirmada depois dele fica com o que ela sabe; sem ele, o retrato manda. `cancelled`: a aula
   * está cancelada no retrato (nenhuma falha fica).
   */
  | { type: "rebase"; groups: RollGroupsInput; renderedAt?: number; cancelled?: boolean }
  /**
   * A chamada desta aula volta para a tela (a pessoa saiu e voltou) sobre o estado que ficou na
   * aba. É o "rebase" com o retrato da página que montou, e mais: o "Salvo" passageiro da visita
   * anterior some, e as falhas são anunciadas de novo ao leitor de tela. Cada linha com falha volta
   * com "Não salvo" e "Tentar de novo", como uma falha na tela.
   */
  | { type: "restore"; groups: RollGroupsInput; renderedAt?: number; cancelled?: boolean };

export type RollGroupsInput = Record<RollGroupName, readonly RollStudent[]>;

/** Quantas marcações vão por envio, no máximo (record_attendance aceita até 300). */
export const ROLL_BATCH_MAX = 300;

/**
 * Quanto tempo uma requisição da chamada espera a resposta antes de a linha mostrar a falha (em
 * dúvida: pode ter sido gravada). A requisição continua no ar, e a fila espera por ela antes de
 * mandar a próxima (createRollSender). "Tentar de novo" é seguro, porque gravar a mesma marcação
 * de novo não muda nada. A RPC tem 8 s de limite no banco.
 */
export const ROLL_SEND_TIMEOUT_MS = 20_000;

/**
 * Motivo da falha quando uma marcação antiga, que tinha passado do tempo-limite, chegou ao banco
 * depois da escolha que a tela mostra: o banco ficou com a antiga.
 */
export const LATE_WRITE_ERROR = "Uma marcação antiga chegou ao banco depois desta.";

/**
 * Quantas requisições extras um envio pode gastar para isolar a marcação que o derrubou (cada
 * divisão em metades custa duas). Um aluno com problema numa turma de 300 custa umas 18; o limite
 * só segura um caso patológico (muitos alunos com problema ao mesmo tempo), em que o resto do
 * envio falha inteiro e cada linha oferece "Tentar de novo".
 */
export const ROLL_ISOLATION_MAX_REQUESTS = 64;

const byName = (a: RollRow, b: RollRow) =>
  a.fullName.localeCompare(b.fullName, "pt-BR", { sensitivity: "base" }) ||
  a.registrationNumber - b.registrationNumber;

function toRow(student: RollStudent, group: RollGroupName): RollRow {
  const status = student.mark?.status ?? null;
  return {
    studentId: student.studentId,
    fullName: student.fullName,
    registrationNumber: student.registrationNumber,
    studentStatus: student.studentStatus,
    archived: student.archived,
    minor: student.minor,
    experimental: student.experimental,
    group,
    dropIn: student.mark?.dropIn ?? group === "dropIns",
    saved: status,
    shown: status,
    latest: 0,
    confirmed: 0,
    confirmedAt: 0,
    sync: "idle",
    failure: null,
    unsureAfter: null,
    hung: 0,
  };
}

/**
 * A linha está em dúvida: alguma requisição dela ficou sem resposta (ou ainda está no ar depois
 * do tempo-limite) e pode ter sido gravada. O banco pode não ter `saved`.
 */
export function isUnsure(row: RollRow): boolean {
  return row.unsureAfter !== null || row.hung > 0;
}

/**
 * Estado inicial a partir dos grupos de getSessionRoll (a ordem de cada grupo é mantida), com o
 * instante do servidor em que o retrato foi feito e se a aula está cancelada nele.
 */
export function initRollState(
  groups: RollGroupsInput,
  snapshot: { renderedAt?: number; cancelled?: boolean } = {},
): RollState {
  const rows: Record<string, RollRow> = {};
  const order: Record<RollGroupName, string[]> = { main: [], onLeave: [], dropIns: [], others: [] };
  for (const group of ["main", "onLeave", "dropIns", "others"] as const) {
    for (const student of groups[group]) {
      // Um aluno aparece num grupo só (buildRoll garante); se repetir, vale o primeiro.
      if (rows[student.studentId]) continue;
      rows[student.studentId] = toRow(student, group);
      order[group].push(student.studentId);
    }
  }
  return {
    rows,
    order,
    serverTime: snapshot.renderedAt ?? 0,
    removedAt: {},
    cancelled: snapshot.cancelled ?? false,
    savedVersion: 0,
    unannounced: { saved: 0, failed: [] },
    announcement: { text: "", version: 0 },
  };
}

/** O toque não muda nada: a escolha já é a que a tela mostra (nunca desmarca por engano). */
export function isNoop(row: RollRow, status: AttendanceStatus | null): boolean {
  return row.shown === status;
}

function request(state: RollState, id: number, entries: readonly RollEntry[]): RollState {
  let rows: Record<string, RollRow> | null = null;
  for (const entry of entries) {
    const row = state.rows[entry.studentId];
    if (!row) continue;
    rows ??= { ...state.rows };
    rows[entry.studentId] = {
      ...row,
      shown: entry.status,
      latest: id,
      sync: "pending",
      failure: null,
    };
  }
  return rows ? { ...state, rows } : state;
}

function addDropIn(state: RollState, id: number, student: DropInCandidate): RollState {
  if (state.rows[student.id]) {
    return request(state, id, [{ studentId: student.id, status: "present" }]);
  }
  const row: RollRow = {
    studentId: student.id,
    fullName: student.fullName,
    registrationNumber: student.registrationNumber,
    studentStatus: null,
    archived: false,
    minor: student.minor,
    experimental: false,
    group: "dropIns",
    dropIn: true,
    saved: null,
    shown: "present",
    latest: id,
    confirmed: 0,
    confirmedAt: 0,
    sync: "pending",
    failure: null,
    unsureAfter: null,
    hung: 0,
  };
  const rows = { ...state.rows, [row.studentId]: row };
  const dropIns = [...state.order.dropIns, row.studentId].sort((a, b) =>
    byName(rows[a] as RollRow, rows[b] as RollRow),
  );
  // Incluído de novo depois de uma remoção: a remoção antiga não vale mais para ele.
  const { [row.studentId]: _removed, ...removedAt } = state.removedAt;
  return { ...state, rows, order: { ...state.order, dropIns }, removedAt };
}

function removeRow(state: RollState, studentId: string): RollState {
  const row = state.rows[studentId];
  if (!row) return state;
  const rows = { ...state.rows };
  delete rows[studentId];
  return {
    ...state,
    rows,
    order: { ...state.order, [row.group]: state.order[row.group].filter((id) => id !== studentId) },
  };
}

/** O que um evento de resposta (resolve, hang, late) mudou: linhas, remoções e anúncios. */
type Outcome = {
  rows: Record<string, RollRow>;
  saved: number;
  failed: string[];
  /** Avulsos cuja remoção foi confirmada, com o instante do servidor da remoção. */
  removed: { studentId: string; at: number | undefined }[];
};

/** Aplica o resultado às linhas (remove os avulsos removidos) e junta os anúncios. */
function settle(state: RollState, outcome: Outcome, result?: RecordAttendanceResult): RollState {
  const removedAt = { ...state.removedAt };
  for (const { studentId, at } of outcome.removed) {
    if (at !== undefined) removedAt[studentId] = at;
  }
  let next: RollState = {
    ...state,
    rows: outcome.rows,
    removedAt,
    serverTime:
      result?.ok && result.at !== undefined
        ? Math.max(state.serverTime, result.at)
        : state.serverTime,
  };
  for (const { studentId } of outcome.removed) next = removeRow(next, studentId);
  const { saved, failed } = outcome;
  if (saved === 0 && failed.length === 0) return next;
  return {
    ...next,
    savedVersion: saved > 0 ? state.savedVersion + 1 : state.savedVersion,
    unannounced: {
      saved: state.unannounced.saved + saved,
      failed: [...state.unannounced.failed, ...failed],
    },
  };
}

/**
 * Gravação confirmada de uma marcação (resposta na hora ou tardia): é o que o banco tem agora. Uma
 * resposta mais antiga que a última já aplicada nunca volta o `saved` para trás.
 */
function confirm(row: RollRow, entry: OutboxEntry, at: number | undefined): RollRow {
  return entry.request > row.confirmed
    ? { ...row, saved: entry.status, confirmed: entry.request, confirmedAt: at ?? 0 }
    : row;
}

function resolve(
  state: RollState,
  entries: readonly OutboxEntry[],
  result: RecordAttendanceResult,
): RollState {
  const outcome: Outcome = { rows: { ...state.rows }, saved: 0, failed: [], removed: [] };
  const { rows } = outcome;
  // Sem a chave do banco, a requisição pode ter sido gravada (sem conexão, a resposta se perdeu):
  // só a recusa do banco diz que nada foi gravado (tudo ou nada).
  const unanswered = !result.ok && result.code === undefined;

  for (const entry of entries) {
    const row = rows[entry.studentId];
    if (!row) continue;
    const isLatest = entry.request === row.latest;
    if (result.ok) {
      // Sucesso, mesmo de requisição superada: é o que o banco tem agora. A fila manda uma
      // requisição por vez e espera a que passou do tempo-limite: esta foi gravada depois de
      // qualquer outra que ficou sem resposta, e a dúvida acaba. Com uma requisição ainda no ar
      // (`hung`), ela pode ser gravada depois desta, e a dúvida continua.
      let updated = confirm(row, entry, result.at);
      if (updated !== row && row.hung === 0) updated = { ...updated, unsureAfter: null };
      if (isLatest) {
        outcome.saved += 1;
        if (entry.status === null && row.group === "dropIns") {
          // "Remover avulso" confirmado: a linha sai da chamada.
          outcome.removed.push({ studentId: row.studentId, at: result.at });
          continue;
        }
        updated = { ...updated, sync: "saved", failure: null };
      }
      rows[entry.studentId] = updated;
      continue;
    }
    if (state.cancelled) {
      // Aula cancelada: o banco não tem nem aceita marcação nela, então nada ficou sem salvar.
      if (isLatest) {
        rows[entry.studentId] = {
          ...row,
          shown: row.saved,
          sync: "idle",
          failure: null,
          unsureAfter: null,
        };
      }
      continue;
    }
    // A dúvida vale a partir do instante mais novo que a chamada conhecia quando a requisição
    // saiu (a fila manda uma por vez, depois da resposta anterior).
    const unsureAfter = unanswered
      ? Math.max(row.unsureAfter ?? 0, state.serverTime)
      : row.unsureAfter;
    if (isLatest) {
      // Falhou a última escolha: a tela volta ao que o banco tem.
      if (unsureAfter === null && row.hung === 0 && entry.status === row.saved) {
        // O banco já tem essa marcação (uma requisição anterior gravou e toda requisição teve
        // resposta): nada ficou sem salvar.
        rows[entry.studentId] = { ...row, shown: row.saved, sync: "idle", failure: null };
      } else {
        rows[entry.studentId] = {
          ...row,
          shown: row.saved,
          sync: "failed",
          failure: { message: result.error, status: entry.status, unsure: unanswered },
          unsureAfter,
        };
        outcome.failed.push(row.fullName);
      }
    } else if (unsureAfter !== row.unsureAfter) {
      // Falha de requisição superada: a requisição mais nova decide o que a tela mostra, mas a
      // superada pode ter sido gravada, e a linha fica em dúvida.
      rows[entry.studentId] = { ...row, unsureAfter };
    }
  }
  return settle(state, outcome, result);
}

/**
 * O envio passou do tempo-limite e continua no ar: a última escolha de cada linha dele mostra a
 * falha (em dúvida: o banco pode gravar a qualquer momento), e toda linha do envio fica com a
 * requisição contada em `hung` até o resultado tardio. Numa aula cancelada, o banco vai recusar:
 * nada fica sem salvar.
 */
function hang(state: RollState, entries: readonly OutboxEntry[]): RollState {
  const outcome: Outcome = { rows: { ...state.rows }, saved: 0, failed: [], removed: [] };
  const { rows } = outcome;
  for (const entry of entries) {
    const row = rows[entry.studentId];
    if (!row) continue;
    const isLatest = entry.request === row.latest;
    if (state.cancelled) {
      if (isLatest) {
        rows[entry.studentId] = {
          ...row,
          shown: row.saved,
          sync: "idle",
          failure: null,
          unsureAfter: null,
        };
      }
      continue;
    }
    if (!isLatest) {
      rows[entry.studentId] = { ...row, hung: row.hung + 1 };
      continue;
    }
    rows[entry.studentId] = {
      ...row,
      hung: row.hung + 1,
      shown: row.saved,
      sync: "failed",
      failure: { message: NETWORK_ERROR, status: entry.status, unsure: true },
    };
    outcome.failed.push(row.fullName);
  }
  return settle(state, outcome);
}

/**
 * O envio que tinha passado do tempo-limite terminou. Cada linha dele sai de `hung` e fica com o
 * que se sabe agora:
 * - gravado: o banco tem a marcação desde `at`. Se ela é a escolha da tela, a falha vira "Salvo";
 *   se a tela já mostra outra escolha resolvida, o banco ficou com a antiga, e a linha mostra o
 *   banco e oferece a escolha da tela com "Tentar de novo" (nada diverge em silêncio);
 * - recusado (com a chave do banco): nada foi gravado. A falha passa a dizer o motivo. Num envio
 *   de vários alunos que falhou por UM deles, a fila reenvia em partes, e cada parte diz o seu;
 * - sem resposta de novo: pode ter sido gravado, e só um retrato feito depois diz.
 */
function late(
  state: RollState,
  entries: readonly OutboxEntry[],
  result: RecordAttendanceResult,
): RollState {
  const outcome: Outcome = { rows: { ...state.rows }, saved: 0, failed: [], removed: [] };
  const { rows } = outcome;
  const isolating = isEntryFailure(result) && entries.length > 1;
  for (const entry of entries) {
    const current = rows[entry.studentId];
    if (!current) continue;
    let row: RollRow = { ...current, hung: Math.max(0, current.hung - 1) };
    const isLatest = entry.request === row.latest;
    if (state.cancelled) {
      rows[entry.studentId] = row;
      continue;
    }
    if (result.ok) {
      // A gravação tardia é a mais nova do banco: a última requisição da linha (nada desta aba saiu
      // depois dela), ou feita depois da última confirmada (pelo instante do servidor; sem ele,
      // pelo número da requisição).
      const newest =
        isLatest ||
        (result.at !== undefined ? result.at > row.confirmedAt : entry.request > row.confirmed);
      if (newest) {
        row = {
          ...row,
          saved: entry.status,
          confirmed: Math.max(row.confirmed, entry.request),
          confirmedAt: result.at ?? row.confirmedAt,
        };
      }
      if (row.hung === 0) row = { ...row, unsureAfter: null };
      if (isLatest) {
        outcome.saved += 1;
        if (entry.status === null && row.group === "dropIns") {
          outcome.removed.push({ studentId: row.studentId, at: result.at });
          continue;
        }
        row = { ...row, shown: entry.status, sync: "saved", failure: null };
      } else if (row.sync !== "pending" && row.shown !== row.saved && row.saved === entry.status) {
        row = {
          ...row,
          shown: row.saved,
          sync: "failed",
          failure: { message: LATE_WRITE_ERROR, status: row.shown, unsure: false },
        };
        outcome.failed.push(row.fullName);
      }
      rows[entry.studentId] = row;
      continue;
    }
    if (result.code !== undefined) {
      if (isLatest && row.sync === "failed" && !isolating) {
        row =
          !isUnsure(row) && entry.status === row.saved
            ? { ...row, shown: row.saved, sync: "idle", failure: null }
            : { ...row, failure: { message: result.error, status: entry.status, unsure: false } };
      }
      rows[entry.studentId] = row;
      continue;
    }
    rows[entry.studentId] = {
      ...row,
      unsureAfter: Math.max(row.unsureAfter ?? 0, state.serverTime),
    };
  }
  return settle(state, outcome, result);
}

/** Insere o id na lista do grupo mantendo a ordem por nome (como buildRoll e addDropIn). */
function insertByName(ids: readonly string[], rows: Record<string, RollRow>, id: string): string[] {
  return [...ids.filter((other) => other !== id), id].sort((a, b) =>
    byName(rows[a] as RollRow, rows[b] as RollRow),
  );
}

/**
 * A linha sabe mais que o retrato: a última gravação confirmada dela foi feita depois do instante
 * do retrato. Sem `renderedAt` (ou sem o instante da gravação), vale o retrato.
 */
function confirmedAfter(row: RollRow, renderedAt: number | undefined): boolean {
  return renderedAt !== undefined && row.confirmedAt > renderedAt;
}

/**
 * O retrato diz o que o banco tem para uma linha em dúvida: sem dúvida, sem o instante do
 * retrato (o retrato manda), ou feito depois do instante em que a requisição sem resposta saiu.
 * Um retrato mais velho (cache de voltar/avançar) não sabe dela. Vale para as requisições que já
 * terminaram sem resposta (`unsureAfter`); a que ainda está no ar depois do tempo-limite fica em
 * `hung`, que nenhum retrato encerra (só o resultado tardio dela).
 */
function settlesDoubt(row: RollRow, renderedAt: number | undefined): boolean {
  return row.unsureAfter === null || renderedAt === undefined || renderedAt > row.unsureAfter;
}

/**
 * Leva uma linha do estado para o retrato novo (`rows` e `order`, que esta função muda). O que o
 * banco tem (`saved`) vem do retrato, ou da própria linha quando ela confirmou uma gravação
 * depois do retrato. Então:
 * - a caminho: a tela continua mostrando a escolha;
 * - falhou: a tela mostra o que o banco tem, e a falha continua com o "Tentar de novo". Se o banco
 *   já tem a marcação que não foi salva (outro aparelho gravou, ou a gravação chegou e só a
 *   resposta se perdeu), nada ficou sem salvar e a falha sai. Com a linha em dúvida, só um
 *   retrato feito depois da requisição sem resposta pode dizer isso (settlesDoubt);
 * - parada: a tela mostra o que o banco tem (o "Salvo" continua se nada mudou).
 * Linha que o retrato não tem: a caminho, continua na tela até a resposta; com a inclusão de um
 * avulso que falhou, continua com o "Tentar de novo" (a pessoa ainda pode incluí-lo). Outra falha
 * sai: um aluno da lista que o retrato não traz (arquivado ou inativado em outro aparelho) não
 * pode mais ser marcado, e a remoção de um avulso que o banco já não tem já aconteceu. Parada,
 * continua só se gravou depois do retrato (avulso incluído depois dele). A linha em dúvida
 * continua como está enquanto o retrato não a resolve, e a que tem requisição no ar depois do
 * tempo-limite (`hung`) continua até o resultado tardio chegar a ela.
 * Aula cancelada no retrato: o banco não tem nem aceita marcação, então a linha volta ao retrato,
 * sem falha nem dúvida, e quem o retrato não traz sai (a resposta que ainda chegar não muda nada).
 */
function carry(
  rows: Record<string, RollRow>,
  order: Record<RollGroupName, string[]>,
  row: RollRow,
  snapshot: { renderedAt: number | undefined; cancelled: boolean },
): void {
  const id = row.studentId;
  const base = rows[id];
  const { renderedAt, cancelled } = snapshot;
  const requests = {
    latest: row.latest,
    confirmed: row.confirmed,
    confirmedAt: row.confirmedAt,
    hung: row.hung,
  };
  if (cancelled) {
    if (base) rows[id] = { ...base, ...requests };
    return;
  }
  const settled = settlesDoubt(row, renderedAt);
  const fresher = confirmedAfter(row, renderedAt);
  const wanted = row.failure?.status ?? null;
  if (!base) {
    const keep =
      row.sync === "pending" ||
      row.hung > 0 ||
      !settled ||
      (row.sync === "failed" ? row.group === "dropIns" && wanted !== null : fresher);
    if (!keep) return;
    rows[id] = settled ? { ...row, unsureAfter: null } : row;
    order[row.group] = insertByName(order[row.group], rows, id);
    return;
  }
  const saved = fresher ? row.saved : base.saved;
  const kept = {
    ...requests,
    saved,
    shown: saved,
    unsureAfter: settled ? null : row.unsureAfter,
  };
  switch (row.sync) {
    case "pending":
      rows[id] = { ...base, ...kept, shown: row.shown, sync: "pending" };
      return;
    case "failed":
      rows[id] =
        settled && saved === wanted
          ? { ...base, ...kept }
          : { ...base, ...kept, sync: "failed", failure: row.failure };
      return;
    case "saved":
      rows[id] = { ...base, ...kept, sync: saved === row.saved ? "saved" : "idle" };
      return;
    case "idle":
      rows[id] = { ...base, ...kept };
      return;
  }
}

/**
 * Avulsos removidos: o retrato feito antes da remoção confirmada ainda os traz, e eles ficam de
 * fora. Remoções que o retrato já conhece (feito depois delas) não precisam mais ficar guardadas.
 * Sem `renderedAt`, o retrato manda.
 */
function withoutRemoved(
  groups: RollGroupsInput,
  removedAt: Record<string, number>,
  renderedAt: number | undefined,
): { groups: RollGroupsInput; removedAt: Record<string, number> } {
  if (renderedAt === undefined) return { groups, removedAt: {} };
  const pending = Object.fromEntries(Object.entries(removedAt).filter(([, at]) => at > renderedAt));
  if (Object.keys(pending).length === 0) return { groups, removedAt: pending };
  return {
    groups: {
      ...groups,
      dropIns: groups.dropIns.filter((s) => !Object.hasOwn(pending, s.studentId)),
    },
    removedAt: pending,
  };
}

function rebase(
  state: RollState,
  snapshot: RollGroupsInput,
  renderedAt?: number,
  cancelled = false,
): RollState {
  const { groups, removedAt } = withoutRemoved(snapshot, state.removedAt, renderedAt);
  const fresh = initRollState(groups);
  const rows = { ...fresh.rows };
  const order = { ...fresh.order };
  for (const row of Object.values(state.rows)) {
    carry(rows, order, row, { renderedAt, cancelled });
  }
  return {
    ...state,
    rows,
    order,
    removedAt,
    cancelled,
    serverTime:
      renderedAt !== undefined ? Math.max(state.serverTime, renderedAt) : state.serverTime,
  };
}

function settleSaved(state: RollState): RollState {
  let rows: Record<string, RollRow> | null = null;
  for (const [id, row] of Object.entries(state.rows)) {
    if (row.sync !== "saved") continue;
    rows ??= { ...state.rows };
    rows[id] = { ...row, sync: "idle" };
  }
  return rows ? { ...state, rows } : state;
}

function restore(
  state: RollState,
  groups: RollGroupsInput,
  renderedAt?: number,
  cancelled?: boolean,
): RollState {
  const next = settleSaved(rebase(state, groups, renderedAt, cancelled));
  return {
    ...next,
    // O leitor de tela ouve de novo o que não foi salvo; o que foi salvo enquanto a pessoa
    // estava em outra tela não vira anúncio.
    unannounced: { saved: 0, failed: failedRows(next).map((row) => row.fullName) },
    announcement: { text: "", version: next.announcement.version },
  };
}

/** Texto do anúncio ao leitor de tela; vazio quando não há nada a dizer. */
export function announcementText(saved: number, failed: readonly string[]): string {
  const parts: string[] = [];
  if (saved === 1) parts.push("Marcação salva.");
  else if (saved > 1) parts.push(`${saved} marcações salvas.`);
  if (failed.length === 1) parts.push(`Não foi possível salvar a marcação de ${failed[0]}.`);
  else if (failed.length > 1) parts.push(`${failed.length} marcações não foram salvas.`);
  return parts.join(" ");
}

function announce(state: RollState): RollState {
  const { saved, failed } = state.unannounced;
  if (saved === 0 && failed.length === 0) return state;
  return {
    ...state,
    unannounced: { saved: 0, failed: [] },
    announcement: {
      text: announcementText(saved, failed),
      version: state.announcement.version + 1,
    },
  };
}

export function rollReducer(state: RollState, event: RollEvent): RollState {
  switch (event.type) {
    case "request":
      return request(state, event.request, event.entries);
    case "addDropIn":
      return addDropIn(state, event.request, event.student);
    case "discardRow": {
      const row = state.rows[event.studentId];
      // Só some da tela o avulso que o banco não tem, que não está sendo gravado e cuja inclusão
      // foi recusada (sem dúvida: uma inclusão sem resposta pode ter sido gravada).
      if (!row || removeDropInAction(row) !== "discard") return state;
      return removeRow(state, event.studentId);
    }
    case "dismissFailure": {
      const row = state.rows[event.studentId];
      // Desistir só tira a falha da tela: vale quando o banco recusou (nada foi gravado).
      if (!row || row.sync !== "failed" || isUnsure(row)) return state;
      return {
        ...state,
        rows: { ...state.rows, [row.studentId]: { ...row, sync: "idle", failure: null } },
      };
    }
    case "resolve":
      return resolve(state, event.entries, event.result);
    case "hang":
      return hang(state, event.entries);
    case "late":
      return late(state, event.entries, event.result);
    case "settleSaved":
      return settleSaved(state);
    case "announce":
      return announce(state);
    case "rebase":
      return rebase(state, event.groups, event.renderedAt, event.cancelled);
    case "restore":
      return restore(state, event.groups, event.renderedAt, event.cancelled);
  }
}

// ---------------------------------------------------------------- toques

/**
 * O que um toque em Presente, Falta ou Justificada faz na linha:
 * - "send": grava a marcação (marcação nova; ou a que a tela já mostra numa linha com falha em
 *   dúvida, para o banco ficar igual à tela, já que a mudança que falhou pode ter sido gravada);
 * - "dismiss": a pessoa ficou com o que o banco tem e desiste da mudança que o banco recusou;
 * - "none": a marcação já é a da tela (nunca desmarca por toque repetido).
 */
export function markTapAction(row: RollRow, status: AttendanceStatus): "send" | "dismiss" | "none" {
  if (!isNoop(row, status)) return "send";
  if (row.sync !== "failed") return "none";
  return isUnsure(row) ? "send" : "dismiss";
}

/**
 * O que "Remover avulso" faz:
 * - "discard": só tira da tela a inclusão que o banco recusou (nada foi gravado);
 * - "send": apaga no banco (status null). Também para a inclusão sem resposta, que pode ter sido
 *   gravada: apagar o que não existe não muda nada;
 * - "none": a remoção já está a caminho.
 */
export function removeDropInAction(row: RollRow): "send" | "discard" | "none" {
  if (row.group !== "dropIns") return "none";
  const neverSaved = row.saved === null && row.shown === null && row.sync !== "pending";
  if (neverSaved) return isUnsure(row) ? "send" : "discard";
  return isNoop(row, null) ? "none" : "send";
}

// ---------------------------------------------------------------- leituras

export type RollLiveCounts = {
  present: number;
  absent: number;
  excused: number;
  /** Alunos da lista principal sem marcação (levam falta ao fechar). */
  unmarked: number;
};

/** Contagens do cabeçalho, pelo que a tela mostra (todas as listas; "Sem marcação" só a principal). */
export function rollCounts(state: RollState): RollLiveCounts {
  const counts: RollLiveCounts = { present: 0, absent: 0, excused: 0, unmarked: 0 };
  for (const row of Object.values(state.rows)) {
    if (row.shown) counts[row.shown] += 1;
    else if (row.group === "main") counts.unmarked += 1;
  }
  return counts;
}

/** Gravações em andamento e linhas com falha. */
export function rollSync(state: RollState): { pending: number; failed: number } {
  let pending = 0;
  let failed = 0;
  for (const row of Object.values(state.rows)) {
    if (row.sync === "pending") pending += 1;
    else if (row.sync === "failed") failed += 1;
  }
  return { pending, failed };
}

/**
 * Alunos da lista principal sem marcação na tela, para "Marcar todos presentes". Quem tem uma
 * marcação que não foi salva fica de fora: a pessoa já escolheu ("Não salvo: Falta.") e decide
 * com "Tentar de novo"; marcar presente por cima trocaria a escolha sem aviso.
 */
export function unmarkedMainIds(state: RollState): string[] {
  return state.order.main.filter((id) => {
    const row = state.rows[id];
    return row !== undefined && row.shown === null && row.sync !== "failed";
  });
}

/**
 * Algum aluno da lista principal já tem marcação na tela, ou uma marcação à espera de "Tentar de
 * novo": o botão diz "Marcar restantes como presentes".
 */
export function someMainMarked(state: RollState): boolean {
  return state.order.main.some((id) => {
    const row = state.rows[id];
    return row !== undefined && (row.shown !== null || row.sync === "failed");
  });
}

/** Alunos de um grupo com marcação que não foi salva (lista principal: "Marcar todos"). */
export function groupFailedCount(state: RollState, group: RollGroupName): number {
  return groupRows(state, group).filter((row) => row.sync === "failed").length;
}

/** Alunos da lista principal com marcação que não foi salva. */
export function mainFailedCount(state: RollState): number {
  return groupFailedCount(state, "main");
}

/**
 * Ao lado do título de um grupo recolhido ("Afastados (2)"), quantas marcações dele não foram
 * salvas: "1 marcação não salva", "2 marcações não salvas".
 */
export function unsavedCountText(count: number): string {
  return count === 1 ? "1 marcação não salva" : `${count} marcações não salvas`;
}

/**
 * No lugar de "Marcar todos presentes", quando não sobra ninguém sem marcação: "Todos da lista
 * têm marcação.", ou quantas marcações ainda faltam salvar e o botão que as salva. Não começa por
 * "Falta" (na chamada, Falta é uma marcação) nem diz que todos têm marcação (a primeira marcação
 * de um aluno pode ser a que não foi salva).
 */
export function markAllDoneText(failedInMain: number): string {
  if (failedInMain <= 0) return "Todos da lista têm marcação.";
  return failedInMain === 1
    ? "Resta salvar 1 marcação: toque em Tentar de novo."
    : `Restam ${failedInMain} marcações para salvar: toque em Tentar todas.`;
}

/** Confirmação de "Fechar chamada": quem da lista principal ainda leva falta. */
export function closeListText(listSize: number, unmarked: number): string {
  if (listSize === 0) return "Nenhum aluno na lista: ninguém leva falta.";
  return unmarked === 0
    ? "Todos os alunos da lista já têm marcação."
    : `Sem marcação agora: ${formatStudentCount(unmarked)}.`;
}

/** A página fica na academia da chamada ("/app/<slug>" ou abaixo dela)? */
export function isAcademyPath(pathname: string, slug: string): boolean {
  const base = `/app/${slug}`;
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Quantas marcações de uma chamada a pergunta antes de seguir um link do app para `pathname` cita
 * (0 = não pergunta). Na academia da chamada, só as que falharam com a chamada na tela (`onScreen`):
 * a fila continua fora da chamada, e o aviso do topo das páginas da academia mostra o que falhar
 * depois; a chamada que já saiu da tela já está no aviso. Fora da academia (início geral, conta,
 * plataforma, outra academia), também as que ainda estão a caminho: lá o aviso não aparece.
 */
export function leaveWarningCount(
  pathname: string,
  slug: string,
  sync: { pending: number; failed: number },
  onScreen = true,
): number {
  if (isAcademyPath(pathname, slug)) return onScreen ? sync.failed : 0;
  return sync.pending + sync.failed;
}

/** A chamada tem (ou pode ter) alguma marcação: na tela, no banco ou a caminho. */
export function hasAnyMark(state: RollState): boolean {
  return Object.values(state.rows).some(
    (row) => row.shown !== null || row.saved !== null || row.sync === "pending",
  );
}

/** Linhas com gravação que falhou, na ordem da tela (lista principal, afastados, avulsos, saíram). */
export function failedRows(state: RollState): RollRow[] {
  return (["main", "onLeave", "dropIns", "others"] as const).flatMap((group) =>
    groupRows(state, group).filter((row) => row.sync === "failed" && row.failure),
  );
}

/** Marcações para "Tentar todas": cada linha com falha manda de novo o que não foi salvo. */
export function retryEntries(state: RollState): RollEntry[] {
  return failedRows(state).flatMap((row) =>
    row.failure ? [{ studentId: row.studentId, status: row.failure.status }] : [],
  );
}

/** A marcação que não foi salva, como o botão a chama: "Justificada"; null é "Remover avulso". */
export function failureLabel(status: AttendanceStatus | null): string {
  return status ? ATTENDANCE_STATUS_SHORT_LABELS[status] : "Remover avulso";
}

/**
 * O que a linha diz da marcação que falhou. O banco recusou (nada foi gravado): "Não salvo:
 * Falta.". Sem resposta do banco (pode ter sido gravada): "Sem confirmação: Falta.", sem afirmar
 * o que não se sabe.
 */
export function failureTitle(failure: Pick<RollFailure, "status" | "unsure">): string {
  return `${failure.unsure ? "Sem confirmação" : "Não salvo"}: ${failureLabel(failure.status)}.`;
}

/**
 * Resumo das falhas para o aviso acima da lista: quantas marcações não foram salvas e o motivo,
 * quando é o mesmo para todas (sem conexão, prazo encerrado). Com motivos diferentes, cada linha
 * mostra o seu (`sharedMessage` null). null quando nada falhou.
 */
export function failureSummary(
  state: RollState,
): { count: number; text: string; sharedMessage: string | null } | null {
  const rows = failedRows(state);
  if (rows.length === 0) return null;
  const messages = new Set(rows.map((row) => row.failure?.message ?? ""));
  const [only] = messages;
  return {
    count: rows.length,
    text:
      rows.length === 1
        ? "1 marcação não foi salva."
        : `${rows.length} marcações não foram salvas.`,
    sharedMessage: messages.size === 1 && only ? only : null,
  };
}

/**
 * Pergunta antes de seguir um link do app com marcação que falhou ou ainda está a caminho
 * (leaveWarningCount). Vazio quando não há o que perguntar.
 * - "academy": da chamada para outra página da academia, com falha na tela. Nada se perde: a
 *   falha fica no aviso do topo das páginas da academia.
 * - "outside": para fora da academia (início geral, conta, plataforma, outra academia), com
 *   falha ou gravação a caminho. Lá o aviso não aparece.
 */
export function unsavedLeaveMessage(unsaved: number, scope: "academy" | "outside"): string {
  if (unsaved <= 0) return "";
  const one = unsaved === 1;
  if (scope === "academy") {
    return one
      ? "1 marcação não foi salva. Ela vai ficar num aviso no topo das páginas da academia. Sair da chamada?"
      : `${unsaved} marcações não foram salvas. Elas vão ficar num aviso no topo das páginas da academia. Sair da chamada?`;
  }
  return one
    ? "1 marcação ainda não foi salva. O aviso sobre ela só aparece nas páginas da academia. Sair mesmo assim?"
    : `${unsaved} marcações ainda não foram salvas. O aviso sobre elas só aparece nas páginas da academia. Sair mesmo assim?`;
}

/** Linhas de um grupo, na ordem da tela. */
export function groupRows(state: RollState, group: RollGroupName): RollRow[] {
  return state.order[group].flatMap((id) => {
    const row = state.rows[id];
    return row ? [row] : [];
  });
}

// ---------------------------------------------------------------- fila de envio

/**
 * Põe marcações na fila (muda o Map). Um aluno fica uma vez só: a marcação nova substitui a
 * antiga que ainda não saiu (a requisição antiga nunca vai responder, e a linha já aponta para a
 * nova em `latest`).
 */
export function enqueue(outbox: Map<string, OutboxEntry>, entries: readonly OutboxEntry[]): void {
  for (const entry of entries) outbox.set(entry.studentId, entry);
}

/** Tira da fila (muda o Map) o próximo envio: até `max` marcações, na ordem em que entraram. */
export function takeBatch(
  outbox: Map<string, OutboxEntry>,
  max: number = ROLL_BATCH_MAX,
): OutboxEntry[] {
  const batch: OutboxEntry[] = [];
  for (const [id, entry] of outbox) {
    if (batch.length >= max) break;
    batch.push(entry);
    outbox.delete(id);
  }
  return batch;
}

export type RollSender = {
  /** Põe marcações na fila e garante o envio. A promessa termina quando a fila esvazia. */
  push(entries: readonly OutboxEntry[]): Promise<void>;
  /** Termina quando não há nada na fila nem no ar (já termina se a fila está parada). */
  idle(): Promise<void>;
  /** Descarta o que ainda não saiu (a requisição no ar não tem volta). */
  clear(): void;
};

/**
 * Quando chega o resultado de um envio: "answer", a resposta (ou a falha de rede) dentro do
 * tempo-limite; "hang", o tempo-limite passou e a requisição continua no ar; "late", o resultado
 * da requisição que tinha passado do tempo-limite.
 */
export type SendTiming = "answer" | "hang" | "late";

/** A falha veio de uma marcação do envio (um aluno), e não da aula inteira? */
export function isEntryFailure(result: RecordAttendanceResult): boolean {
  return (
    !result.ok && result.code !== undefined && ATTENDANCE_ENTRY_ERROR_CODES.includes(result.code)
  );
}

/**
 * Fila de envio de uma chamada: uma requisição por vez (o Next também despacha uma Server Action
 * por vez), e o que chega enquanto uma está no ar sai junto na próxima, até `max` por envio.
 * Uma exceção (sem conexão, servidor fora) vira falha com NETWORK_ERROR, sem a chave do banco
 * (pode ter sido gravada), e nunca some em silêncio.
 * Uma requisição sem resposta em `timeoutMs` (conexão que caiu em silêncio, servidor parado) é
 * avisada na hora ("hang", com NETWORK_ERROR), mas continua no ar: o navegador não a cancela, e
 * ela ainda pode chegar ao banco. A fila espera por ela antes de mandar a próxima, e o resultado
 * dela, quando vier, é avisado como "late". Sem essa espera, depois de uma navegação (que tira a
 * requisição pendurada da fila de Server Actions do Next) uma marcação nova chegaria ao banco
 * antes da antiga, e a antiga venceria; e cada marcação seguinte esperaria a pendurada na fila do
 * Next e estouraria o tempo-limite sem nem ter saído do navegador.
 * Se um envio de vários alunos falha por causa de UM deles (isEntryFailure), ele é reenviado em
 * metades até a falha ficar só com quem a causou (no máximo `isolationMax` requisições extras por
 * envio). `onResult` recebe cada parte com o resultado, na ordem em que foram enviadas.
 */
export function createRollSender(
  send: (entries: RollEntry[]) => Promise<RecordAttendanceResult>,
  onResult: (batch: OutboxEntry[], result: RecordAttendanceResult, timing: SendTiming) => void,
  max: number = ROLL_BATCH_MAX,
  isolationMax: number = ROLL_ISOLATION_MAX_REQUESTS,
  timeoutMs: number = ROLL_SEND_TIMEOUT_MS,
): RollSender {
  const outbox = new Map<string, OutboxEntry>();
  let flushing = false;
  let running: Promise<void> = Promise.resolve();
  const unanswered: RecordAttendanceResult = { ok: false, error: NETWORK_ERROR };

  /**
   * Uma requisição: o resultado dentro do tempo-limite; ou, passado o tempo-limite, a falha (sem
   * resposta) e a requisição que continua no ar (`late`).
   */
  async function attempt(
    batch: OutboxEntry[],
  ): Promise<{ result: RecordAttendanceResult; late?: Promise<RecordAttendanceResult> }> {
    let answer: Promise<RecordAttendanceResult>;
    try {
      answer = send(batch.map(({ studentId, status }) => ({ studentId, status }))).catch(
        () => unanswered,
      );
    } catch {
      answer = Promise.resolve(unanswered);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    try {
      const first = await Promise.race([answer, timeout]);
      return first === null ? { result: unanswered, late: answer } : { result: first };
    } finally {
      clearTimeout(timer);
    }
  }

  async function deliver(batch: OutboxEntry[], budget: { left: number }): Promise<void> {
    const { result: answered, late } = await attempt(batch);
    let result = answered;
    if (late) {
      onResult(batch, answered, "hang");
      // A fila espera a requisição pendurada: nada desta chamada sai antes dela.
      result = await late;
      onResult(batch, result, "late");
      // Num envio de vários alunos recusado por UM deles, as partes saem abaixo.
      if (!(batch.length > 1 && isEntryFailure(result))) return;
    }
    if (batch.length > 1 && isEntryFailure(result) && budget.left >= 2) {
      budget.left -= 2;
      const middle = Math.ceil(batch.length / 2);
      await deliver(batch.slice(0, middle), budget);
      await deliver(batch.slice(middle), budget);
      return;
    }
    onResult(batch, result, "answer");
  }

  async function flush(): Promise<void> {
    flushing = true;
    try {
      for (let batch = takeBatch(outbox, max); batch.length > 0; batch = takeBatch(outbox, max)) {
        await deliver(batch, { left: isolationMax });
      }
    } finally {
      // Na mesma volta em que a fila foi vista vazia: um push depois disto começa outro envio.
      flushing = false;
    }
  }

  return {
    push(entries) {
      enqueue(outbox, entries);
      if (!flushing) running = flush();
      return running;
    },
    idle() {
      return flushing ? running : Promise.resolve();
    },
    clear() {
      outbox.clear();
    },
  };
}
