import { describe, expect, it, vi } from "vitest";

import { clearRollStorage } from "@/components/app/sign-out-form";
import {
  failureSummary,
  initRollState,
  lostMarkText,
  markTapAction,
  NETWORK_ERROR,
  removeDropInAction,
  retryEntry,
  type RollEntry,
  type RollGroupsInput,
  type RollState,
  rollSync,
} from "@/components/classes/roll-state";
import {
  createRollStore,
  type LeftRoll,
  leftRollsOf,
  type RollLabel,
  type RollRead,
  type RollSend,
  type RollStore,
  type SentMark,
  moreMarksText,
  noticeMarks,
  rollLabelText,
  savingParts,
  stillSavingText,
  storedMarksText,
  unsavedMarkText,
} from "@/components/classes/roll-store";
import type { PersistedMark, RollStorage } from "@/components/classes/roll-tab";
import type { AttendanceStatus } from "@/lib/classes/domain";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import type { RollStudent } from "@/lib/classes/roll";

// Memória de chamadas da aba (roll-store.ts): a fila continua depois que a chamada sai da tela, a
// falha vira o aviso do layout, e a chamada que volta mostra o que está a caminho e o que falhou.

function student(id: number, fullName: string): RollStudent {
  return {
    studentId: `aaaaaaaa-0000-4000-8000-${String(id).padStart(12, "0")}`,
    fullName,
    registrationNumber: id,
    studentStatus: "active",
    archived: false,
    minor: false,
    experimental: false,
    mark: null,
  };
}

const ana = student(4, "Ana Almeida (fictício)");
const bia = student(7, "Bia Barros (fictício)");
const caio = student(12, "Caio Costa (fictício)");
const groups: RollGroupsInput = { main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] };

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const OTHER = "eeeeeeee-0000-4000-8000-000000000002";
/** Usuários da aba (quem fez a chamada). */
const USER_A = "dddddddd-0000-4000-8000-00000000000a";
const USER_B = "dddddddd-0000-4000-8000-00000000000b";
const label = (sessionId: string, slug = "academia-demo", userId = USER_A): RollLabel => ({
  userId,
  slug,
  href: `/app/${slug}/attendance/${sessionId}`,
  title: "Treino livre, 18/12",
  startTime: "07:00",
  endTime: "08:00",
});

/**
 * Servidor falso: cada envio fica esperando o teste responder (resultado ou queda da rede).
 * `entries` é o que foi marcado; `marks`, como foi ao servidor (com o id da aba e o seq).
 */
function fakeServer() {
  const calls: {
    entries: RollEntry[];
    marks: SentMark[];
    respond: (result: RecordAttendanceResult) => void;
    drop: () => void;
  }[] = [];
  const send: RollSend = (marks) =>
    new Promise((resolve, reject) => {
      calls.push({
        entries: marks.map(({ studentId, status }) => ({ studentId, status })),
        marks,
        respond: resolve,
        drop: () => reject(new TypeError("fetch")),
      });
    });
  return { calls, send };
}

/** Sem internet: a leitura que a fila pede não tem resposta. */
const noAnswer: RollRead = () => Promise.reject(new TypeError("fetch"));

const saved: RecordAttendanceResult = { ok: true, saved: 1 };
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Instante do servidor (ms) dos retratos e gravações destes testes. */
const T0 = Date.parse("2026-12-18T10:00:00Z");

/** A chamada monta com o retrato `snapshot`, feito no instante `renderedAt` do servidor. */
function openRoll(
  store: RollStore,
  send: RollSend,
  opts: {
    sessionId?: string;
    slug?: string;
    userId?: string;
    snapshot?: RollGroupsInput;
    renderedAt?: number;
    closed?: boolean;
    changedAt?: string;
    read?: RollRead;
  } = {},
) {
  const { sessionId = SESSION, slug, userId, snapshot = groups, renderedAt = T0, ...info } = opts;
  const { closed, changedAt, read = noAnswer } = info;
  const initial = initRollState(snapshot, { renderedAt, closed, changedAt });
  store.open(sessionId, {
    label: label(sessionId, slug, userId),
    initial,
    groups: snapshot,
    renderedAt,
    closed,
    changedAt,
    send,
    read,
  });
  return initial;
}

let readAt = T0;
/** A tela lê o banco e manda o que ficou parado (RollCall). `clock`: o relógio da aba, que a leitura traz. */
function readAndSend(
  store: RollStore,
  snapshot: RollGroupsInput = groups,
  over: { clock?: Record<string, number>; changedAt?: string } = {},
): number {
  readAt += 60_000;
  store.dispatch(SESSION, { type: "rebase", groups: snapshot, renderedAt: readAt, ...over });
  return store.resend(SESSION);
}

/** Um toque, como a chamada faz: mostra na hora e põe na fila de envio. */
function tap(
  store: RollStore,
  s: RollStudent,
  status: AttendanceStatus | null,
  sessionId = SESSION,
): number {
  const request = store.nextRequest();
  const entries = [{ studentId: s.studentId, status }];
  store.dispatch(sessionId, { type: "request", request, entries });
  store.send(
    sessionId,
    entries.map((e) => ({ ...e, request })),
  );
  return request;
}

function rowOf(store: RollStore, s: RollStudent, sessionId = SESSION) {
  const state: RollState | null = store.getState(sessionId);
  const row = state?.rows[s.studentId];
  if (!row) throw new Error(`a chamada não tem a linha de ${s.fullName}`);
  return row;
}

describe("roll-store: abrir e sair", () => {
  it("abrir sem nada guardado usa o mesmo estado que a tela já mostra", () => {
    const store = createRollStore();
    const initial = openRoll(store, fakeServer().send);
    expect(store.getState(SESSION)).toBe(initial);
    expect(store.getLeftRolls()).toEqual([]);
  });

  it("sair sem nada a caminho nem falha: sem aviso, e a página volta a mostrar o próprio retrato", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "present");
    server.calls[0]?.respond(saved);
    await tick();
    store.close(SESSION);
    expect(store.getState(SESSION)).toBeNull();
    expect(store.getLeftRolls()).toEqual([]);
  });

  it("diz se há uma chamada na tela: a que saiu dela, com marcação a caminho, não conta", () => {
    const store = createRollStore();
    expect(store.onScreen()).toBe(false);
    openRoll(store, fakeServer().send);
    tap(store, ana, "present");
    expect(store.onScreen()).toBe(true);
    store.close(SESSION);
    expect(store.onScreen()).toBe(false);
    openRoll(store, fakeServer().send, { sessionId: OTHER });
    expect(store.onScreen()).toBe(true);
  });

  it("uma aula que a aba não guarda: eventos, envios e espera não fazem nada", async () => {
    const store = createRollStore();
    store.dispatch(SESSION, { type: "settleSaved" });
    store.send(SESSION, [{ studentId: ana.studentId, status: "present", request: 1 }]);
    store.close(SESSION);
    await expect(store.idle(SESSION)).resolves.toBeUndefined();
    expect(store.getState(SESSION)).toBeNull();
  });

  it("só o navegador guarda chamadas (no servidor o módulo é compartilhado entre requisições)", () => {
    const store = createRollStore({ browserOnly: true });
    // Os testes rodam no Node, sem window: é como o servidor.
    expect(() => openRoll(store, fakeServer().send)).toThrow(
      "A chamada só guarda estado no navegador.",
    );
    expect(store.getState(SESSION)).toBeNull();
  });
});

describe("roll-store: a fila continua depois de sair da chamada", () => {
  it("gravação a caminho ao sair: aparece como salvando; a falha depois vira aviso com aluno, matrícula e marcação", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "absent");
    expect(server.calls).toHaveLength(1);

    store.close(SESSION);
    expect(store.getLeftRolls()).toEqual([
      { sessionId: SESSION, label: label(SESSION), saving: 1, failed: [] },
    ]);

    server.calls[0]?.drop();
    await tick();
    const [left] = store.getLeftRolls();
    expect(left).toEqual({
      sessionId: SESSION,
      label: label(SESSION),
      saving: 0,
      failed: [
        {
          studentId: ana.studentId,
          fullName: "Ana Almeida (fictício)",
          registrationNumber: 4,
          status: "absent",
          unsure: true,
        },
      ],
    });
    // A conexão caiu: a Falta pode estar no banco, e o aviso não diz que ela não foi salva
    // (roll-ROLL3-07, ux-UX3-03).
    expect(unsavedMarkText(left!.failed[0]!)).toBe(
      "Falta de Ana Almeida (fictício), matrícula 0004, está sem confirmação.",
    );
    // A falha fica guardada até a pessoa voltar à chamada (a fila já esvaziou).
    await expect(store.idle(SESSION)).resolves.toBeUndefined();
    expect(store.getLeftRolls()).toHaveLength(1);
  });

  it("gravação a caminho ao sair que dá certo: o aviso some", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, bia, "present");
    store.close(SESSION);
    expect(store.getLeftRolls()).toHaveLength(1);

    server.calls[0]?.respond(saved);
    await tick();
    expect(store.getLeftRolls()).toEqual([]);
    expect(store.getState(SESSION)).toBeNull();
  });

  it("falha que já estava na tela ao sair também vai para o aviso", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, caio, "excused");
    server.calls[0]?.respond({ ok: false, error: NETWORK_ERROR });
    await tick();
    // Com a chamada na tela, a falha está na linha, não no aviso.
    expect(rowOf(store, caio)).toMatchObject({ sync: "failed" });
    expect(store.getLeftRolls()).toEqual([]);

    store.close(SESSION);
    expect(store.getLeftRolls()).toEqual([
      {
        sessionId: SESSION,
        label: label(SESSION),
        saving: 0,
        failed: [
          {
            studentId: caio.studentId,
            fullName: "Caio Costa (fictício)",
            registrationNumber: 12,
            status: "excused",
            unsure: true,
          },
        ],
      },
    ]);
  });

  it("várias marcações: a fila manda uma requisição por vez, mesmo fora da tela", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "present");
    tap(store, bia, "absent");
    tap(store, caio, "present");
    store.close(SESSION);
    expect(server.calls).toHaveLength(1);
    expect(store.getLeftRolls()[0]?.saving).toBe(3);

    server.calls[0]?.respond(saved);
    await tick();
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1]?.entries).toEqual([
      { studentId: bia.studentId, status: "absent" },
      { studentId: caio.studentId, status: "present" },
    ]);
    server.calls[1]?.drop();
    await tick();
    expect(store.getLeftRolls()[0]).toMatchObject({
      saving: 0,
      failed: [
        { studentId: bia.studentId, status: "absent" },
        { studentId: caio.studentId, status: "present" },
      ],
    });
  });
});

describe("roll-store: de volta à chamada", () => {
  it("as falhas voltam às linhas com Tentar de novo, e o aviso daquela chamada sai", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "absent");
    store.close(SESSION);
    server.calls[0]?.drop();
    await tick();
    expect(store.getLeftRolls()).toHaveLength(1);

    const fresh = openRoll(store, server.send);
    expect(store.getState(SESSION)).not.toBe(fresh);
    expect(rowOf(store, ana)).toMatchObject({
      shown: null,
      saved: null,
      sync: "failed",
      failure: { status: "absent", message: NETWORK_ERROR },
    });
    expect(store.getLeftRolls()).toEqual([]);

    // "Tentar de novo" salva; sair de novo não deixa nada para trás.
    tap(store, ana, "absent");
    server.calls[1]?.respond(saved);
    await tick();
    expect(rowOf(store, ana)).toMatchObject({ shown: "absent", saved: "absent", sync: "saved" });
    store.close(SESSION);
    expect(store.getLeftRolls()).toEqual([]);
    expect(store.getState(SESSION)).toBeNull();
  });

  it("gravação antiga que falha com a chamada de volta na tela aparece na linha", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, bia, "excused");
    store.close(SESSION);

    openRoll(store, server.send);
    expect(rowOf(store, bia)).toMatchObject({ shown: "excused", sync: "pending" });
    expect(store.getLeftRolls()).toEqual([]);

    server.calls[0]?.drop();
    await tick();
    expect(rowOf(store, bia)).toMatchObject({
      shown: null,
      sync: "failed",
      failure: { status: "excused", message: NETWORK_ERROR },
    });
    // Está na linha, com a chamada na tela: não vai para o aviso.
    expect(store.getLeftRolls()).toEqual([]);
  });

  it("um toque novo depois de voltar vence a resposta antiga (os números crescem na aba)", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    const first = tap(store, caio, "present");
    store.close(SESSION);

    openRoll(store, server.send);
    const second = tap(store, caio, "absent");
    expect(second).toBeGreaterThan(first);
    // A mesma fila: o toque novo espera a requisição antiga terminar.
    expect(server.calls).toHaveLength(1);

    server.calls[0]?.respond(saved);
    await tick();
    expect(rowOf(store, caio)).toMatchObject({
      shown: "absent",
      saved: "present",
      sync: "pending",
    });
    server.calls[1]?.respond(saved);
    await tick();
    expect(rowOf(store, caio)).toMatchObject({ shown: "absent", saved: "absent", sync: "saved" });
  });

  it("idle espera a fila da aula esvaziar, inclusive com a chamada fora da tela", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "present");
    store.close(SESSION);
    let drained = false;
    const idle = store.idle(SESSION).then(() => {
      drained = true;
    });
    await tick();
    expect(drained).toBe(false);
    server.calls[0]?.respond(saved);
    await idle;
    expect(drained).toBe(true);
  });
});

describe("roll-store: retrato mais velho que a gravação confirmada", () => {
  const savedAt = (at: number): RecordAttendanceResult => ({ ok: true, saved: 1, at });
  const marked = (s: RollStudent, status: AttendanceStatus): RollStudent => ({
    ...s,
    mark: { status, dropIn: false },
  });

  it("a gravação confirmada fora da tela vale ao voltar, se a página foi feita antes dela", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send, { renderedAt: T0 });
    tap(store, ana, "absent");
    store.close(SESSION);
    // A gravação chega ao banco às T0 + 2 s, enquanto a pessoa volta para a chamada.
    server.calls[0]?.respond(savedAt(T0 + 2_000));
    await tick();
    expect(store.getLeftRolls()).toEqual([]);

    // A página voltou com um retrato feito às T0 + 1 s (ou do cache de voltar/avançar): sem a falta.
    const stale = openRoll(store, server.send, { renderedAt: T0 + 1_000 });
    expect(stale.rows[ana.studentId]?.saved).toBeNull();
    expect(rowOf(store, ana)).toMatchObject({ saved: "absent", shown: "absent", sync: "idle" });
  });

  it("um retrato feito depois da gravação manda (outro aparelho mudou a marcação)", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send, { renderedAt: T0 });
    tap(store, ana, "absent");
    server.calls[0]?.respond(savedAt(T0 + 2_000));
    await tick();
    store.close(SESSION);

    openRoll(store, server.send, {
      renderedAt: T0 + 3_000,
      snapshot: { ...groups, main: [marked(ana, "excused"), bia, caio] },
    });
    expect(rowOf(store, ana)).toMatchObject({ saved: "excused", shown: "excused", sync: "idle" });
  });

  it("com a chamada na tela, um retrato que chega atrasado não desfaz o que acabou de ser salvo", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send, { renderedAt: T0 });
    tap(store, bia, "excused");
    server.calls[0]?.respond(savedAt(T0 + 2_000));
    await tick();
    // O refresh da página foi feito às T0 + 1 s e só chega agora.
    store.dispatch(SESSION, { type: "rebase", groups, renderedAt: T0 + 1_000 });
    expect(rowOf(store, bia)).toMatchObject({ saved: "excused", shown: "excused", sync: "saved" });
  });
});

describe("roll-store: quem lê o aviso", () => {
  it("o aviso só muda quando muda uma chamada fora da tela (mesmo array enquanto nada muda)", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send);
    const empty = store.getLeftRolls();
    tap(store, ana, "present");
    expect(store.getLeftRolls()).toBe(empty);

    store.close(SESSION);
    const left = store.getLeftRolls();
    expect(left).not.toBe(empty);
    expect(store.getLeftRolls()).toBe(left);
  });

  it("cada chamada fica no seu aviso, com a academia dela", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send, { sessionId: SESSION, slug: "academia-demo" });
    tap(store, ana, "present", SESSION);
    store.close(SESSION);
    openRoll(store, server.send, { sessionId: OTHER, slug: "outra-academia" });
    tap(store, bia, "absent", OTHER);
    store.close(OTHER);

    expect(store.getLeftRolls().map((roll) => [roll.sessionId, roll.label.slug])).toEqual([
      [SESSION, "academia-demo"],
      [OTHER, "outra-academia"],
    ]);
  });

  it("avisa quem está inscrito a cada mudança, até cancelar a inscrição", async () => {
    const store = createRollStore();
    const server = fakeServer();
    let notified = 0;
    const unsubscribe = store.subscribe(() => {
      notified += 1;
    });
    openRoll(store, server.send);
    tap(store, ana, "present");
    expect(notified).toBe(2);
    unsubscribe();
    store.close(SESSION);
    expect(notified).toBe(2);
  });
});

describe("roll-store: textos do aviso", () => {
  const mark = {
    studentId: ana.studentId,
    fullName: "Ana Almeida (fictício)",
    registrationNumber: 4,
    unsure: false,
  };

  it("nomeia aluno, matrícula e marcação", () => {
    expect(unsavedMarkText({ ...mark, status: "present" })).toBe(
      "Presença de Ana Almeida (fictício), matrícula 0004, não foi salva.",
    );
    expect(unsavedMarkText({ ...mark, status: "absent" })).toBe(
      "Falta de Ana Almeida (fictício), matrícula 0004, não foi salva.",
    );
    expect(unsavedMarkText({ ...mark, status: "excused" })).toBe(
      "Falta justificada de Ana Almeida (fictício), matrícula 0004, não foi salva.",
    );
    expect(unsavedMarkText({ ...mark, status: null })).toBe(
      "Remoção do avulso Ana Almeida (fictício), matrícula 0004, não foi salva.",
    );
    // "Desfazer marcações" em quem é da turma: o aluno não é avulso.
    expect(unsavedMarkText({ ...mark, status: null, undo: true })).toBe(
      "Remoção da marcação de Ana Almeida (fictício), matrícula 0004, não foi salva.",
    );
    // Sem resposta do banco: pode estar salva.
    expect(unsavedMarkText({ ...mark, status: "absent", unsure: true })).toBe(
      "Falta de Ana Almeida (fictício), matrícula 0004, está sem confirmação.",
    );
  });

  it("depois de recarregar: quantas marcações e o que fazer agora", () => {
    expect(storedMarksText(1)).toBe(
      "1 marcação está sem confirmação. Volte para a chamada para enviá-la de novo.",
    );
    expect(storedMarksText(2)).toBe(
      "2 marcações estão sem confirmação. Volte para a chamada para enviá-las de novo.",
    );
  });

  it("gravações a caminho", () => {
    // O aviso põe a chamada no meio, com o horário inteiro numa linha, e termina a frase (antes:
    // "…07:00–08:00…", com as reticências coladas no horário; ux-UX3-09).
    const one = savingParts(1);
    expect(`${one.lead} ${rollLabelText(label(SESSION))}${one.tail}`).toBe(
      "1 marcação da chamada de Treino livre, 18/12, 07:00–08:00, ainda está sendo salva.",
    );
    expect(savingParts(3)).toEqual({
      lead: "3 marcações da chamada de",
      tail: ", ainda estão sendo salvas.",
    });
    expect(stillSavingText(1)).toBe("1 marcação ainda está sendo salva.");
    expect(stillSavingText(2)).toBe("2 marcações ainda estão sendo salvas.");
  });

  it("no máximo 3 marcações por chamada: com mais, as 2 primeiras e quantas faltam (ux-UX01-AVISO-LISTA-TUDO)", () => {
    const marks = Array.from({ length: 16 }, (_, i) => ({
      ...mark,
      studentId: `aaaaaaaa-0000-4000-8000-${String(100 + i).padStart(12, "0")}`,
      registrationNumber: 100 + i,
      status: "present" as const,
    }));
    expect(noticeMarks(marks.slice(0, 3))).toEqual({ listed: marks.slice(0, 3), more: 0 });
    expect(noticeMarks(marks.slice(0, 4))).toEqual({ listed: marks.slice(0, 2), more: 2 });
    expect(noticeMarks(marks)).toEqual({ listed: marks.slice(0, 2), more: 14 });
    // Diz o quê, também fora de contexto (leitor de tela navegando pela lista; ux-UX3-09).
    expect(moreMarksText(14)).toBe("E mais 14 marcações a conferir.");
    expect(moreMarksText(1)).toBe("E mais 1 marcação a conferir.");
  });
});

describe("roll-store: resposta perdida (roll-R1)", () => {
  /** Servidor com banco falso: `lose` grava e perde a resposta; `drop` nem chega ao banco. */
  function fakeDb() {
    const db = new Map<string, AttendanceStatus>();
    const calls: {
      entries: RollEntry[];
      commit: () => void;
      lose: () => void;
      drop: () => void;
    }[] = [];
    let at = T0;
    const apply = (entries: RollEntry[]) => {
      for (const e of entries) {
        if (e.status === null) db.delete(e.studentId);
        else db.set(e.studentId, e.status);
      }
    };
    const send: RollSend = (entries) =>
      new Promise((resolve, reject) => {
        calls.push({
          entries,
          commit: () => {
            apply(entries);
            at += 10;
            resolve({ ok: true, saved: entries.length, at });
          },
          lose: () => {
            apply(entries);
            at += 10;
            reject(new TypeError("Failed to fetch"));
          },
          drop: () => reject(new TypeError("Failed to fetch")),
        });
      });
    return { db, calls, send };
  }
  const marked = (s: RollStudent, status: AttendanceStatus): RollStudent => ({
    ...s,
    mark: { status, dropIn: false },
  });

  it("Falta por engano gravada sem resposta e Presente de novo sem conexão: a linha fica com Tentar de novo, e a nova tentativa acerta o banco", async () => {
    const store = createRollStore();
    const server = fakeDb();
    server.db.set(ana.studentId, "present");
    openRoll(store, server.send, {
      snapshot: { ...groups, main: [marked(ana, "present"), bia, caio] },
    });
    tap(store, ana, "absent");
    tap(store, ana, "present");
    server.calls[0]?.lose();
    await tick();
    server.calls[1]?.drop();
    await tick();

    expect(server.db.get(ana.studentId)).toBe("absent");
    expect(rowOf(store, ana)).toMatchObject({ shown: "present", sync: "failed" });
    expect(rollSync(store.getState(SESSION)!).failed).toBe(1);

    // Tocar no Presente que a tela mostra (ou "Tentar de novo") manda de novo, e o banco acerta.
    expect(markTapAction(rowOf(store, ana), "present")).toBe("send");
    tap(store, ana, "present");
    server.calls[2]?.commit();
    await tick();
    expect(server.db.get(ana.studentId)).toBe("present");
    expect(rowOf(store, ana)).toMatchObject({ shown: "present", sync: "saved", unsureAfter: null });
  });

  it("avulso incluído sem resposta e depois removido: a remoção vai ao banco", async () => {
    const store = createRollStore();
    const server = fakeDb();
    openRoll(store, server.send);
    const gil = {
      id: "bbbbbbbb-0000-4000-8000-000000000051",
      fullName: "Gil Gomes (fictício)",
      registrationNumber: 51,
      minor: false,
    };
    const request = store.nextRequest();
    store.dispatch(SESSION, { type: "addDropIn", request, student: gil });
    store.send(SESSION, [{ studentId: gil.id, status: "present", request }]);
    server.calls[0]?.lose();
    await tick();
    const row = store.getState(SESSION)!.rows[gil.id]!;
    expect(removeDropInAction(row)).toBe("send");
    const removal = store.nextRequest();
    store.dispatch(SESSION, {
      type: "request",
      request: removal,
      entries: [{ studentId: gil.id, status: null }],
    });
    store.send(SESSION, [{ studentId: gil.id, status: null, request: removal }]);
    server.calls[1]?.commit();
    await tick();
    expect(server.db.has(gil.id)).toBe(false);
    expect(store.getState(SESSION)!.rows[gil.id]).toBeUndefined();
  });
});

/**
 * Caminho real das marcações (fetch, fora da fila de Server Actions do Next): cada envio sai na
 * hora, e o banco aplica, por aluno e aba, só o seq maior que o último aplicado (migration
 * 20261222000100). `deliver(n)`: a requisição n chega ao servidor, é processada e responde.
 */
function seqServer(initial: Record<string, AttendanceStatus> = {}) {
  const db = new Map<string, AttendanceStatus>(Object.entries(initial));
  const clock = new Map<string, number>();
  let at = T0;
  type Call = {
    marks: SentMark[];
    signal: AbortSignal;
    settle: () => void;
    drop: () => void;
    done: boolean;
  };
  const calls: Call[] = [];
  const send: RollSend = (marks, signal) =>
    new Promise<RecordAttendanceResult>((resolve, reject) => {
      const call: Call = {
        marks,
        signal,
        done: false,
        settle: () => {
          call.done = true;
          let saved = 0;
          for (const m of marks) {
            const key = `${m.studentId}|${m.tabId}`;
            if ((clock.get(key) ?? 0) >= m.seq) continue; // mais velha da aba: ignorada
            clock.set(key, m.seq);
            if (m.status === null) db.delete(m.studentId);
            else db.set(m.studentId, m.status);
            saved += 1;
          }
          at += 100;
          resolve({ ok: true, saved, at });
        },
        drop: () => {
          call.done = true;
          reject(new TypeError("fetch"));
        },
      };
      calls.push(call);
    });
  return {
    db,
    calls,
    send,
    deliver(n: number) {
      const call = calls[n];
      if (!call || call.done) throw new Error(`a requisição ${n} não está no ar`);
      call.settle();
    },
    /** Retrato da página feito agora. */
    snapshot(): { groups: RollGroupsInput; renderedAt: number } {
      at += 100;
      const main = [ana, bia, caio].map((s) => {
        const status = db.get(s.studentId);
        return { ...s, mark: status ? { status, dropIn: false } : null };
      });
      return { renderedAt: at, groups: { main, onLeave: [], dropIns: [], others: [] } };
    },
  };
}

describe("roll-store: a requisição presa é cortada, e a que chega depois não vence uma marcação mais nova (o seq da aba; roll-R2, roll-ROLL2-01)", () => {
  it("ao sair e voltar: a falha aparece no corte, e o toque feito na volta sai em seguida e é salvo", async () => {
    vi.useFakeTimers();
    try {
      const store = createRollStore({ sendTimeoutMs: 1_000 });
      const server = seqServer();
      openRoll(store, server.send);
      tap(store, ana, "absent");
      store.close(SESSION);
      expect(store.getLeftRolls()[0]?.saving).toBe(1);

      // De volta à chamada: um toque novo.
      openRoll(store, server.send);
      tap(store, bia, "present");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(server.calls[0]!.signal.aborted).toBe(true);
      expect(rowOf(store, ana)).toMatchObject({
        sync: "failed",
        failure: { status: "absent", message: NETWORK_ERROR, unsure: true },
      });
      expect(server.calls).toHaveLength(2);
      server.deliver(1);
      await store.idle(SESSION);
      expect(rowOf(store, bia)).toMatchObject({ saved: "present", sync: "saved" });
      expect(rollSync(store.getState(SESSION)!)).toEqual({ pending: 0, failed: 1, unsure: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("Falta cortada, Presente tocado e um link: a Falta que ainda chega ao servidor é ignorada, e o banco e a tela ficam com o Presente", async () => {
    vi.useFakeTimers();
    try {
      const server = seqServer({ [ana.studentId]: "present" });
      const store = createRollStore({ sendTimeoutMs: 1_000 });
      const first = server.snapshot();
      openRoll(store, server.send, { snapshot: first.groups, renderedAt: first.renderedAt });

      tap(store, ana, "absent");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(rowOf(store, ana)).toMatchObject({ sync: "failed", failure: { status: "absent" } });
      // Tocar no Presente que a tela mostra manda de novo: a Falta pode ter chegado.
      expect(markTapAction(rowOf(store, ana), "present")).toBe("send");
      tap(store, ana, "present");
      store.close(SESSION);
      expect(server.calls).toHaveLength(2);
      // O seq do Presente é maior que o da Falta (a ordem dos toques).
      expect(server.calls[1]!.marks[0]!.seq).toBeGreaterThan(server.calls[0]!.marks[0]!.seq);
      expect(server.calls[1]!.marks[0]!.tabId).toBe(server.calls[0]!.marks[0]!.tabId);

      server.deliver(1); // o Presente grava primeiro
      await store.idle(SESSION);
      server.deliver(0); // a Falta chega por último: o banco a ignora
      expect(server.db.get(ana.studentId)).toBe("present");
      expect(store.getLeftRolls()).toEqual([]);
      const back = server.snapshot();
      openRoll(store, server.send, { snapshot: back.groups, renderedAt: back.renderedAt });
      expect(rowOf(store, ana)).toMatchObject({
        saved: "present",
        shown: "present",
        failure: null,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("roll-store: a memória da chamada é do usuário (security-SEC-S3-R1)", () => {
  it("outro usuário que abre a mesma chamada na aba começa do retrato, sem a falha nem a fila de quem saiu", async () => {
    const store = createRollStore();
    const serverA = fakeServer();
    openRoll(store, serverA.send, { userId: USER_A });
    tap(store, ana, "absent");
    tap(store, bia, "present");
    serverA.calls[0]?.drop();
    await tick();
    tap(store, caio, "excused");
    store.close(SESSION);
    expect(store.getLeftRolls()).toHaveLength(1);

    const serverB = fakeServer();
    const fresh = openRoll(store, serverB.send, { userId: USER_B });
    expect(store.getState(SESSION)).toBe(fresh);
    expect(rowOf(store, ana)).toMatchObject({ shown: null, sync: "idle", failure: null });
    expect(rowOf(store, caio)).toMatchObject({ shown: null, sync: "idle" });
    expect(store.getLeftRolls()).toEqual([]);

    // A fila de A não sai mais (nada com a sessão de B), e a resposta que estava no ar não conta.
    serverA.calls[1]?.respond({ ok: true, saved: 1 });
    await tick();
    expect(serverA.calls).toHaveLength(2);
    expect(serverB.calls).toHaveLength(0);
    expect(rowOf(store, bia)).toMatchObject({ shown: null, saved: null, sync: "idle" });
  });

  it("o mesmo usuário de volta continua de onde parou", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send, { userId: USER_A });
    tap(store, ana, "absent");
    server.calls[0]?.drop();
    await tick();
    store.close(SESSION);
    openRoll(store, server.send, { userId: USER_A });
    expect(rowOf(store, ana)).toMatchObject({ sync: "failed", failure: { status: "absent" } });
  });
});

describe("roll-store: o aviso de cada página (tests-T5)", () => {
  const left = (sessionId: string, slug: string, userId: string): LeftRoll => ({
    sessionId,
    label: label(sessionId, slug, userId),
    saving: 1,
    failed: [],
  });

  it("só as chamadas da academia da URL e do usuário da página", () => {
    const rolls = [
      left(SESSION, "academia-demo", USER_A),
      left(OTHER, "outra-academia", USER_A),
      left("eeeeeeee-0000-4000-8000-000000000003", "academia-demo", USER_B),
    ];
    expect(leftRollsOf(rolls, { slug: "academia-demo", userId: USER_A })).toEqual([rolls[0]]);
    expect(leftRollsOf(rolls, { slug: "outra-academia", userId: USER_A })).toEqual([rolls[1]]);
    expect(leftRollsOf(rolls, { slug: "academia-demo", userId: USER_B })).toEqual([rolls[2]]);
    expect(leftRollsOf(rolls, { slug: "outra-academia", userId: USER_B })).toEqual([]);
    // Nada fica de fora: o mesmo array (o aviso não renderiza de novo à toa).
    const mine = [rolls[0]!];
    expect(leftRollsOf(mine, { slug: "academia-demo", userId: USER_A })).toBe(mine);
  });

  it("na página da própria chamada, a fila guardada não aparece no aviso (ela sai de novo ali)", () => {
    const { href } = label(SESSION);
    const scope = { slug: "academia-demo", userId: USER_A };
    const stored = [{ ...left(SESSION, "academia-demo", USER_A), saving: 0, stored: 2 }];
    expect(leftRollsOf(stored, { ...scope, pathname: href })).toEqual([]);
    expect(leftRollsOf(stored, { ...scope, pathname: "/app/academia-demo" })).toBe(stored);
    // A que saiu da tela nesta página continua no aviso até a chamada abrir, como antes.
    const memory = [left(SESSION, "academia-demo", USER_A)];
    expect(leftRollsOf(memory, { ...scope, pathname: href })).toBe(memory);
  });

  it("pela memória da aba: chamadas de duas academias, cada uma no aviso da sua", async () => {
    const store = createRollStore();
    const server = fakeServer();
    openRoll(store, server.send, { sessionId: SESSION, slug: "academia-demo" });
    tap(store, ana, "present", SESSION);
    store.close(SESSION);
    openRoll(store, server.send, { sessionId: OTHER, slug: "outra-academia" });
    tap(store, bia, "absent", OTHER);
    store.close(OTHER);
    const all = store.getLeftRolls();
    expect(
      leftRollsOf(all, { slug: "outra-academia", userId: USER_A }).map((r) => r.sessionId),
    ).toEqual([OTHER]);
    expect(
      leftRollsOf(all, { slug: "academia-demo", userId: USER_A }).map((r) => r.sessionId),
    ).toEqual([SESSION]);
  });
});

// ---------------------------------------------------------------- aba: seq, fila guardada, conta

/** sessionStorage falso (o mesmo objeto sobrevive a "recarregar": um createRollStore novo). */
class MemoryStorage implements RollStorage {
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

/** A memória da aba de uma página (recarregar = outra página com o mesmo sessionStorage). */
function page(storage: MemoryStorage, now = () => T0) {
  return createRollStore({ storage: () => storage, now });
}

const queueKeys = (storage: MemoryStorage) =>
  [...storage.map.keys()].filter((k) => k.startsWith("beltflow.roll-queue.v1."));

describe("roll-store: id de aba e seq (defesa contra a inversão)", () => {
  it("cada marcação nova leva um seq novo e maior, com o mesmo id de aba; Tentar de novo leva o mesmo seq", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "absent");
    server.calls[0]!.drop(); // sem resposta: pode ter sido gravada
    await tick();
    tap(store, bia, "present");
    await tick();
    const [first] = server.calls[0]!.marks;
    const [second] = server.calls[1]!.marks;
    expect(first!.tabId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second!.tabId).toBe(first!.tabId);
    expect(second!.seq).toBeGreaterThan(first!.seq);
    server.calls[1]!.respond(saved);
    await tick();

    // "Tentar de novo" (roll-call.tsx: retryEntry): a mesma marcação, com o mesmo seq.
    const failure = rowOf(store, ana).failure!;
    expect(failure).toMatchObject({ status: "absent", seq: first!.seq, unsure: true });
    const request = store.nextRequest();
    store.dispatch(SESSION, {
      type: "request",
      request,
      entries: [{ studentId: ana.studentId, status: "absent" }],
    });
    store.send(SESSION, [
      { studentId: ana.studentId, status: "absent", request, seq: failure.seq },
    ]);
    await tick();
    expect(server.calls[2]!.marks).toEqual([
      { studentId: ana.studentId, status: "absent", tabId: first!.tabId, seq: first!.seq },
    ]);
    // E a marcação nova seguinte continua acima de todas.
    tap(store, caio, "excused");
    server.calls[2]!.respond(saved);
    await tick();
    expect(server.calls[3]!.marks[0]!.seq).toBeGreaterThan(second!.seq);
  });

  it("o seq só cresce na aba, mesmo com o relógio do aparelho voltando, e continua depois de recarregar", async () => {
    const storage = new MemoryStorage();
    let clock = T0;
    const server = fakeServer();
    const one = page(storage, () => clock);
    openRoll(one, server.send);
    tap(one, ana, "absent");
    clock = T0 - 60_000; // o relógio do aparelho voltou um minuto
    server.calls[0]!.respond(saved);
    await tick();
    tap(one, bia, "absent");
    await tick();
    const seqs = server.calls.map((c) => c.marks[0]!.seq);
    expect(seqs[1]).toBe(seqs[0]! + 1);
    server.calls[1]!.respond(saved);
    await tick();

    const two = page(storage, () => clock); // recarregou
    openRoll(two, server.send);
    tap(two, caio, "absent");
    await tick();
    expect(server.calls[2]!.marks[0]).toMatchObject({
      tabId: server.calls[0]!.marks[0]!.tabId,
      seq: seqs[1]! + 1,
    });
  });

  it("o relógio da aba no banco deixa as marcações novas acima do maior seq já aplicado", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    const asked: string[] = [];
    store.open(SESSION, {
      label: label(SESSION),
      initial: initRollState(groups, { renderedAt: T0 }),
      groups,
      renderedAt: T0,
      send: server.send,
      read: noAnswer,
      tabClock: async (tabId) => {
        asked.push(tabId);
        return T0 + 9_000_000;
      },
    });
    await tick();
    tap(store, ana, "present");
    await tick();
    expect(asked).toEqual([server.calls[0]!.marks[0]!.tabId]);
    expect(server.calls[0]!.marks[0]!.seq).toBe(T0 + 9_000_001);
  });
});

describe("roll-store: a fila a caminho sobrevive a recarregar a página (O3)", () => {
  it("recarregar com marcações a caminho: elas voltam às linhas e saem de novo depois da primeira leitura, com o mesmo id de aba e o mesmo seq", async () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    const old = fakeServer();
    openRoll(before, old.send);
    tap(before, ana, "absent");
    tap(before, bia, "excused"); // na fila, atrás da primeira
    expect(queueKeys(storage)).toHaveLength(1);
    const sentBefore = old.calls[0]!.marks[0]!;

    // A página recarrega: a requisição no ar não responde mais a ninguém.
    const after = page(storage);
    const server = fakeServer();
    openRoll(after, server.send);
    // O aviso delas nunca esteve na tela, e com a internet boa elas saem num instante: ele espera.
    expect(rowOf(after, ana)).toMatchObject({
      sync: "failed",
      failure: { status: "absent", waits: true },
    });
    expect(rowOf(after, bia).failure).toMatchObject({ status: "excused", waits: true });
    expect(after.hasUnsaved()).toBe(true);
    await tick();
    expect(server.calls).toEqual([]);
    expect(readAndSend(after)).toBe(2);
    expect(rowOf(after, ana)).toMatchObject({ shown: "absent", sync: "pending" });
    await tick();
    expect(server.calls).toHaveLength(1);
    const resent = server.calls[0]!.marks;
    expect(resent).toEqual(
      expect.arrayContaining([
        {
          studentId: ana.studentId,
          status: "absent",
          tabId: sentBefore.tabId,
          seq: sentBefore.seq,
        },
        expect.objectContaining({
          studentId: bia.studentId,
          status: "excused",
          tabId: sentBefore.tabId,
        }),
      ]),
    );
    server.calls[0]!.respond({ ok: true, saved: 2, at: readAt + 1 });
    await tick();
    expect(rowOf(after, ana)).toMatchObject({ saved: "absent", sync: "saved" });
    expect(rowOf(after, bia)).toMatchObject({ saved: "excused", sync: "saved" });
    // Tudo salvo: nada fica guardado, e outra recarga não manda nada.
    expect(queueKeys(storage)).toEqual([]);
    const again = page(storage);
    const none = fakeServer();
    openRoll(again, none.send);
    await tick();
    expect(none.calls).toEqual([]);
  });

  it("fica guardada a marcação sem confirmação (a caminho, cortada ou sem resposta); a salva e a recusada saem", async () => {
    vi.useFakeTimers();
    try {
      const storage = new MemoryStorage();
      const store = createRollStore({
        storage: () => storage,
        now: () => T0,
        sendTimeoutMs: 1_000,
      });
      const server = fakeServer();
      openRoll(store, server.send);
      const stored = () => {
        const key = queueKeys(storage)[0];
        const value = key ? (JSON.parse(storage.getItem(key)!) as { marks: SentMark[] }) : null;
        return (value?.marks ?? []).map((m) => m.studentId).sort();
      };
      tap(store, ana, "absent");
      expect(stored()).toEqual([ana.studentId]);
      await vi.advanceTimersByTimeAsync(1_000); // cortada: pode ter sido gravada, continua
      expect(stored()).toEqual([ana.studentId]);
      tap(store, bia, "present");
      await vi.advanceTimersByTimeAsync(0);
      expect(stored()).toEqual([ana.studentId, bia.studentId].sort());
      server.calls[1]!.respond(saved);
      await vi.advanceTimersByTimeAsync(0);
      expect(stored()).toEqual([ana.studentId]);
      tap(store, caio, "present");
      await vi.advanceTimersByTimeAsync(0);
      server.calls[2]!.respond({
        ok: false,
        error: "Recusado.",
        code: "correction_window_expired",
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(stored()).toEqual([ana.studentId]);
      expect(rowOf(store, ana)).toMatchObject({ sync: "failed", failure: { unsure: true } });
      // "Tentar de novo" (o mesmo seq) confirmado: sai.
      const failure = rowOf(store, ana).failure!;
      const request = store.nextRequest();
      store.dispatch(SESSION, {
        type: "request",
        request,
        entries: [{ studentId: ana.studentId, status: "absent" }],
      });
      store.send(SESSION, [
        { studentId: ana.studentId, status: "absent", request, seq: failure.seq },
      ]);
      await vi.advanceTimersByTimeAsync(0);
      server.calls[3]!.respond(saved);
      await vi.advanceTimersByTimeAsync(0);
      expect(stored()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("o avulso incluído antes de recarregar volta como linha, e a inclusão sai depois da leitura", async () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    const old = fakeServer();
    openRoll(before, old.send);
    const gil = {
      id: "aaaaaaaa-0000-4000-8000-000000000099",
      fullName: "Gil (fictício)",
      registrationNumber: 99,
      minor: true,
    };
    const request = before.nextRequest();
    before.dispatch(SESSION, { type: "addDropIn", request, student: gil });
    before.send(SESSION, [{ studentId: gil.id, status: "present", request }]);

    const after = page(storage);
    const server = fakeServer();
    openRoll(after, server.send); // o retrato não traz Gil (nada gravado ainda)
    const row = after.getState(SESSION)!.rows[gil.id];
    expect(row).toMatchObject({
      group: "dropIns",
      fullName: "Gil (fictício)",
      registrationNumber: 99,
      minor: true,
      shown: null,
      failure: { status: "present" },
    });
    expect(readAndSend(after)).toBe(1);
    await tick();
    expect(server.calls[0]!.marks).toEqual([
      expect.objectContaining({
        studentId: gil.id,
        status: "present",
        seq: old.calls[0]!.marks[0]!.seq,
      }),
    ]);
  });

  it("fila guardada de mais de 12 horas não sai (a pessoa já saiu do tatame)", async () => {
    const storage = new MemoryStorage();
    const before = page(storage, () => T0);
    openRoll(before, fakeServer().send);
    tap(before, ana, "absent");
    const after = page(storage, () => T0 + 12 * 60 * 60 * 1000 + 1);
    const server = fakeServer();
    openRoll(after, server.send);
    await tick();
    expect(server.calls).toEqual([]);
    expect(rowOf(after, ana)).toMatchObject({ shown: null, sync: "idle" });
    expect(queueKeys(storage)).toEqual([]);
  });
});

describe("roll-store: recarregar não passa por cima de outra pessoa (a trava, D-S16-3)", () => {
  const marked = (s: RollStudent, status: AttendanceStatus): RollStudent => ({
    ...s,
    mark: { status, dropIn: false },
  });
  /** O que a aba guardou de cada aluno. */
  const stored = (storage: MemoryStorage) => {
    const key = queueKeys(storage)[0];
    const queue = key ? (JSON.parse(storage.getItem(key)!) as { marks: PersistedMark[] }) : null;
    return queue?.marks ?? [];
  };
  /** A chamada com toques que ninguém respondeu, numa página que vai recarregar. */
  function parked(storage: MemoryStorage, snapshot = groups) {
    const store = page(storage);
    openRoll(store, fakeServer().send, { snapshot });
    return store;
  }

  it("cada marcação guarda o que o banco tinha no toque, e não o que a tela já mostra", () => {
    const storage = new MemoryStorage();
    const store = parked(storage, { ...groups, main: [marked(ana, "present"), bia, caio] });
    tap(store, ana, "absent");
    tap(store, bia, "excused");
    expect(stored(storage).map(({ status, tap }) => [status, tap])).toEqual([
      ["absent", { before: "present", mine: [], at: T0, sends: 0 }],
      ["excused", { before: null, mine: [], at: T0, sends: 0 }],
    ]);
    // Outro toque no mesmo aluno: a de antes, ainda sem resposta, pode ter chegado.
    tap(store, ana, "excused");
    expect(stored(storage).find((m) => m.studentId === ana.studentId)).toMatchObject({
      status: "excused",
      tap: { before: "present", mine: [{ status: "absent", seq: T0 }] },
    });
  });

  it("o aluno que outra pessoa mudou não sai: a linha pergunta, também na segunda recarga; os outros saem", async () => {
    const storage = new MemoryStorage();
    const before = parked(storage);
    tap(before, ana, "absent");
    tap(before, bia, "excused");

    const changed = { ...groups, main: [marked(ana, "present"), bia, caio] };
    for (let reload = 1; reload <= 2; reload += 1) {
      const after = page(storage);
      const server = fakeServer();
      openRoll(after, server.send, { snapshot: changed, renderedAt: T0 + reload * 60_000 });
      readAndSend(after, changed);
      await tick();
      // Antes: a Falta de Ana saía de novo e apagava o Presente que outra pessoa marcou depois.
      expect(server.calls.map((c) => c.entries)).toEqual([
        [{ studentId: bia.studentId, status: "excused" }],
      ]);
      expect(rowOf(after, ana)).toMatchObject({
        shown: "present",
        sync: "failed",
        failure: { status: "absent", unsure: true, system: "changed" },
      });
      expect(rowOf(after, bia)).toMatchObject({ shown: "excused", sync: "pending" });
      expect(stored(storage).map((m) => m.studentId)).toEqual([ana.studentId, bia.studentId]);
    }
  });

  it("o toque em Tentar de novo troca, com um seq novo, e a aba guarda o toque de agora", async () => {
    const storage = new MemoryStorage();
    tap(parked(storage), ana, "absent");
    const after = page(storage);
    const server = fakeServer();
    openRoll(after, server.send, {
      snapshot: { ...groups, main: [marked(ana, "present"), bia, caio] },
      renderedAt: T0 + 60_000,
    });
    const mark = retryEntry(rowOf(after, ana))!;
    const request = after.nextRequest();
    after.dispatch(SESSION, { type: "request", request, entries: [mark] });
    after.send(SESSION, [{ ...mark, request }]);
    await tick();
    expect(server.calls[0]!.marks[0]).toMatchObject({ status: "absent", seq: T0 + 1 });
    expect(stored(storage)[0]!.tap).toEqual({
      before: "present",
      mine: [{ status: "absent", seq: T0 }],
      at: T0,
      sends: 0,
    });
    server.calls[0]!.respond(saved);
    await tick();
    expect(rowOf(after, ana)).toMatchObject({ saved: "absent", sync: "saved", failure: null });
    expect(queueKeys(storage)).toEqual([]);
  });

  it("chamada fechada, desfazer e remover avulso, e fila de uma versão sem o toque: voltam às linhas e esperam a pessoa", async () => {
    const gil = {
      ...student(99, "Gil (fictício)"),
      mark: { status: "present" as const, dropIn: true },
    };
    const withGil = { ...groups, main: [marked(ana, "present"), bia, caio], dropIns: [gil] };
    const cases: { act: (store: RollStore) => void; closed?: boolean; old?: boolean }[] = [
      { act: (store) => tap(store, bia, "present"), closed: true },
      { act: (store) => tap(store, ana, null) },
      { act: (store) => tap(store, gil, null) },
      { act: (store) => tap(store, bia, "present"), old: true },
    ];
    for (const { act, closed, old } of cases) {
      const storage = new MemoryStorage();
      act(parked(storage, withGil));
      if (old) {
        const key = queueKeys(storage)[0]!;
        const queue = JSON.parse(storage.getItem(key)!) as { marks: PersistedMark[] };
        for (const mark of queue.marks) delete mark.tap;
        storage.setItem(key, JSON.stringify(queue));
      }
      const after = page(storage);
      const server = fakeServer();
      openRoll(after, server.send, { snapshot: withGil, renderedAt: T0 + 60_000, closed });
      await tick();
      expect(server.calls).toEqual([]);
      expect(rollSync(after.getState(SESSION)!)).toEqual({ pending: 0, failed: 1, unsure: 1 });
      expect(stored(storage)).toHaveLength(1);
    }
  });

  it("a marcação tinha chegado, outra pessoa a desfez, e a página recarregou: a leitura traz o relógio da aba, e a linha pergunta", async () => {
    const storage = new MemoryStorage();
    tap(parked(storage), ana, "absent");
    const [{ seq }] = stored(storage) as [PersistedMark];
    const after = page(storage);
    const server = fakeServer();
    openRoll(after, server.send, { renderedAt: T0 + 60_000 });
    // O retrato da página mostra a Ana como no toque, sem marcação: ele não sabe que a Falta chegou.
    expect(rowOf(after, ana)).toMatchObject({ sync: "failed", failure: { system: "same" } });
    expect(readAndSend(after, groups, { clock: { [ana.studentId]: seq } })).toBe(0);
    await tick();
    // Antes: a Falta saía com o retrato da página, o banco a ignorava, e a linha dizia "Salvo".
    expect(server.calls).toEqual([]);
    expect(rowOf(after, ana)).toMatchObject({ shown: null, failure: { system: "changed" } });
  });

  it("a aula foi cancelada e reaberta: a marcação guardada antes não sai com a página nova", async () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    openRoll(before, fakeServer().send, { changedAt: "antes" });
    tap(before, ana, "present");
    expect(stored(storage)[0]!.tap).toMatchObject({ changedAt: "antes" });
    const after = page(storage);
    const server = fakeServer();
    openRoll(after, server.send, { renderedAt: T0 + 60_000, changedAt: "depois" });
    await tick();
    expect(server.calls).toEqual([]);
    expect(rowOf(after, ana)).toMatchObject({ sync: "failed", failure: { system: "reopened" } });
    // O toque de agora é sobre a aula de agora: se falhar, a marcação volta a sair sozinha.
    const mark = retryEntry(rowOf(after, ana))!;
    const request = after.nextRequest();
    after.dispatch(SESSION, { type: "request", request, entries: [mark] });
    after.send(SESSION, [{ ...mark, request }]);
    expect(stored(storage)[0]!.tap).toMatchObject({ changedAt: "depois" });
    await tick();
    server.calls[0]!.drop();
    await tick();
    after.dispatch(SESSION, { type: "rebase", groups, renderedAt: T0 + 70_000, clock: {} });
    expect(after.resend(SESSION)).toBe(1);
  });

  it("recarregou, e o aluno não está mais na lista: a marcação guardada não some calada", () => {
    const storage = new MemoryStorage();
    const before = parked(storage);
    tap(before, ana, "present");
    tap(before, bia, null);
    const after = page(storage);
    openRoll(after, fakeServer().send, {
      snapshot: { ...groups, main: [caio] },
      renderedAt: T0 + 60_000,
    });
    // A aba não guarda o nome de quem é da turma. O desfazer já aconteceu: não há marcação para apagar.
    expect(after.getState(SESSION)!.lost).toEqual([
      { studentId: ana.studentId, fullName: null, status: "present" },
    ]);
    expect(lostMarkText(after.getState(SESSION)!.lost[0]!)).toBe(
      "Um aluno saiu da lista no sistema. A sua marcação (Presente) não entrou.",
    );
    expect(queueKeys(storage)).toEqual([]);
  });

  it("depois de recarregar, o leitor de tela ouve só o que ficou esperando a pessoa", () => {
    const storage = new MemoryStorage();
    const before = parked(storage);
    tap(before, ana, "absent");
    tap(before, bia, "excused");
    const after = page(storage);
    openRoll(after, fakeServer().send, {
      snapshot: { ...groups, main: [marked(ana, "present"), bia, caio] },
      renderedAt: T0 + 60_000,
    });
    expect(after.getState(SESSION)!.unannounced).toEqual({
      saved: 0,
      cleared: 0,
      failed: [],
      unsure: ["Ana Almeida (fictício)"],
      changed: ["Ana Almeida (fictício)"],
    });
  });
});

describe("roll-store: a hora em que a falha chega (ROLL_INSTANT_MS)", () => {
  it("o relógio do aparelho diz se ela é a resposta na hora ao toque; a que chega depois espera a lista parar", async () => {
    for (const [after, waits] of [
      [20, undefined],
      [6_000, true],
    ] as const) {
      let device = T0;
      const store = page(new MemoryStorage(), () => device);
      const server = fakeServer();
      openRoll(store, server.send);
      tap(store, ana, "absent");
      device += after;
      server.calls[0]!.drop();
      await tick();
      expect(rowOf(store, ana).failure!.waits).toBe(waits);
    }
  });
});

describe("roll-store: a fila lê o banco antes de mandar (Marcar todos presentes, e a que esperou)", () => {
  const marked = (s: RollStudent, status: AttendanceStatus, fromClosing?: true): RollStudent => ({
    ...s,
    mark: { status, dropIn: false, ...(fromClosing ? { fromClosing } : {}) },
  });
  /** Um servidor de leituras: cada uma espera o teste responder. */
  function fakeReads() {
    const reads: { tabId: string; answer: (r: Awaited<ReturnType<RollRead>>) => void }[] = [];
    const read: RollRead = (tabId) =>
      new Promise((answer) => {
        reads.push({ tabId, answer });
      });
    return { reads, read };
  }
  /** "Marcar todos presentes", como a chamada faz. */
  function markAll(store: RollStore, students: readonly RollStudent[]) {
    const request = store.nextRequest();
    const entries = students.map(({ studentId }) => ({ studentId, status: "present" as const }));
    store.dispatch(SESSION, { type: "request", request, entries });
    store.send(
      SESSION,
      entries.map((entry) => ({ ...entry, all: true, request })),
    );
  }

  it("Marcar todos: a tela marca já e guarda na aba; só saem as de quem ninguém marcou, e só a marcação vai ao servidor", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    const { reads, read } = fakeReads();
    openRoll(store, server.send, { read });
    markAll(store, [ana, bia, caio]);
    await tick();
    expect(rowOf(store, bia)).toMatchObject({ shown: "present", sync: "pending" });
    expect(server.calls).toEqual([]);
    // A aba que o celular descarta agora não perde o toque.
    expect(queueKeys(storage)).toHaveLength(1);
    expect(reads.map(({ tabId }) => tabId)).toEqual([store.tabId(SESSION)]);

    const read1 = { ...groups, main: [ana, marked(bia, "excused"), marked(caio, "present")] };
    reads[0]!.answer({ groups: read1, renderedAt: T0 + 5_000, clock: {} });
    await tick();
    // A do Caio já está como a pessoa quer: ela sai do mesmo jeito, e o banco não muda nada.
    expect(server.calls[0]!.entries.map((entry) => entry.studentId)).toEqual([
      ana.studentId,
      caio.studentId,
    ]);
    expect(Object.keys(server.calls[0]!.marks[0]!).sort()).toEqual([
      "seq",
      "status",
      "studentId",
      "tabId",
    ]);
    expect(rowOf(store, bia)).toMatchObject({ shown: "excused", saved: "excused", sync: "idle" });
    // Uma página mais velha que essa leitura, que só chega agora, não traz de volta o de antes.
    store.dispatch(SESSION, { type: "rebase", groups, renderedAt: T0 + 4_000 });
    expect(rowOf(store, bia)).toMatchObject({ shown: "excused" });
    server.calls[0]!.respond({ ok: true, saved: 1 });
    await tick();
    expect(queueKeys(storage)).toEqual([]);
    expect(rollSync(store.getState(SESSION)!)).toEqual({ pending: 0, failed: 0, unsure: 0 });
  });

  it("sem resposta: nada sai, e as marcações esperam o sinal com o toque guardado", async () => {
    const store = page(new MemoryStorage());
    const server = fakeServer();
    openRoll(store, server.send);
    markAll(store, [ana, bia]);
    await tick();
    expect(server.calls).toEqual([]);
    expect(rowOf(store, ana)).toMatchObject({
      sync: "failed",
      failure: { status: "present", unsure: true, tap: { before: null } },
    });
    expect(rowOf(store, ana).failure).not.toHaveProperty("unsent");
    readAndSend(store);
    await tick();
    expect(server.calls[0]!.entries).toHaveLength(2);
  });

  it("o servidor negou a leitura: as marcações vão, e a recusa dele diz à pessoa o que fazer", async () => {
    const store = page(new MemoryStorage());
    const server = fakeServer();
    openRoll(store, server.send, { read: async () => "signed_out" });
    markAll(store, [ana]);
    await tick();
    expect(store.getState(SESSION)!.denied).toBe("signed_out");
    server.calls[0]!.respond({ ok: false, error: "Entre de novo.", code: "not_authenticated" });
    await tick();
    expect(rowOf(store, ana).failure).toMatchObject({ code: "not_authenticated" });
  });

  it("um toque durante a leitura vale mais: a de Marcar todos daquele aluno não sai", async () => {
    const store = page(new MemoryStorage());
    const server = fakeServer();
    const { reads, read } = fakeReads();
    openRoll(store, server.send, { read });
    markAll(store, [ana, bia]);
    tap(store, bia, "absent");
    await tick();
    reads[0]!.answer({ groups, renderedAt: T0 + 5_000 });
    await tick();
    expect(server.calls[0]!.entries).toEqual([{ studentId: ana.studentId, status: "present" }]);
    server.calls[0]!.respond(saved);
    await tick();
    expect(server.calls[1]!.entries).toEqual([{ studentId: bia.studentId, status: "absent" }]);
  });

  it("fechada por outra pessoa desde o toque: nada sai, e a linha pergunta; a que já estava fechada aceita a correção", async () => {
    const closed = { ...groups, main: [marked(ana, "absent", true), bia, caio] };
    for (const [known, sent] of [
      ["antes", 0],
      ["depois", 1],
    ] as const) {
      const store = page(new MemoryStorage());
      const server = fakeServer();
      const { reads, read } = fakeReads();
      openRoll(store, server.send, {
        read,
        ...(sent ? { snapshot: closed, closed: true } : {}),
        changedAt: known,
      });
      markAll(store, [sent ? bia : ana]);
      await tick();
      reads[0]!.answer({
        groups: closed,
        renderedAt: T0 + 5_000,
        closed: true,
        changedAt: "depois",
      });
      await tick();
      expect(server.calls).toHaveLength(sent);
      if (!sent) expect(rowOf(store, ana)).toMatchObject({ failure: { unsent: true } });
    }
  });

  it("o aparelho dormiu com a leitura no ar: ela é velha, e a fila lê de novo, uma vez", async () => {
    let device = T0;
    const store = page(new MemoryStorage(), () => device);
    const server = fakeServer();
    const { reads, read } = fakeReads();
    openRoll(store, server.send, { read });
    markAll(store, [ana]);
    device += 600_000;
    reads[0]!.answer({ groups, renderedAt: T0 + 5_000 });
    await tick();
    expect(server.calls).toEqual([]);
    device += 600_000;
    reads[1]!.answer({
      groups: { ...groups, main: [marked(ana, "excused")] },
      renderedAt: T0 + 5_000,
    });
    await tick();
    expect(reads).toHaveLength(2);
    expect(server.calls).toEqual([]);
    expect(rowOf(store, ana)).toMatchObject({ shown: "excused", failure: null });
  });

  it("a resposta demorou mais de 2 segundos: a fila lê de novo e vê quem marcou no meio; duas lentas seguidas valem", async () => {
    for (const [second, sent] of [
      [marked(ana, "excused"), 0],
      [ana, 1],
    ] as const) {
      let device = T0;
      const store = page(new MemoryStorage(), () => device);
      const server = fakeServer();
      const { reads, read } = fakeReads();
      openRoll(store, server.send, { read });
      markAll(store, [ana]);
      await tick();
      device += 2_500;
      reads[0]!.answer({ groups, renderedAt: T0 + 1 });
      await tick();
      expect(server.calls).toEqual([]);
      device += 2_500;
      reads[1]!.answer({ groups: { ...groups, main: [second] }, renderedAt: T0 + 2_501 });
      await tick();
      expect(reads).toHaveLength(2);
      expect(server.calls).toHaveLength(sent);
    }
  });

  it("a pessoa saiu da conta, ou outra abriu a chamada, com a leitura no ar: nada sai", async () => {
    for (const leave of [
      (store: RollStore) => store.discardAll(),
      (store: RollStore) => void openRoll(store, fakeServer().send, { userId: USER_B }),
    ]) {
      const store = page(new MemoryStorage());
      const server = fakeServer();
      const { reads, read } = fakeReads();
      openRoll(store, server.send, { read });
      markAll(store, [ana]);
      await tick();
      leave(store);
      reads[0]!.answer({ groups, renderedAt: T0 + 5_000 });
      await tick();
      expect(server.calls).toEqual([]);
    }
  });

  it("de volta à chamada, a leitura é a da tela de agora", async () => {
    const store = page(new MemoryStorage());
    const server = fakeServer();
    openRoll(store, server.send);
    store.close(SESSION);
    const { reads, read } = fakeReads();
    openRoll(store, server.send, { read });
    markAll(store, [ana]);
    await tick();
    expect(reads).toHaveLength(1);
  });
});

describe("roll-store: o envio sozinho depois de uma leitura (resend)", () => {
  const twelveHours = 12 * 60 * 60 * 1000;
  /** A leitura da tela aberta: o que o banco tem, no instante dela. */
  let clock = T0;
  function read(store: RollStore, snapshot = groups) {
    clock += 1_000;
    store.dispatch(SESSION, { type: "rebase", groups: snapshot, renderedAt: clock });
  }
  /** A chamada com um toque em cada aluno, todos sem resposta. */
  async function parked(storage: MemoryStorage, now = () => T0) {
    const store = page(storage, now);
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "absent");
    tap(store, bia, "present");
    server.calls[0]!.drop();
    await tick();
    server.calls[1]!.drop();
    await tick();
    return { store, server };
  }

  it("manda tudo o que ficou parado num envio só, com o mesmo id de aba e o mesmo seq; sem leitura nova, nada sai", async () => {
    const { store, server } = await parked(new MemoryStorage());
    // Antes de uma leitura, a tela não sabe se alguém mudou os alunos.
    expect(store.resend(SESSION)).toBe(0);
    read(store);
    expect(store.resend(SESSION)).toBe(2);
    await tick();
    expect(server.calls).toHaveLength(3);
    expect(server.calls[2]!.marks).toEqual([server.calls[0]!.marks[0], server.calls[1]!.marks[0]]);
    expect(rollSync(store.getState(SESSION)!)).toEqual({ pending: 2, failed: 0, unsure: 0 });
    // O aviso das duas continua na tela enquanto elas vão (as linhas de baixo não sobem).
    expect(rowOf(store, ana).place).toMatchObject({ status: "absent", unsure: true });
    expect(failureSummary(store.getState(SESSION)!)).toMatchObject({ count: 2, sending: true });
    // A caminho, ela não sai de novo; e a que falhou espera a próxima leitura.
    expect(store.resend(SESSION)).toBe(0);
    server.calls[2]!.drop();
    await tick();
    expect(store.resend(SESSION)).toBe(0);
    read(store);
    expect(store.resend(SESSION)).toBe(2);
    server.calls[3]!.respond({ ok: true, saved: 2, at: clock + 1 });
    await tick();
    expect(rowOf(store, ana)).toMatchObject({ saved: "absent", sync: "saved", failure: null });
    expect(store.resend(SESSION)).toBe(0);
    expect(createRollStore().resend(SESSION)).toBe(0);
  });

  it("a que esperou demais na fila, atrás de uma presa, volta à linha sem sair quando outra pessoa mudou o aluno, com o toque e o seq de antes", async () => {
    const storage = new MemoryStorage();
    let device = T0;
    const store = page(storage, () => device);
    const server = fakeServer();
    const marked = { ...bia, mark: { status: "present" as const, dropIn: false } };
    const now = { ...groups, main: [ana, marked, caio] };
    openRoll(store, server.send, {
      read: async () => ({ groups: now, renderedAt: T0 + 1, clock: {} }),
    });
    tap(store, ana, "present"); // presa
    tap(store, bia, "absent"); // nunca saiu
    device += 20_000;
    server.calls[0]!.drop();
    await tick();
    expect(server.calls).toHaveLength(1);
    expect(rowOf(store, bia)).toMatchObject({
      sync: "failed",
      failure: { status: "absent", unsure: true, unsent: true, tap: { before: null, at: T0 } },
    });
    expect(queueKeys(storage)).toHaveLength(1);
    // Outra pessoa marcou a Bia enquanto ela esperava: só a da Ana sai.
    read(store, now);
    expect(store.resend(SESSION)).toBe(1);
    await tick();
    expect(server.calls[1]!.marks).toEqual([server.calls[0]!.marks[0]]);
    expect(rowOf(store, bia)).toMatchObject({ shown: "present", failure: { system: "changed" } });
  });

  it("no máximo 5 envios sozinhos por toque, contando os de cada recarga; o toque recomeça a conta", async () => {
    const storage = new MemoryStorage();
    tap(openedPage(storage), ana, "absent");
    let store = createRollStore();
    // Três recargas em que a tela lê e não consegue gravar: cada uma manda uma vez.
    for (let i = 1; i <= 3; i += 1) {
      store = openedPage(storage);
      read(store);
      expect(store.resend(SESSION)).toBe(1);
      await tick();
    }
    // Na última, a tela lê bem e não consegue gravar.
    for (const sent of [1, 1, 0]) {
      read(store);
      expect(store.resend(SESSION)).toBe(sent);
      await tick();
    }
    expect(rowOf(store, ana).failure).toMatchObject({ system: "same", tap: { sends: 5 } });
    // Recarregar de novo não dá mais envios.
    const again = openedPage(storage);
    read(again);
    expect(again.resend(SESSION)).toBe(0);
    const mark = retryEntry(rowOf(again, ana))!;
    const request = again.nextRequest();
    again.dispatch(SESSION, { type: "request", request, entries: [mark] });
    again.send(SESSION, [{ ...mark, request }]);
    await tick();
    read(again);
    expect(again.resend(SESSION)).toBe(1);
  });

  /** A página recarregada, em que nenhuma gravação chega. */
  function openedPage(storage: MemoryStorage) {
    const store = page(storage);
    openRoll(store, () => Promise.reject(new TypeError("fetch")));
    return store;
  }

  it("com a tela aberta por mais de 12 horas desde o toque: não sai mais, e a linha para de prometer", async () => {
    let device = T0;
    const { store, server } = await parked(new MemoryStorage(), () => device);
    device = T0 + twelveHours;
    read(store);
    expect(store.resend(SESSION)).toBe(2);
    await tick();
    server.calls[2]!.drop();
    await tick();
    device += 1;
    read(store);
    expect(store.resend(SESSION)).toBe(0);
    await tick();
    expect(server.calls).toHaveLength(3);
    const state = store.getState(SESSION)!;
    expect(failureSummary(state)).toMatchObject({ count: 2, sharedMessage: NETWORK_ERROR });
  });
});

describe("roll-store: a página recarregou longe da chamada (sair sem sinal derruba a memória da aba)", () => {
  it("o aviso diz de qual chamada são as marcações guardadas, e a chamada, ao abrir, lê o banco e as envia", async () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    openRoll(before, fakeServer().send); // ninguém responde
    tap(before, ana, "absent");
    tap(before, bia, "excused");
    before.close(SESSION);

    // Sem conexão, o Next troca o link por uma navegação que recarrega a aba. Antes: o aviso sumia.
    const after = page(storage);
    const stored = {
      sessionId: SESSION,
      label: label(SESSION),
      saving: 0,
      failed: [],
      stored: 2,
    };
    expect(after.getLeftRolls()).toEqual([stored]);
    expect(after.getLeftRolls()).toBe(after.getLeftRolls()); // o mesmo array enquanto nada muda
    // Recarregar, fechar e sair da academia por um link continuam perguntando.
    expect(after.hasUnsaved()).toBe(true);
    expect(after.unsavedRolls()).toEqual([
      { label: label(SESSION), onScreen: false, pending: 0, failed: 2, unsure: 2 },
    ]);

    const server = fakeServer();
    openRoll(after, server.send);
    expect(after.getLeftRolls()).toEqual([]);
    expect(readAndSend(after)).toBe(2);
    await tick();
    server.calls[0]!.respond({ ok: true, saved: 2, at: readAt + 1 });
    await tick();
    after.close(SESSION);
    expect(after.getLeftRolls()).toEqual([]);
    expect(after.hasUnsaved()).toBe(false);
    expect(page(storage).getLeftRolls()).toEqual([]);
  });

  it("outra chamada na tela: a memória e a fila guardada aparecem juntas, uma vez cada", () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    openRoll(before, fakeServer().send);
    tap(before, ana, "absent");

    const after = page(storage);
    openRoll(after, fakeServer().send, { sessionId: OTHER });
    tap(after, bia, "present", OTHER);
    after.close(OTHER);
    expect(after.getLeftRolls().map(({ sessionId, saving, stored }) => [sessionId, saving, stored]))
      // A da memória diz o que está a caminho; a guardada, quantas são.
      .toEqual([
        [OTHER, 1, undefined],
        [SESSION, 0, 1],
      ]);
  });

  it("a fila guardada não leva o nome de quem é da turma, só o da pessoa avulsa (para a linha voltar)", () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    openRoll(store, fakeServer().send);
    tap(store, ana, "absent");
    const raw = storage.getItem(queueKeys(storage)[0]!)!;
    expect(raw).not.toContain("Ana Almeida");
    expect(JSON.parse(raw)).toMatchObject({
      label: { slug: "academia-demo", title: "Treino livre, 18/12" },
    });
  });

  it("vencida, sem rótulo (versão anterior) ou de outra conta: o aviso da página não a mostra", () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    openRoll(before, fakeServer().send);
    tap(before, ana, "absent");
    const later = page(storage, () => T0 + 12 * 60 * 60 * 1000 + 1);
    expect(later.getLeftRolls()).toEqual([]);
    expect(later.hasUnsaved()).toBe(false);
    const left = page(storage).getLeftRolls();
    expect(leftRollsOf(left, { slug: "academia-demo", userId: USER_B })).toEqual([]);
    expect(leftRollsOf(left, { slug: "outra-academia", userId: USER_A })).toEqual([]);

    const key = queueKeys(storage)[0]!;
    const { label: _label, ...old } = JSON.parse(storage.getItem(key)!);
    storage.setItem(key, JSON.stringify(old));
    expect(page(storage).getLeftRolls()).toEqual([]);
  });

  it("aula cancelada no retrato: as marcações guardadas saem da aba, sem envio e sem aviso", async () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    openRoll(before, fakeServer().send);
    tap(before, ana, "absent");

    const after = page(storage);
    const server = fakeServer();
    const initial = initRollState(groups, { renderedAt: T0, cancelled: true });
    const { send } = server;
    const opening = {
      label: label(SESSION),
      initial,
      groups,
      renderedAt: T0,
      send,
      read: noAnswer,
    };
    after.open(SESSION, { ...opening, cancelled: true });
    await tick();
    expect(server.calls).toEqual([]);
    expect(queueKeys(storage)).toEqual([]);
    after.close(SESSION);
    expect(after.getLeftRolls()).toEqual([]);

    // A aula é reaberta e a página recarrega: nada de antes do cancelamento é gravado.
    const reopened = page(storage);
    openRoll(reopened, server.send, { renderedAt: T0 + 60_000 });
    await tick();
    expect(server.calls).toEqual([]);
  });

  it("a aula aparece cancelada com marcação esperando na fila: ela não sai mais", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "present"); // no ar
    tap(store, bia, "present"); // espera a de cima terminar
    store.dispatch(SESSION, {
      type: "rebase",
      groups,
      renderedAt: T0 + 60_000,
      cancelled: true,
    });
    expect(queueKeys(storage)).toEqual([]);
    server.calls[0]!.respond({ ok: false, error: "Aula cancelada.", code: "session_cancelled" });
    await tick();
    // Senão, com a aula reaberta por outra pessoa no meio, a marcação de antes seria gravada.
    expect(server.calls).toHaveLength(1);
  });

  it("o aluno saiu da lista com a pessoa marcando: a parada dele fica guardada até a linha sair da tela", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "present");
    server.calls[0]!.drop();
    await tick();
    const without = { ...groups, main: [bia, caio] };
    const read = { type: "rebase" as const, groups: without, renderedAt: T0 + 60_000 };
    store.dispatch(SESSION, { ...read, hold: true });
    expect(queueKeys(storage)).toHaveLength(1);
    store.dispatch(SESSION, { type: "releasePlaces" });
    expect(store.getState(SESSION)!.rows[ana.studentId]).toBeUndefined();
    expect(queueKeys(storage)).toEqual([]);
  });

  it("retrato novo que já traz a marcação sem confirmação: ela sai da aba", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "absent");
    server.calls[0]!.drop(); // foi gravada, e só a resposta se perdeu
    await tick();
    expect(queueKeys(storage)).toHaveLength(1);
    const fresh = {
      ...groups,
      main: [{ ...ana, mark: { status: "absent" as const, dropIn: false } }, bia, caio],
    };
    store.dispatch(SESSION, { type: "rebase", groups: fresh, renderedAt: T0 + 60_000 });
    expect(rowOf(store, ana)).toMatchObject({ saved: "absent", sync: "idle", failure: null });
    expect(queueKeys(storage)).toEqual([]);
    expect(page(storage).getLeftRolls()).toEqual([]);
  });

  it("recusada porque a academia está suspensa: ela continua guardada, e recarregar não a perde", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const server = fakeServer();
    openRoll(store, server.send);
    tap(store, ana, "absent");
    server.calls[0]!.respond({ ok: false, error: "Suspensa.", code: "academy_suspended" });
    await tick();
    expect(rowOf(store, ana)).toMatchObject({ sync: "failed", shown: null });
    expect(queueKeys(storage)).toHaveLength(1);
    const again = page(storage);
    openRoll(again, fakeServer().send);
    expect(rowOf(again, ana)).toMatchObject({ sync: "failed", failure: { status: "absent" } });
  });
});

describe("roll-store: outra conta na mesma aba (O4)", () => {
  it("a fila guardada de quem saiu nunca sai com a conta que entrou, e cada conta tem o seu id de aba", async () => {
    const storage = new MemoryStorage();
    const before = page(storage);
    const old = fakeServer();
    openRoll(before, old.send, { userId: USER_A });
    tap(before, ana, "absent");
    const tabOfA = old.calls[0]!.marks[0]!.tabId;

    // "Sair" recarrega a página; outra pessoa entra na mesma aba e abre a mesma chamada.
    const after = page(storage);
    const server = fakeServer();
    openRoll(after, server.send, { userId: USER_B });
    await tick();
    expect(server.calls).toEqual([]);
    expect(rowOf(after, ana)).toMatchObject({ shown: null, sync: "idle" });
    // Nada de A ficou na aba (nem o id de aba, nem a fila).
    expect([...storage.map.keys()].some((k) => k.includes(USER_A))).toBe(false);
    tap(after, bia, "present");
    await tick();
    expect(server.calls[0]!.marks[0]!.tabId).not.toBe(tabOfA);

    // A volta e abre a chamada: a fila dela foi apagada, nada sai.
    const third = page(storage);
    const back = fakeServer();
    openRoll(third, back.send, { userId: USER_A });
    await tick();
    expect(back.calls).toEqual([]);
  });
});

describe("Sair com marcação a caminho (discardAll)", () => {
  it("a resposta que chega depois não guarda a fila de novo, e o que não saiu não sai", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const { calls, send } = fakeServer();
    openRoll(store, send);
    tap(store, ana, "present");
    await tick();
    tap(store, bia, "absent");
    expect(calls).toHaveLength(1);
    expect(queueKeys(storage)).toHaveLength(1);

    store.discardAll();
    clearRollStorage(storage as unknown as Storage);
    calls[0]!.respond(saved);
    await tick();
    expect([...storage.map.keys()]).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("se a saída não acontecer, abrir a chamada volta a guardar", async () => {
    const storage = new MemoryStorage();
    const store = page(storage);
    const { send } = fakeServer();
    openRoll(store, send);
    store.discardAll();
    clearRollStorage(storage as unknown as Storage);
    openRoll(store, send);
    tap(store, ana, "present");
    expect(queueKeys(storage)).toHaveLength(1);
  });
});
