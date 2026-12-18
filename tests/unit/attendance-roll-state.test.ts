import { describe, expect, it } from "vitest";

import {
  announcementText,
  createRollSender,
  enqueue,
  failedRows,
  failureLabel,
  failureSummary,
  groupRows,
  hasAnyMark,
  initRollState,
  isEntryFailure,
  isNoop,
  NETWORK_ERROR,
  type OutboxEntry,
  retryEntries,
  type RollEntry,
  type RollEvent,
  rollCounts,
  rollReducer,
  type RollState,
  rollSync,
  someMainMarked,
  takeBatch,
  unmarkedMainIds,
  unsavedLeaveMessage,
} from "@/components/classes/roll-state";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import type { AttendanceStatus } from "@/lib/classes/domain";
import type { RollStudent } from "@/lib/classes/roll";

let next = 0;
function student(
  name: string,
  mark: AttendanceStatus | null = null,
  over: Partial<RollStudent> = {},
): RollStudent {
  next += 1;
  return {
    studentId: `aaaaaaaa-0000-4000-8000-${String(next).padStart(12, "0")}`,
    fullName: name,
    registrationNumber: next,
    studentStatus: "active",
    archived: false,
    minor: false,
    experimental: false,
    mark: mark ? { status: mark, dropIn: false } : null,
    ...over,
  };
}

const ok = { ok: true as const, saved: 1 };
const fail = (error = "Falhou.") => ({ ok: false as const, error });

function run(state: RollState, ...events: RollEvent[]): RollState {
  return events.reduce(rollReducer, state);
}

function row(state: RollState, s: RollStudent) {
  const r = state.rows[s.studentId];
  if (!r) throw new Error(`linha de ${s.fullName} não existe`);
  return r;
}

const entry = (s: RollStudent, status: AttendanceStatus | null, request: number): OutboxEntry => ({
  studentId: s.studentId,
  status,
  request,
});

describe("initRollState", () => {
  const ana = student("Ana", "present");
  const bia = student("Bia");
  const caio = student("Caio", "excused", { studentStatus: "on_leave" });
  const gil = student("Gil", null, {
    mark: { status: "present", dropIn: true },
  });
  const hugo = student("Hugo", "absent", { studentStatus: "cancelled" });
  const state = initRollState({
    main: [ana, bia],
    onLeave: [caio],
    dropIns: [gil],
    others: [hugo],
  });

  it("guarda o que o banco tem como estado salvo e mostrado", () => {
    expect(row(state, ana)).toMatchObject({ saved: "present", shown: "present", sync: "idle" });
    expect(row(state, bia)).toMatchObject({ saved: null, shown: null, group: "main" });
    expect(row(state, gil)).toMatchObject({ group: "dropIns", dropIn: true, shown: "present" });
    expect(groupRows(state, "others").map((r) => r.fullName)).toEqual(["Hugo"]);
  });

  it("conta como o cabeçalho: sem marcação só na lista principal", () => {
    expect(rollCounts(state)).toEqual({ present: 2, absent: 1, excused: 1, unmarked: 1 });
    expect(unmarkedMainIds(state)).toEqual([bia.studentId]);
    expect(someMainMarked(state)).toBe(true);
    expect(hasAnyMark(state)).toBe(true);
  });

  it("chamada sem nenhuma marcação", () => {
    const empty = initRollState({ main: [student("Davi")], onLeave: [], dropIns: [], others: [] });
    expect(hasAnyMark(empty)).toBe(false);
    expect(someMainMarked(empty)).toBe(false);
  });
});

describe("rollReducer: toques e respostas", () => {
  const ana = student("Ana");
  const base = initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] });

  it("mostra a escolha na hora e espera o banco", () => {
    const s = run(base, {
      type: "request",
      request: 1,
      entries: [{ studentId: ana.studentId, status: "present" }],
    });
    expect(row(s, ana)).toMatchObject({
      shown: "present",
      saved: null,
      sync: "pending",
      latest: 1,
    });
    expect(rollSync(s)).toEqual({ pending: 1, failed: 0 });
    expect(rollCounts(s).present).toBe(1);
  });

  it("tocar na marcação que já aparece não faz nada", () => {
    const s = run(base, {
      type: "request",
      request: 1,
      entries: [{ studentId: ana.studentId, status: "absent" }],
    });
    expect(isNoop(row(s, ana), "absent")).toBe(true);
    expect(isNoop(row(s, ana), "present")).toBe(false);
  });

  it("sucesso da última requisição: Salvo, e o Salvo passa depois", () => {
    const s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: ok },
    );
    expect(row(s, ana)).toMatchObject({
      shown: "present",
      saved: "present",
      sync: "saved",
      confirmed: 1,
    });
    expect(s.savedVersion).toBe(1);
    expect(row(run(s, { type: "settleSaved" }), ana).sync).toBe("idle");
  });

  it("toques rápidos: a resposta antiga não sobrescreve a escolha nova", () => {
    let s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "absent" }] },
    );
    // A primeira volta: o banco tem "presente", mas a tela continua em "falta", esperando a 2.
    s = run(s, { type: "resolve", entries: [entry(ana, "present", 1)], result: ok });
    expect(row(s, ana)).toMatchObject({ shown: "absent", saved: "present", sync: "pending" });
    s = run(s, { type: "resolve", entries: [entry(ana, "absent", 2)], result: ok });
    expect(row(s, ana)).toMatchObject({ shown: "absent", saved: "absent", sync: "saved" });
  });

  it("resposta fora de ordem não volta o estado salvo para trás", () => {
    let s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "excused" }] },
      { type: "resolve", entries: [entry(ana, "excused", 2)], result: ok },
    );
    s = run(s, { type: "resolve", entries: [entry(ana, "present", 1)], result: ok });
    expect(row(s, ana)).toMatchObject({ shown: "excused", saved: "excused", confirmed: 2 });
  });

  it("falha da última requisição: volta ao que o banco tem e guarda o que tentar de novo", () => {
    const s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: fail("Sem rede.") },
    );
    expect(row(s, ana)).toMatchObject({
      shown: null,
      saved: null,
      sync: "failed",
      failure: { message: "Sem rede.", status: "present" },
    });
    expect(rollSync(s)).toEqual({ pending: 0, failed: 1 });
    expect(s.unannounced.failed).toEqual(["Ana"]);
  });

  it("falha de requisição superada é ignorada; a nova decide", () => {
    let s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: fail() },
    );
    expect(row(s, ana)).toMatchObject({ shown: "absent", sync: "pending", failure: null });
    s = run(s, { type: "resolve", entries: [entry(ana, "absent", 2)], result: ok });
    expect(row(s, ana)).toMatchObject({ shown: "absent", saved: "absent", sync: "saved" });
  });

  it("a anterior gravou e a última falhou: a tela volta para o que a anterior gravou", () => {
    const s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: ok },
      { type: "resolve", entries: [entry(ana, "present", 2)], result: fail() },
    );
    expect(row(s, ana)).toMatchObject({
      shown: "absent",
      saved: "absent",
      sync: "failed",
      failure: { status: "present" },
    });
  });

  it("falha numa escolha que o banco já tem não deixa nada pendente", () => {
    const marked = student("Bia", "present");
    let s = initRollState({ main: [marked], onLeave: [], dropIns: [], others: [] });
    s = run(
      s,
      { type: "request", request: 1, entries: [{ studentId: marked.studentId, status: "absent" }] },
      {
        type: "request",
        request: 2,
        entries: [{ studentId: marked.studentId, status: "present" }],
      },
      { type: "resolve", entries: [entry(marked, "absent", 1)], result: fail() },
      { type: "resolve", entries: [entry(marked, "present", 2)], result: fail() },
    );
    expect(row(s, marked)).toMatchObject({ shown: "present", sync: "idle", failure: null });
  });

  it("tocar de novo no que a tela mostra, depois de uma falha, desiste da mudança", () => {
    const s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: fail() },
      { type: "dismissFailure", studentId: ana.studentId },
    );
    expect(row(s, ana)).toMatchObject({ shown: null, sync: "idle", failure: null });
  });
});

describe("rollReducer: avulsos", () => {
  const gil = {
    id: "bbbbbbbb-0000-4000-8000-000000000001",
    fullName: "Gil",
    registrationNumber: 7,
    minor: true,
  };
  const ana = student("Ana");
  const base = initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] });

  it("incluir avulso cria a linha presente, em ordem de nome, e espera o banco", () => {
    const zeca = { ...gil, id: "bbbbbbbb-0000-4000-8000-000000000002", fullName: "Zeca" };
    const s = run(
      base,
      { type: "addDropIn", request: 1, student: zeca },
      { type: "addDropIn", request: 2, student: gil },
    );
    expect(groupRows(s, "dropIns").map((r) => r.fullName)).toEqual(["Gil", "Zeca"]);
    expect(s.rows[gil.id]).toMatchObject({
      shown: "present",
      saved: null,
      dropIn: true,
      minor: true,
      sync: "pending",
    });
    expect(rollCounts(s)).toMatchObject({ present: 2, unmarked: 1 });
  });

  it("remover avulso confirmado tira a linha", () => {
    let s = run(
      base,
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: ok,
      },
    );
    expect(s.rows[gil.id]?.saved).toBe("present");
    s = run(
      s,
      { type: "request", request: 2, entries: [{ studentId: gil.id, status: null }] },
      { type: "resolve", entries: [{ studentId: gil.id, status: null, request: 2 }], result: ok },
    );
    expect(s.rows[gil.id]).toBeUndefined();
    expect(s.order.dropIns).toEqual([]);
  });

  it("remover avulso que falhou volta a presença e oferece tentar de novo", () => {
    const s = run(
      base,
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: ok,
      },
      { type: "request", request: 2, entries: [{ studentId: gil.id, status: null }] },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: null, request: 2 }],
        result: fail(),
      },
    );
    expect(s.rows[gil.id]).toMatchObject({
      shown: "present",
      sync: "failed",
      failure: { status: null },
    });
  });

  it("inclusão que falhou pode ser descartada; avulso gravado não", () => {
    let s = run(
      base,
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: fail(),
      },
    );
    expect(s.rows[gil.id]).toMatchObject({ shown: null, saved: null, sync: "failed" });
    s = run(s, { type: "discardRow", studentId: gil.id });
    expect(s.rows[gil.id]).toBeUndefined();

    const saved = run(
      base,
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: ok,
      },
      { type: "discardRow", studentId: gil.id },
    );
    expect(saved.rows[gil.id]).toBeDefined();
  });

  it("aluno da lista principal nunca é descartado", () => {
    const s = run(base, { type: "discardRow", studentId: ana.studentId });
    expect(s).toBe(base);
  });
});

describe("rollReducer: anúncios", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const base = initRollState({ main: [ana, bia], onLeave: [], dropIns: [], others: [] });

  it("junta os resultados num anúncio só e permite repetir o mesmo texto", () => {
    let s = run(
      base,
      {
        type: "request",
        request: 1,
        entries: [
          { studentId: ana.studentId, status: "present" },
          { studentId: bia.studentId, status: "present" },
        ],
      },
      {
        type: "resolve",
        entries: [entry(ana, "present", 1), entry(bia, "present", 1)],
        result: ok,
      },
    );
    expect(s.unannounced.saved).toBe(2);
    s = run(s, { type: "announce" });
    expect(s.announcement).toEqual({ text: "2 marcações salvas.", version: 1 });
    expect(s.unannounced).toEqual({ saved: 0, failed: [] });
    // Nada novo: não anuncia de novo.
    expect(run(s, { type: "announce" })).toBe(s);
  });

  it("textos", () => {
    expect(announcementText(1, [])).toBe("Marcação salva.");
    expect(announcementText(0, ["Ana"])).toBe("Não foi possível salvar a marcação de Ana.");
    expect(announcementText(3, ["Ana", "Bia"])).toBe(
      "3 marcações salvas. 2 marcações não foram salvas.",
    );
    expect(announcementText(0, [])).toBe("");
  });
});

describe("fila de envio", () => {
  const ana = student("Ana");
  const bia = student("Bia");

  it("o toque novo substitui o antigo que ainda não saiu, no mesmo lugar da fila", () => {
    const outbox = new Map<string, OutboxEntry>();
    enqueue(outbox, [entry(ana, "present", 1), entry(bia, "present", 1)]);
    enqueue(outbox, [entry(ana, "absent", 2)]);
    expect(takeBatch(outbox)).toEqual([entry(ana, "absent", 2), entry(bia, "present", 1)]);
    expect(outbox.size).toBe(0);
  });

  it("manda no máximo 300 por envio", () => {
    const outbox = new Map<string, OutboxEntry>();
    const many = Array.from({ length: 301 }, (_, i) => ({
      studentId: `cccccccc-0000-4000-8000-${String(i).padStart(12, "0")}`,
      status: "present" as const,
      request: 1,
    }));
    enqueue(outbox, many);
    expect(takeBatch(outbox)).toHaveLength(300);
    expect(takeBatch(outbox)).toHaveLength(1);
    expect(takeBatch(outbox)).toEqual([]);
  });
});

describe("createRollSender", () => {
  type Deferred = { entries: RollEntry[]; resolve: () => void; reject: () => void };

  /** Envio falso: cada chamada fica esperando o teste responder (ok ou exceção). */
  function fakeSend() {
    const calls: Deferred[] = [];
    const send = (entries: RollEntry[]) =>
      new Promise<{ ok: true; saved: number }>((resolve, reject) => {
        calls.push({
          entries,
          resolve: () => resolve({ ok: true, saved: entries.length }),
          reject: () => reject(new Error("rede")),
        });
      });
    return { calls, send };
  }

  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");

  it("uma requisição por vez; o que chega no meio sai junto na próxima, só a última escolha", async () => {
    const { calls, send } = fakeSend();
    const results: { batch: OutboxEntry[]; ok: boolean }[] = [];
    const sender = createRollSender(send, (batch, result) =>
      results.push({ batch, ok: result.ok }),
    );

    const done = sender.push([entry(ana, "present", 1)]);
    expect(calls).toHaveLength(1);
    // Enquanto a primeira está no ar: nada sai; Bia troca de ideia antes do envio.
    void sender.push([entry(bia, "present", 2)]);
    void sender.push([entry(caio, "excused", 3)]);
    void sender.push([entry(bia, "absent", 4)]);
    expect(calls).toHaveLength(1);

    calls[0]?.resolve();
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.entries).toEqual([
      { studentId: bia.studentId, status: "absent" },
      { studentId: caio.studentId, status: "excused" },
    ]);
    calls[1]?.resolve();
    await done;

    expect(results.map((r) => r.batch.map((e) => e.request))).toEqual([[1], [4, 3]]);
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it("exceção vira falha de rede e a fila continua", async () => {
    const { calls, send } = fakeSend();
    const results: { request: number; error?: string }[] = [];
    const sender = createRollSender(send, (batch, result) =>
      results.push({
        request: batch[0]?.request ?? 0,
        error: result.ok ? undefined : result.error,
      }),
    );
    const done = sender.push([entry(ana, "present", 1)]);
    void sender.push([entry(bia, "present", 2)]);
    calls[0]?.reject();
    await tick();
    calls[1]?.resolve();
    await done;
    expect(results).toEqual([
      { request: 1, error: NETWORK_ERROR },
      { request: 2, error: undefined },
    ]);
  });

  it("depois de esvaziar, um envio novo sai na hora", async () => {
    const { calls, send } = fakeSend();
    const sender = createRollSender(send, () => {});
    const first = sender.push([entry(ana, "present", 1)]);
    calls[0]?.resolve();
    await first;
    void sender.push([entry(ana, "absent", 2)]);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.entries).toEqual([{ studentId: ana.studentId, status: "absent" }]);
  });

  it("divide em envios de no máximo 300", async () => {
    const sizes: number[] = [];
    const sender = createRollSender(
      async (entries) => {
        sizes.push(entries.length);
        return { ok: true, saved: entries.length };
      },
      () => {},
    );
    await sender.push(
      Array.from({ length: 650 }, (_, i) => ({
        studentId: `dddddddd-0000-4000-8000-${String(i).padStart(12, "0")}`,
        status: "present" as const,
        request: 1,
      })),
    );
    expect(sizes).toEqual([300, 300, 50]);
  });
});

describe("createRollSender: um aluno com problema não derruba o envio inteiro", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");
  const davi = student("Davi");
  const NOT_ELIGIBLE = "Este aluno não pode entrar na turma nem na chamada.";

  /** Envio falso: falha (como a RPC, tudo ou nada) se algum dos `bad` está no envio. */
  function rpc(bad: Set<string>, code = "student_not_eligible") {
    const sent: string[][] = [];
    const send = async (entries: RollEntry[]): Promise<RecordAttendanceResult> => {
      sent.push(entries.map((e) => e.studentId));
      return entries.some((e) => bad.has(e.studentId))
        ? { ok: false, error: NOT_ELIGIBLE, code }
        : { ok: true, saved: entries.length };
    };
    return { send, sent };
  }

  function collect() {
    const results: { ids: string[]; ok: boolean; error?: string }[] = [];
    const onResult = (batch: OutboxEntry[], result: RecordAttendanceResult) =>
      results.push({
        ids: batch.map((e) => e.studentId),
        ok: result.ok,
        error: result.ok ? undefined : result.error,
      });
    return { results, onResult };
  }

  it("divide ao meio até isolar quem falhou; os outros são salvos", async () => {
    const { send, sent } = rpc(new Set([bia.studentId]));
    const { results, onResult } = collect();
    const sender = createRollSender(send, onResult);
    await sender.push([
      entry(ana, "present", 1),
      entry(bia, "present", 1),
      entry(caio, "present", 1),
    ]);

    expect(results).toEqual([
      { ids: [ana.studentId], ok: true, error: undefined },
      { ids: [bia.studentId], ok: false, error: NOT_ELIGIBLE },
      { ids: [caio.studentId], ok: true, error: undefined },
    ]);
    // [Ana, Bia, Caio] → [Ana, Bia] → [Ana], [Bia] → [Caio].
    expect(sent).toHaveLength(5);
  });

  it("no estado da chamada, só a linha do aluno com problema falha", async () => {
    const { send } = rpc(new Set([bia.studentId]));
    let state = initRollState({ main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] });
    const all = [ana, bia, caio].map((s) => ({
      studentId: s.studentId,
      status: "present" as const,
    }));
    state = run(state, { type: "request", request: 1, entries: all });
    const sender = createRollSender(send, (batch, result) => {
      state = run(state, { type: "resolve", entries: batch, result });
    });
    await sender.push(all.map((e) => ({ ...e, request: 1 })));

    expect(row(state, ana)).toMatchObject({ saved: "present", sync: "saved", failure: null });
    expect(row(state, caio)).toMatchObject({ saved: "present", sync: "saved", failure: null });
    expect(row(state, bia)).toMatchObject({
      saved: null,
      shown: null,
      sync: "failed",
      failure: { message: NOT_ELIGIBLE, status: "present" },
    });
  });

  it("erro da aula inteira (prazo, aula cancelada, sem permissão) não divide o envio", async () => {
    for (const code of ["correction_window_expired", "session_cancelled", "forbidden"]) {
      const { send, sent } = rpc(new Set([ana.studentId]), code);
      const { results, onResult } = collect();
      await createRollSender(send, onResult).push([
        entry(ana, "present", 1),
        entry(bia, "present", 1),
      ]);
      expect(sent).toHaveLength(1);
      expect(results).toEqual([
        { ids: [ana.studentId, bia.studentId], ok: false, error: NOT_ELIGIBLE },
      ]);
    }
  });

  it("falha de rede (sem código) também falha o envio todo, sem reenviar sozinho", async () => {
    const sent: number[] = [];
    const { results, onResult } = collect();
    const sender = createRollSender(async (entries) => {
      sent.push(entries.length);
      throw new Error("rede");
    }, onResult);
    await sender.push([entry(ana, "present", 1), entry(bia, "present", 1)]);
    expect(sent).toEqual([2]);
    expect(results).toEqual([
      { ids: [ana.studentId, bia.studentId], ok: false, error: NETWORK_ERROR },
    ]);
  });

  it("respeita o limite de requisições extras: o que sobra falha junto", async () => {
    const { send, sent } = rpc(new Set([davi.studentId]));
    const { results, onResult } = collect();
    // Limite 2: só uma divisão ([Ana, Bia] e [Caio, Davi]); a metade com Davi falha inteira.
    const sender = createRollSender(send, onResult, 300, 2);
    await sender.push([
      entry(ana, "present", 1),
      entry(bia, "present", 1),
      entry(caio, "present", 1),
      entry(davi, "present", 1),
    ]);
    expect(sent).toHaveLength(3);
    expect(results.map((r) => [r.ids.length, r.ok])).toEqual([
      [2, true],
      [2, false],
    ]);
  });

  it("isEntryFailure: só os erros de uma marcação", () => {
    for (const code of ["student_not_eligible", "not_found", "invalid_attendance"]) {
      expect(isEntryFailure({ ok: false, error: "x", code })).toBe(true);
    }
    expect(isEntryFailure({ ok: false, error: "x", code: "correction_window_expired" })).toBe(
      false,
    );
    expect(isEntryFailure({ ok: false, error: "x" })).toBe(false);
    expect(isEntryFailure({ ok: true, saved: 1 })).toBe(false);
  });
});

describe("createRollSender: idle", () => {
  const ana = student("Ana");

  it("termina na hora com a fila parada, e só depois do último envio com a fila andando", async () => {
    let release: (() => void) | null = null;
    const sender = createRollSender(
      () =>
        new Promise<RecordAttendanceResult>((resolve) => {
          release = () => resolve({ ok: true, saved: 1 });
        }),
      () => {},
    );
    await expect(sender.idle()).resolves.toBeUndefined();

    void sender.push([entry(ana, "present", 1)]);
    let drained = false;
    const idle = sender.idle().then(() => {
      drained = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(drained).toBe(false);
    release!();
    await idle;
    expect(drained).toBe(true);
  });
});

describe("rollReducer: rebase (retrato novo do banco)", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");
  const base = () =>
    initRollState({ main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] });

  it("linha parada passa a mostrar o banco (outro aparelho, faltas do fechamento)", () => {
    const state = run(base(), {
      type: "rebase",
      groups: {
        main: [{ ...ana, mark: { status: "absent", dropIn: false } }, bia, caio],
        onLeave: [],
        dropIns: [],
        others: [],
      },
    });
    expect(row(state, ana)).toMatchObject({ saved: "absent", shown: "absent", sync: "idle" });
  });

  it("gravação a caminho continua mostrando a escolha, e a resposta ainda vale", () => {
    let state = run(base(), {
      type: "request",
      request: 1,
      entries: [{ studentId: ana.studentId, status: "present" }],
    });
    state = run(state, {
      type: "rebase",
      groups: {
        main: [{ ...ana, mark: { status: "absent", dropIn: false } }, bia, caio],
        onLeave: [],
        dropIns: [],
        others: [],
      },
    });
    expect(row(state, ana)).toMatchObject({ saved: "absent", shown: "present", sync: "pending" });
    state = run(state, { type: "resolve", entries: [entry(ana, "present", 1)], result: ok });
    expect(row(state, ana)).toMatchObject({ saved: "present", shown: "present", sync: "saved" });
  });

  it("falha continua com o Tentar de novo, sobre o que o banco tem agora", () => {
    let state = run(
      base(),
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status: "excused" }] },
      { type: "resolve", entries: [entry(bia, "excused", 1)], result: fail("Sem conexão.") },
    );
    state = run(state, {
      type: "rebase",
      groups: {
        main: [ana, { ...bia, mark: { status: "absent", dropIn: false } }, caio],
        onLeave: [],
        dropIns: [],
        others: [],
      },
    });
    expect(row(state, bia)).toMatchObject({
      saved: "absent",
      shown: "absent",
      sync: "failed",
      failure: { message: "Sem conexão.", status: "excused" },
    });
    expect(retryEntries(state)).toEqual([{ studentId: bia.studentId, status: "excused" }]);
  });

  it("avulso a caminho que o retrato ainda não tem continua na tela", () => {
    const gil = student("Gil");
    let state = run(base(), {
      type: "addDropIn",
      request: 1,
      student: { id: gil.studentId, fullName: "Gil", registrationNumber: 99, minor: false },
    });
    state = run(state, {
      type: "rebase",
      groups: { main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] },
    });
    expect(groupRows(state, "dropIns").map((r) => r.fullName)).toEqual(["Gil"]);
    expect(state.rows[gil.studentId]).toMatchObject({ shown: "present", sync: "pending" });
  });
});

describe("falhas: resumo, rótulo e tentar todas", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");

  function failing(messages: [RollStudent, AttendanceStatus | null, string][]): RollState {
    let state = initRollState({ main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] });
    messages.forEach(([s, status, message], i) => {
      state = run(
        state,
        { type: "request", request: i + 1, entries: [{ studentId: s.studentId, status }] },
        { type: "resolve", entries: [entry(s, status, i + 1)], result: fail(message) },
      );
    });
    return state;
  }

  it("mesmo motivo para todas: o aviso diz o motivo uma vez", () => {
    const state = failing([
      [ana, "present", NETWORK_ERROR],
      [caio, "absent", NETWORK_ERROR],
    ]);
    expect(failedRows(state).map((r) => r.fullName)).toEqual(["Ana", "Caio"]);
    expect(failureSummary(state)).toEqual({
      count: 2,
      text: "2 marcações não foram salvas.",
      sharedMessage: NETWORK_ERROR,
    });
    expect(retryEntries(state)).toEqual([
      { studentId: ana.studentId, status: "present" },
      { studentId: caio.studentId, status: "absent" },
    ]);
  });

  it("motivos diferentes: cada linha mostra o seu", () => {
    const state = failing([
      [ana, "present", NETWORK_ERROR],
      [bia, "excused", "Este aluno não pode entrar na turma nem na chamada."],
    ]);
    expect(failureSummary(state)).toMatchObject({ count: 2, sharedMessage: null });
  });

  it("uma falha só", () => {
    expect(failureSummary(failing([[bia, "excused", "Sem conexão."]]))).toEqual({
      count: 1,
      text: "1 marcação não foi salva.",
      sharedMessage: "Sem conexão.",
    });
    expect(failureSummary(failing([]))).toBeNull();
  });

  it("rótulo da marcação que não foi salva, com o nome do botão", () => {
    expect(failureLabel("present")).toBe("Presente");
    expect(failureLabel("absent")).toBe("Falta");
    expect(failureLabel("excused")).toBe("Justificada");
    expect(failureLabel(null)).toBe("Remover avulso");
  });

  it("aviso ao sair da chamada com marcação não salva", () => {
    expect(unsavedLeaveMessage(0)).toBe("");
    expect(unsavedLeaveMessage(1)).toBe("1 marcação ainda não foi salva. Sair mesmo assim?");
    expect(unsavedLeaveMessage(3)).toBe("3 marcações ainda não foram salvas. Sair mesmo assim?");
  });
});
