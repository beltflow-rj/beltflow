import { describe, expect, it, vi } from "vitest";

import {
  HUNG_ERROR,
  initRollState,
  markTapAction,
  NETWORK_ERROR,
  removeDropInAction,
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
  type RollSend,
  type RollStore,
  moreMarksText,
  noticeMarks,
  rollLabelText,
  savingParts,
  stillSavingText,
  unsavedMarkText,
} from "@/components/classes/roll-store";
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

/** Servidor falso: cada envio fica esperando o teste responder (resultado ou queda da rede). */
function fakeServer() {
  const calls: {
    entries: RollEntry[];
    respond: (result: RecordAttendanceResult) => void;
    drop: () => void;
  }[] = [];
  const send: RollSend = (entries) =>
    new Promise((resolve, reject) => {
      calls.push({ entries, respond: resolve, drop: () => reject(new TypeError("fetch")) });
    });
  return { calls, send };
}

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
  } = {},
) {
  const { sessionId = SESSION, slug, userId, snapshot = groups, renderedAt = T0 } = opts;
  const initial = initRollState(snapshot, { renderedAt });
  store.open(sessionId, {
    label: label(sessionId, slug, userId),
    initial,
    groups: snapshot,
    renderedAt,
    send,
  });
  return initial;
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
    // Sem resposta do banco: pode estar salva.
    expect(unsavedMarkText({ ...mark, status: "absent", unsure: true })).toBe(
      "Falta de Ana Almeida (fictício), matrícula 0004, está sem confirmação.",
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

describe("roll-store: requisição pendurada ao sair e voltar (roll-R2, roll-ROLL2-01)", () => {
  it("depois do tempo-limite, a falha aparece, e o toque feito na volta espera a requisição pendurada terminar", async () => {
    vi.useFakeTimers();
    try {
      const store = createRollStore({ sendTimeoutMs: 1_000 });
      const sent: RollEntry[][] = [];
      let settleFirst: (result: RecordAttendanceResult) => void = () => {};
      // A primeira requisição fica pendurada (conexão que caiu em silêncio); as outras respondem.
      const send: RollSend = (entries) => {
        sent.push(entries);
        return sent.length === 1
          ? new Promise<RecordAttendanceResult>((resolve) => {
              settleFirst = resolve;
            })
          : Promise.resolve({ ok: true, saved: entries.length, at: T0 + 2_000 });
      };
      openRoll(store, send);
      tap(store, ana, "absent");
      store.close(SESSION);
      expect(store.getLeftRolls()[0]?.saving).toBe(1);

      // De volta à chamada: um toque novo.
      openRoll(store, send);
      tap(store, bia, "present");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(rowOf(store, ana)).toMatchObject({
        sync: "failed",
        hung: 1,
        failure: { status: "absent", message: HUNG_ERROR, unsure: true },
      });
      // Bia espera: a requisição de Ana ainda pode chegar ao banco.
      await vi.advanceTimersByTimeAsync(5_000);
      expect(sent).toHaveLength(1);
      expect(rowOf(store, bia).sync).toBe("pending");

      // A de Ana chega (gravada): a falha vira Salvo, e só então a de Bia sai.
      settleFirst({ ok: true, saved: 1, at: T0 + 1_500 });
      await store.idle(SESSION);
      expect(sent.map((entries) => entries.map((e) => e.studentId))).toEqual([
        [ana.studentId],
        [bia.studentId],
      ]);
      expect(rowOf(store, ana)).toMatchObject({ saved: "absent", sync: "saved", hung: 0 });
      expect(rowOf(store, bia)).toMatchObject({ saved: "present", sync: "saved" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("roll-store: a requisição pendurada não é ultrapassada nem depois de uma navegação (roll-ROLL2-01, roll-ROLL2-03)", () => {
  // Modelo do caminho real: a fila da chamada manda pela fila de Server Actions do Next, que
  // despacha uma por vez; uma navegação (link, voltar) tira a ação da cabeça da fila e as
  // seguintes saem, mas o fetch da que saiu continua, e a promessa dela ainda resolve.
  function nextQueue(initial: Record<string, AttendanceStatus> = {}) {
    const db = new Map<string, AttendanceStatus>(Object.entries(initial));
    let clock = T0;
    type Call = { entries: RollEntry[]; started: boolean; settle: () => void };
    const calls: Call[] = [];
    const waiting: Call[] = [];
    let head: Call | null = null;
    const start = (call: Call) => {
      head = call;
      call.started = true;
    };
    const send: RollSend = (entries) =>
      new Promise<RecordAttendanceResult>((resolve) => {
        const call: Call = {
          entries,
          started: false,
          settle: () => {
            for (const e of entries) {
              if (e.status === null) db.delete(e.studentId);
              else db.set(e.studentId, e.status);
            }
            clock += 100;
            resolve({ ok: true, saved: entries.length, at: clock });
            if (head === call) {
              head = null;
              const next = waiting.shift();
              if (next) start(next);
            }
          },
        };
        calls.push(call);
        if (head === null) start(call);
        else waiting.push(call);
      });
    return {
      db,
      calls,
      send,
      /** A requisição chega ao servidor, grava e responde. */
      deliver(n: number) {
        const call = calls[n];
        if (!call?.started) throw new Error(`a requisição ${n} não saiu do navegador`);
        call.settle();
      },
      /** Navegação: a ação da cabeça sai da fila do Next, e a seguinte sai do navegador. */
      navigate() {
        if (!head) return;
        head = null;
        const next = waiting.shift();
        if (next) start(next);
      },
      started: () => calls.filter((c) => c.started).length,
      /** Retrato da página feito agora. */
      snapshot(): { groups: RollGroupsInput; renderedAt: number } {
        clock += 100;
        const main = [ana, bia, caio].map((s) => {
          const status = db.get(s.studentId);
          return { ...s, mark: status ? { status, dropIn: false } : null };
        });
        return { renderedAt: clock, groups: { main, onLeave: [], dropIns: [], others: [] } };
      },
    };
  }

  it("Falta pendurada, Presente tocado e um link: o banco termina com o Presente, e a tela também", async () => {
    vi.useFakeTimers();
    try {
      const world = nextQueue({ [ana.studentId]: "present" });
      const store = createRollStore({ sendTimeoutMs: 1_000 });
      const first = world.snapshot();
      openRoll(store, world.send, { snapshot: first.groups, renderedAt: first.renderedAt });

      tap(store, ana, "absent");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(rowOf(store, ana)).toMatchObject({ sync: "failed", failure: { status: "absent" } });
      tap(store, ana, "present");
      // Link para a tela Chamada: a fila do Next tira a Falta da cabeça.
      store.close(SESSION);
      world.navigate();
      await vi.advanceTimersByTimeAsync(0);
      // Antes: o Presente saía agora, era gravado, e a Falta pendurada chegava depois e vencia.
      expect(world.calls).toHaveLength(1);

      world.deliver(0);
      await vi.advanceTimersByTimeAsync(0);
      expect(world.calls).toHaveLength(2);
      world.deliver(1);
      await store.idle(SESSION);
      expect(world.db.get(ana.studentId)).toBe("present");
      const back = world.snapshot();
      openRoll(store, world.send, { snapshot: back.groups, renderedAt: back.renderedAt });
      expect(rowOf(store, ana)).toMatchObject({
        saved: "present",
        shown: "present",
        failure: null,
        hung: 0,
      });
      expect(store.getLeftRolls()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("voltar com a Falta pendurada: o retrato novo não encerra a dúvida, tocar no Presente mostrado manda de novo, e o banco acerta", async () => {
    vi.useFakeTimers();
    try {
      const world = nextQueue({ [ana.studentId]: "present" });
      const store = createRollStore({ sendTimeoutMs: 1_000 });
      const first = world.snapshot();
      openRoll(store, world.send, { snapshot: first.groups, renderedAt: first.renderedAt });
      tap(store, ana, "absent");
      await vi.advanceTimersByTimeAsync(1_000);
      store.close(SESSION);
      world.navigate();
      // Volta: retrato novo, feito com a Falta ainda no ar (o banco ainda tem Presente).
      const back = world.snapshot();
      openRoll(store, world.send, { snapshot: back.groups, renderedAt: back.renderedAt });
      const r = rowOf(store, ana);
      expect(r).toMatchObject({ shown: "present", sync: "failed", hung: 1 });
      // Antes: a dúvida acabava aqui, e tocar no Presente só desistia (nada ia ao banco).
      expect(markTapAction(r, "present")).toBe("send");
      tap(store, ana, "present");
      await vi.advanceTimersByTimeAsync(0);

      world.deliver(0); // a Falta chega ao servidor
      await vi.advanceTimersByTimeAsync(0);
      expect(world.db.get(ana.studentId)).toBe("absent");
      world.deliver(1); // e o Presente sai depois dela
      await store.idle(SESSION);
      expect(world.db.get(ana.studentId)).toBe("present");
      expect(rowOf(store, ana)).toMatchObject({ saved: "present", shown: "present", hung: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("com uma gravação pendurada, a marcação seguinte espera a caminho, em vez de virar Não salvo sem ter saído (roll-ROLL2-03)", async () => {
    vi.useFakeTimers();
    try {
      const world = nextQueue();
      const store = createRollStore({ sendTimeoutMs: 1_000 });
      const first = world.snapshot();
      openRoll(store, world.send, { snapshot: first.groups, renderedAt: first.renderedAt });
      tap(store, ana, "absent");
      await vi.advanceTimersByTimeAsync(100);
      tap(store, bia, "present");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(rowOf(store, bia)).toMatchObject({ sync: "pending", failure: null });
      expect(world.started()).toBe(1);

      world.deliver(0);
      await vi.advanceTimersByTimeAsync(0);
      world.deliver(1);
      await store.idle(SESSION);
      // Nenhuma falha falsa: as duas foram gravadas, e a tela diz isso.
      expect(rowOf(store, ana)).toMatchObject({ saved: "absent", sync: "saved" });
      expect(rowOf(store, bia)).toMatchObject({ saved: "present", sync: "saved" });
      expect(rollSync(store.getState(SESSION)!)).toEqual({ pending: 0, failed: 0, unsure: 0 });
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
