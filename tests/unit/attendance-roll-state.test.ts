import { describe, expect, it, vi } from "vitest";

import {
  announcementText,
  asksToSignIn,
  clearableRows,
  clearMarksText,
  clearStatus,
  closeFailureText,
  closeListText,
  createRollSender,
  enqueue,
  failedRows,
  failureLabel,
  failureReason,
  failureSummary,
  failureTitle,
  groupFailedCount,
  groupRows,
  hasAnyMark,
  heldForCalm,
  initRollState,
  isAcademyPath,
  isEntryFailure,
  isNoop,
  isUnsure,
  leaveWarningCounts,
  lostMarkText,
  mainFailedCount,
  mainSaveCounts,
  markAllDoneText,
  type MarkEntry,
  markTapAction,
  needsReading,
  needsTabClock,
  NETWORK_ERROR,
  noticeIsOver,
  noticeOf,
  noticeWaits,
  type OutboxEntry,
  refusedUnmarkedRows,
  retryAllRows,
  retryEntry,
  ROLL_INSTANT_MS,
  type RollEntry,
  type RollEvent,
  rollCounts,
  rollReducer,
  type RollState,
  removeDropInAction,
  rollSync,
  rowsLayout,
  rowsToResend,
  someMainMarked,
  takeBatch,
  tapIsRecent,
  unmarkedMainIds,
  unsavedCountText,
  unsavedLeaveMessage,
  unsavedText,
  waitingSignalText,
} from "@/components/classes/roll-state";
import type { MarkTap } from "@/components/classes/roll-tab";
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
/** Falha sem a chave do banco: sem resposta (a requisição pode ter sido gravada). */
const fail = (error = "Falhou.") => ({ ok: false as const, error });
/** Recusa do banco (com a chave do erro): nada foi gravado. */
const refused = (code = "correction_window_expired", error = "Recusado.") => ({
  ok: false as const,
  error,
  code,
});

function run(state: RollState, ...events: RollEvent[]): RollState {
  return events.reduce(rollReducer, state);
}

/** O que "Tentar todas" manda (RollCall: retry). */
const retryEntries = (state: RollState) =>
  retryAllRows(state).flatMap((failed) => retryEntry(failed) ?? []);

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
    expect(rollSync(s)).toEqual({ pending: 1, failed: 0, unsure: 0 });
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
    expect(rollSync(s)).toEqual({ pending: 0, failed: 1, unsure: 1 });
    // Sem resposta (pode estar no banco): o anúncio diz "sem confirmação", não "não foi salva".
    expect(s.unannounced).toEqual({ saved: 0, cleared: 0, failed: [], unsure: ["Ana"] });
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

  it("recusa do banco numa escolha que ele já tem não deixa nada pendente", () => {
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
      { type: "resolve", entries: [entry(marked, "absent", 1)], result: refused() },
      { type: "resolve", entries: [entry(marked, "present", 2)], result: refused() },
    );
    expect(row(s, marked)).toMatchObject({
      shown: "present",
      sync: "idle",
      failure: null,
      unsureAfter: null,
    });
  });

  it("tocar de novo no que a tela mostra, depois de uma recusa do banco, desiste da mudança", () => {
    const s = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: refused() },
    );
    expect(markTapAction(row(s, ana), "present")).toBe("send");
    const marked = run(
      initRollState({ main: [student("Bia", "absent")], onLeave: [], dropIns: [], others: [] }),
    );
    const bia = Object.values(marked.rows)[0]!;
    const failed = run(
      marked,
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [{ studentId: bia.studentId, status: "present", request: 1 }],
        result: refused(),
      },
    );
    const failedRow = failed.rows[bia.studentId]!;
    expect(failedRow).toMatchObject({ shown: "absent", sync: "failed", unsureAfter: null });
    // Tocar na Falta (o que a tela mostra) fica com o que o banco tem: a falha sai da tela.
    expect(markTapAction(failedRow, "absent")).toBe("dismiss");
    const dismissed = run(failed, { type: "dismissFailure", studentId: bia.studentId });
    expect(dismissed.rows[bia.studentId]).toMatchObject({
      shown: "absent",
      sync: "idle",
      failure: null,
    });
    // Sem falha, tocar no que a tela mostra não faz nada (nunca desmarca).
    expect(markTapAction(dismissed.rows[bia.studentId]!, "absent")).toBe("none");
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

  it("inclusão recusada pelo banco pode ser descartada; avulso gravado não", () => {
    let s = run(
      base,
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: refused("student_not_eligible"),
      },
    );
    expect(s.rows[gil.id]).toMatchObject({ shown: null, saved: null, sync: "failed" });
    expect(removeDropInAction(s.rows[gil.id]!)).toBe("discard");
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
    expect(s.unannounced).toEqual({ saved: 0, cleared: 0, failed: [], unsure: [] });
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
    expect(announcementText(0, [], [], 1)).toBe("Marcação desfeita.");
    expect(announcementText(1, ["Ana"], [], 3)).toBe(
      "Marcação salva. 3 marcações desfeitas. Não foi possível salvar a marcação de Ana.",
    );
  });

  it("marcação apagada é anunciada como desfeita, nunca como salva", () => {
    const s = run(
      initRollState({ main: [student("Ana", "present")], onLeave: [], dropIns: [], others: [] }),
    );
    const [ana] = groupRows(s, "main");
    const cleared = run(
      s,
      { type: "request", request: 1, entries: [{ studentId: ana!.studentId, status: null }] },
      {
        type: "resolve",
        entries: [{ studentId: ana!.studentId, status: null, request: 1 }],
        result: ok,
      },
    );
    expect(cleared.savedVersion).toBe(1);
    expect(cleared.unannounced).toEqual({ saved: 0, cleared: 1, failed: [], unsure: [] });
    expect(run(cleared, { type: "announce" }).announcement.text).toBe("Marcação desfeita.");
  });

  it("falha sem resposta é anunciada como sem confirmação, nunca como não salva (roll-ROLL3-07, ux-UX3-03)", () => {
    expect(announcementText(0, [], ["Ana"])).toBe("A marcação de Ana ficou sem confirmação.");
    expect(announcementText(1, ["Bia"], ["Ana", "Caio"])).toBe(
      "Marcação salva. Não foi possível salvar a marcação de Bia. 2 marcações ficaram sem confirmação.",
    );
    // Recusa do banco (com a chave do erro): aí sim, não foi salva.
    const refusedState = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      {
        type: "resolve",
        entries: [entry(ana, "absent", 1)],
        result: refused("correction_window_expired"),
      },
      { type: "announce" },
    );
    expect(refusedState.announcement.text).toBe("Não foi possível salvar a marcação de Ana.");
    const unsureState = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
      { type: "announce" },
    );
    expect(unsureState.announcement.text).toBe("A marcação de Ana ficou sem confirmação.");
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

describe("rollReducer: retrato mais velho que a gravação confirmada (renderedAt × confirmedAt)", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const groups = { main: [ana, bia], onLeave: [], dropIns: [], others: [] };
  const T = Date.parse("2026-12-18T22:00:00Z");
  const savedAt = (at: number): RecordAttendanceResult => ({ ok: true, saved: 1, at });
  const confirmed = (at: number) =>
    run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: savedAt(at) },
    );

  it("a resposta de sucesso guarda o instante do servidor da gravação", () => {
    expect(row(confirmed(T), ana)).toMatchObject({ saved: "absent", confirmed: 1, confirmedAt: T });
    // Sem o instante (resposta antiga), fica 0: o retrato manda.
    const unknown = run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: ok },
    );
    expect(row(unknown, ana).confirmedAt).toBe(0);
  });

  it("retrato feito antes da gravação: a linha fica com o que ela sabe; feito depois: vale o retrato", () => {
    const state = confirmed(T);
    for (const type of ["rebase", "restore"] as const) {
      expect(row(run(state, { type, groups, renderedAt: T - 1 }), ana)).toMatchObject({
        saved: "absent",
        shown: "absent",
        confirmedAt: T,
      });
      expect(row(run(state, { type, groups, renderedAt: T + 1 }), ana)).toMatchObject({
        saved: null,
        shown: null,
      });
      // Sem o instante do retrato, o retrato manda (como antes).
      expect(row(run(state, { type, groups }), ana)).toMatchObject({ saved: null, shown: null });
    }
    // O "Salvo" passageiro continua quando o retrato velho não muda nada na linha.
    expect(row(run(state, { type: "rebase", groups, renderedAt: T - 1 }), ana).sync).toBe("saved");
  });

  it("avulso incluído depois do retrato continua na chamada; o retrato mais novo sem ele manda", () => {
    const gil = {
      id: "bbbbbbbb-0000-4000-8000-000000000099",
      fullName: "Gil",
      registrationNumber: 99,
      minor: false,
    };
    const state = run(
      initRollState(groups),
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: savedAt(T),
      },
    );
    const older = run(state, { type: "rebase", groups, renderedAt: T - 1 });
    expect(groupRows(older, "dropIns").map((r) => r.fullName)).toEqual(["Gil"]);
    expect(older.rows[gil.id]).toMatchObject({ saved: "present", shown: "present" });
    expect(run(state, { type: "rebase", groups, renderedAt: T + 1 }).rows[gil.id]).toBeUndefined();
  });

  it("falha depois de uma gravação confirmada depois do retrato: a linha volta à gravação confirmada", () => {
    const state = run(
      confirmed(T),
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 2)], result: fail(NETWORK_ERROR) },
    );
    expect(row(run(state, { type: "rebase", groups, renderedAt: T - 1 }), ana)).toMatchObject({
      saved: "absent",
      shown: "absent",
      sync: "failed",
      failure: { status: "present" },
    });
  });
});

describe("rollReducer: restore (a pessoa saiu da chamada e voltou)", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");
  const groups = { main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] };
  const marked = (s: RollStudent, status: AttendanceStatus): RollStudent => ({
    ...s,
    mark: { status, dropIn: false },
  });

  it("a falha de quando a pessoa saiu volta à linha, com o que tentar de novo, e é anunciada de novo", () => {
    let state = run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
      { type: "announce" },
    );
    expect(state.announcement.text).toBe("A marcação de Ana ficou sem confirmação.");
    state = run(state, { type: "restore", groups });
    expect(row(state, ana)).toMatchObject({
      shown: null,
      saved: null,
      sync: "failed",
      latest: 1,
      failure: { status: "absent", message: NETWORK_ERROR },
    });
    expect(retryEntries(state)).toEqual([{ studentId: ana.studentId, status: "absent" }]);
    // O leitor de tela ouve a falha de novo (o texto antigo sai da região de anúncio).
    expect(state.unannounced).toEqual({ saved: 0, cleared: 0, failed: [], unsure: ["Ana"] });
    expect(state.announcement).toEqual({ text: "", version: 1 });
  });

  it("gravação ainda a caminho continua a caminho, e a resposta antiga vale na linha", () => {
    const pending = run(
      run(initRollState(groups), {
        type: "request",
        request: 4,
        entries: [{ studentId: bia.studentId, status: "excused" }],
      }),
      { type: "restore", groups },
    );
    expect(row(pending, bia)).toMatchObject({
      shown: "excused",
      saved: null,
      sync: "pending",
      latest: 4,
    });

    const failed = run(pending, {
      type: "resolve",
      entries: [entry(bia, "excused", 4)],
      result: fail("Sem conexão."),
    });
    expect(row(failed, bia)).toMatchObject({
      shown: null,
      sync: "failed",
      failure: { status: "excused", message: "Sem conexão." },
    });

    const saved = run(pending, {
      type: "resolve",
      entries: [entry(bia, "excused", 4)],
      result: ok,
    });
    expect(row(saved, bia)).toMatchObject({ shown: "excused", saved: "excused", sync: "saved" });
  });

  it("o retrato novo manda nas linhas paradas, e o Salvo da visita anterior não volta", () => {
    let state = run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: ok },
    );
    expect(row(state, ana).sync).toBe("saved");
    state = run(state, {
      type: "restore",
      groups: { ...groups, main: [marked(ana, "present"), marked(bia, "absent"), caio] },
    });
    expect(row(state, ana)).toMatchObject({ saved: "present", shown: "present", sync: "idle" });
    expect(row(state, bia)).toMatchObject({ saved: "absent", shown: "absent", sync: "idle" });
    expect(state.unannounced).toEqual({ saved: 0, cleared: 0, failed: [], unsure: [] });
    expect(rollSync(state)).toEqual({ pending: 0, failed: 0, unsure: 0 });
  });

  it("o banco já tem a marcação que falhou: nada ficou sem salvar (restore e rebase)", () => {
    // Outro aparelho gravou, ou a gravação chegou ao banco e só a resposta se perdeu.
    const state = run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: caio.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(caio, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    const withMark = { ...groups, main: [ana, bia, marked(caio, "absent")] };
    for (const type of ["restore", "rebase"] as const) {
      const next = run(state, { type, groups: withMark });
      expect(row(next, caio)).toMatchObject({
        saved: "absent",
        shown: "absent",
        sync: "idle",
        failure: null,
      });
      expect(failedRows(next)).toEqual([]);
    }
  });

  it("avulso: a inclusão que falhou volta com a linha; a remoção que falhou sai se o banco já não o tem", () => {
    const gil = {
      id: "bbbbbbbb-0000-4000-8000-000000000077",
      fullName: "Gil",
      registrationNumber: 77,
      minor: false,
    };
    const added = run(
      initRollState(groups),
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: fail(NETWORK_ERROR),
      },
      { type: "restore", groups },
    );
    expect(groupRows(added, "dropIns").map((r) => r.fullName)).toEqual(["Gil"]);
    expect(added.rows[gil.id]).toMatchObject({ sync: "failed", failure: { status: "present" } });

    const zeca = student("Zeca", null, { mark: { status: "present", dropIn: true } });
    const removal = run(
      initRollState({ ...groups, dropIns: [zeca] }),
      { type: "request", request: 2, entries: [{ studentId: zeca.studentId, status: null }] },
      { type: "resolve", entries: [entry(zeca, null, 2)], result: fail(NETWORK_ERROR) },
    );
    expect(removal.rows[zeca.studentId]).toMatchObject({
      shown: "present",
      sync: "failed",
      failure: { status: null },
    });
    // O banco não tem mais o avulso: o que a pessoa queria já aconteceu.
    expect(run(removal, { type: "restore", groups }).rows[zeca.studentId]).toBeUndefined();
    // O banco ainda tem: a remoção continua à espera de "Tentar de novo".
    expect(
      run(removal, { type: "restore", groups: { ...groups, dropIns: [zeca] } }).rows[
        zeca.studentId
      ],
    ).toMatchObject({ shown: "present", sync: "failed", failure: { status: null } });
  });

  it("restaurar de novo dá o mesmo (a chamada pode montar mais de uma vez)", () => {
    const state = run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    const once = run(state, { type: "restore", groups });
    expect(run(once, { type: "restore", groups })).toEqual(once);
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
    // Sem resposta (fail): as duas podem estar no banco, e o aviso não afirma que não foram salvas.
    expect(failureSummary(state)).toEqual({
      count: 2,
      retriable: 2,
      changed: 0,
      text: "2 marcações estão sem confirmação.",
      sharedMessage: NETWORK_ERROR,
      signIn: false,
      sending: false,
      over: false,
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
      retriable: 1,
      changed: 0,
      text: "1 marcação está sem confirmação.",
      sharedMessage: "Sem conexão.",
      signIn: false,
      sending: false,
      over: false,
    });
    expect(failureSummary(failing([]))).toBeNull();
  });

  it("recusada × sem confirmação: o aviso diz cada uma, e a sessão que acabou pede para entrar de novo (roll-ROLL3-07, ux-UX3-03, ux-UX3-05)", () => {
    let state = failing([[ana, "present", NETWORK_ERROR]]);
    state = run(
      state,
      { type: "request", request: 7, entries: [{ studentId: bia.studentId, status: "absent" }] },
      {
        type: "resolve",
        entries: [entry(bia, "absent", 7)],
        result: refused("correction_window_expired", "Prazo encerrado."),
      },
      { type: "request", request: 8, entries: [{ studentId: caio.studentId, status: "absent" }] },
      {
        type: "resolve",
        entries: [entry(caio, "absent", 8)],
        result: refused("not_authenticated", "Sua sessão terminou."),
      },
    );
    // Antes: "3 marcações não foram salvas.", com "Sem confirmação: Presente." na linha de Ana.
    expect(failureSummary(state)).toMatchObject({
      count: 3,
      text: "2 marcações não foram salvas e 1 está sem confirmação.",
      signIn: true,
    });
    expect(row(state, caio).failure).toMatchObject({ code: "not_authenticated", unsure: false });
    expect(unsavedText(1, 0)).toBe("1 marcação não foi salva.");
    expect(unsavedText(0, 2)).toBe("2 marcações estão sem confirmação.");
    expect(unsavedText(1, 1)).toBe("1 marcação não foi salva e 1 está sem confirmação.");
    expect(unsavedText(0, 0)).toBe("");
  });

  it("rótulo da marcação que não foi salva, com o nome do botão", () => {
    expect(failureLabel("present")).toBe("Presente");
    expect(failureLabel("absent")).toBe("Falta");
    expect(failureLabel("excused")).toBe("Justificada");
    expect(failureLabel(null)).toBe("Remover avulso");
  });

  it("rótulo da falha: recusada pelo banco ou sem confirmação (pode ter sido gravada)", () => {
    expect(failureTitle({ status: "absent", unsure: false })).toBe("Não salvo: Falta.");
    expect(failureTitle({ status: "absent", unsure: true })).toBe("Sem confirmação: Falta.");
    expect(failureTitle({ status: null, unsure: true })).toBe("Sem confirmação: Remover avulso.");
  });

  it("pergunta ao sair: na academia, a falha fica no aviso; para fora dela, o aviso não aparece (ux-TEXTO-CONFIRM-SAIR)", () => {
    for (const scope of ["academy", "outside"] as const) {
      expect(unsavedLeaveMessage({ refused: 0, unconfirmed: 0 }, scope)).toBe("");
    }
    // Da chamada para outra página da academia, só com falha: nada se perde.
    expect(unsavedLeaveMessage({ refused: 1, unconfirmed: 0 }, "academy")).toBe(
      "1 marcação não foi salva. Ela vai ficar num aviso no topo das páginas da academia. Sair da chamada?",
    );
    expect(unsavedLeaveMessage({ refused: 3, unconfirmed: 0 }, "academy")).toBe(
      "3 marcações não foram salvas. Elas vão ficar num aviso no topo das páginas da academia. Sair da chamada?",
    );
    // Sem resposta (pode estar no banco): "sem confirmação" (roll-ROLL3-07).
    expect(unsavedLeaveMessage({ refused: 0, unconfirmed: 1 }, "academy")).toBe(
      "1 marcação está sem confirmação. Ela vai ficar num aviso no topo das páginas da academia. Sair da chamada?",
    );
    // Para fora da academia, com falha ou gravação a caminho.
    expect(unsavedLeaveMessage({ refused: 1, unconfirmed: 0 }, "outside")).toBe(
      "1 marcação não foi salva. O aviso sobre ela só aparece nas páginas da academia. Sair mesmo assim?",
    );
    expect(unsavedLeaveMessage({ refused: 0, unconfirmed: 3 }, "outside")).toBe(
      "3 marcações estão sem confirmação. O aviso sobre elas só aparece nas páginas da academia. Sair mesmo assim?",
    );
  });
});

describe("falha sem resposta do banco: a requisição pode ter sido gravada (roll-R1)", () => {
  // Numa conexão ruim, a requisição chega ao banco e só a resposta se perde. Só a recusa do banco
  // (com a chave do erro) diz que nada foi gravado: sem resposta, a linha fica em dúvida e nada
  // nela some só da tela.
  const T = Date.parse("2026-12-18T22:00:00Z");
  const marked = (name: string, status: AttendanceStatus) => student(name, status);

  it("correção rápida: a superada sem resposta e a nova também sem resposta deixam a falha com Tentar de novo", () => {
    const ana = marked("Ana", "present");
    let s = initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] }, { renderedAt: T });
    s = run(
      s,
      // Falta por engano e, logo, Presente de novo.
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      // A primeira chegou ao banco (Falta), mas a resposta se perdeu; a segunda nem saiu.
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
      { type: "resolve", entries: [entry(ana, "present", 2)], result: fail(NETWORK_ERROR) },
    );
    // Antes: a linha ficava parada em Presente, sem falha, sem "Tentar de novo" e sem a pergunta
    // ao sair, com Falta no banco.
    expect(row(s, ana)).toMatchObject({
      shown: "present",
      saved: "present",
      sync: "failed",
      failure: { status: "present", message: NETWORK_ERROR },
      unsureAfter: T,
    });
    expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "present" }]);
    expect(unsavedLeaveMessage(leaveWarningCounts("/app/x", "x", rollSync(s)), "academy")).not.toBe(
      "",
    );
    // Tocar no Presente que a tela mostra manda de novo (o banco fica igual à tela).
    expect(markTapAction(row(s, ana), "present")).toBe("send");
    // E a desistência que só limpa a tela não vale para a linha em dúvida.
    expect(run(s, { type: "dismissFailure", studentId: ana.studentId })).toBe(s);
  });

  it("a recusa do banco continua com o atalho: nada foi gravado, e o banco tem o que a tela mostra", () => {
    const ana = marked("Ana", "present");
    const s = run(
      initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: refused() },
      { type: "resolve", entries: [entry(ana, "present", 2)], result: refused() },
    );
    expect(row(s, ana)).toMatchObject({ shown: "present", sync: "idle", unsureAfter: null });
  });

  it("a superada sem resposta deixa a linha em dúvida mesmo com a nova a caminho; o sucesso da nova acaba com a dúvida", () => {
    const ana = student("Ana");
    let s = run(
      initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] }, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    expect(row(s, ana)).toMatchObject({ shown: "present", sync: "pending", unsureAfter: T });
    s = run(s, {
      type: "resolve",
      entries: [entry(ana, "present", 2)],
      result: { ok: true, saved: 1, at: T + 5 },
    });
    expect(row(s, ana)).toMatchObject({
      saved: "present",
      sync: "saved",
      unsureAfter: null,
    });
    expect(s.serverTime).toBe(T + 5);
  });

  it("avulso cuja inclusão ficou sem resposta: Remover avulso vai ao banco, e não só sai da tela", () => {
    const gil = {
      id: "bbbbbbbb-0000-4000-8000-000000000031",
      fullName: "Gil",
      registrationNumber: 31,
      minor: false,
    };
    const ana = student("Ana");
    const s = run(
      initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] }),
      { type: "addDropIn", request: 1, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 1 }],
        result: fail(NETWORK_ERROR),
      },
    );
    const lost = s.rows[gil.id]!;
    expect(lost).toMatchObject({ saved: null, shown: null, sync: "failed" });
    expect(lost.unsureAfter).not.toBeNull();
    expect(removeDropInAction(lost)).toBe("send");
    expect(run(s, { type: "discardRow", studentId: gil.id })).toBe(s);
    // A remoção confirmada tira a linha (apagar o que não existe também é sucesso no banco).
    const removed = run(
      s,
      { type: "request", request: 2, entries: [{ studentId: gil.id, status: null }] },
      { type: "resolve", entries: [{ studentId: gil.id, status: null, request: 2 }], result: ok },
    );
    expect(removed.rows[gil.id]).toBeUndefined();
  });

  it("Remover avulso: a caminho não faz nada; avulso gravado manda a remoção; fora dos avulsos, nada", () => {
    const zeca = student("Zeca", null, { mark: { status: "present", dropIn: true } });
    const ana = student("Ana");
    const s = initRollState({ main: [ana], onLeave: [], dropIns: [zeca], others: [] });
    expect(removeDropInAction(row(s, zeca))).toBe("send");
    expect(removeDropInAction(row(s, ana))).toBe("none");
    const removing = run(s, {
      type: "request",
      request: 1,
      entries: [{ studentId: zeca.studentId, status: null }],
    });
    expect(removeDropInAction(row(removing, zeca))).toBe("none");
  });

  it("retrato feito depois da requisição sem resposta resolve a dúvida; retrato mais velho (cache de voltar) não", () => {
    const ana = student("Ana");
    const groups = { main: [ana], onLeave: [], dropIns: [], others: [] };
    // Presente confirmado às T + 1; Falta sem resposta (pode ter gravado); Presente de novo sem resposta.
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [entry(ana, "present", 1)],
        result: { ok: true, saved: 1, at: T + 1 },
      },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 3, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "absent", 2)], result: fail(NETWORK_ERROR) },
      { type: "resolve", entries: [entry(ana, "present", 3)], result: fail(NETWORK_ERROR) },
    );
    expect(row(s, ana)).toMatchObject({ sync: "failed", unsureAfter: T + 1 });

    // O retrato da primeira visita (cache de voltar/avançar) não sabe da Falta que pode ter sido
    // gravada: a falha continua, mesmo com a linha "sabendo" de um Presente confirmado.
    for (const type of ["rebase", "restore"] as const) {
      expect(row(run(s, { type, groups, renderedAt: T }), ana)).toMatchObject({
        sync: "failed",
        failure: { status: "present" },
        unsureAfter: T + 1,
      });
    }

    // Retrato novo com a Falta no banco: a dúvida acaba, e a falha continua (o banco tem Falta).
    const withAbsent = {
      ...groups,
      main: [{ ...ana, mark: { status: "absent" as const, dropIn: false } }],
    };
    expect(
      row(run(s, { type: "rebase", groups: withAbsent, renderedAt: T + 10 }), ana),
    ).toMatchObject({
      saved: "absent",
      shown: "absent",
      sync: "failed",
      failure: { status: "present" },
      unsureAfter: null,
    });
    // Retrato novo com o Presente no banco: nada ficou sem salvar.
    const withPresent = {
      ...groups,
      main: [{ ...ana, mark: { status: "present" as const, dropIn: false } }],
    };
    expect(
      row(run(s, { type: "restore", groups: withPresent, renderedAt: T + 10 }), ana),
    ).toMatchObject({
      saved: "present",
      sync: "idle",
      failure: null,
      unsureAfter: null,
    });
  });
});

describe("createRollSender: a requisição sem resposta é cortada (roll-R2, roll-ROLL2-01, roll-ROLL2-03)", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");

  /** Envio falso: cada chamada fica no ar até o teste responder. `obeys`: rejeita no corte, como o fetch. */
  function heldSend(obeys = true) {
    const calls: {
      entries: MarkEntry[];
      signal: AbortSignal;
      respond: (r: RecordAttendanceResult) => void;
    }[] = [];
    const send = (entries: MarkEntry[], signal: AbortSignal) =>
      new Promise<RecordAttendanceResult>((resolve, reject) => {
        calls.push({ entries, signal, respond: resolve });
        if (obeys) signal.addEventListener("abort", () => reject(signal.reason));
      });
    return { calls, send };
  }

  type Report = { ids: string[]; result: RecordAttendanceResult };
  function reports() {
    const list: Report[] = [];
    const onResult = (batch: OutboxEntry[], result: RecordAttendanceResult) =>
      list.push({ ids: batch.map((e) => e.studentId), result });
    return { list, onResult };
  }

  it("no tempo-limite, a presa é cortada e termina sem resposta, a seguinte sai, e nada fica no ar", async () => {
    vi.useFakeTimers();
    try {
      for (const obeys of [true, false]) {
        const { calls, send } = heldSend(obeys);
        const { list, onResult } = reports();
        const sender = createRollSender(send, onResult, 300, 64, 1_000);
        void sender.push([{ ...entry(ana, "absent", 1), seq: 11 }]);
        void sender.push([{ ...entry(bia, "present", 2), seq: 12 }]);
        let idle = false;
        void sender.idle().then(() => {
          idle = true;
        });
        await vi.advanceTimersByTimeAsync(999);
        expect(list).toEqual([]);
        // Uma por vez; cada marcação vai com o seq dela.
        expect(calls.map((c) => c.entries)).toEqual([
          [{ studentId: ana.studentId, status: "absent", seq: 11 }],
        ]);
        expect(calls[0]!.signal.aborted).toBe(false);

        await vi.advanceTimersByTimeAsync(1);
        expect(calls[0]!.signal.aborted).toBe(true);
        expect(list).toEqual([
          { ids: [ana.studentId], result: { ok: false, error: NETWORK_ERROR } },
        ]);
        expect(calls).toHaveLength(2);
        calls[1]!.respond({ ok: true, saved: 1, at: 60 });
        await vi.advanceTimersByTimeAsync(0);
        // Antes: a presa continuava no ar, por minutos, e a tela não lia o banco enquanto isso.
        expect(idle).toBe(true);
        // Uma resposta que ainda viesse não conta mais: a leitura do banco diz o que aconteceu.
        calls[0]!.respond({ ok: true, saved: 1, at: 70 });
        await vi.advanceTimersByTimeAsync(10_000);
        expect(list.map((r) => [r.ids[0], r.result.ok])).toEqual([
          [ana.studentId, false],
          [bia.studentId, true],
        ]);
        expect(calls[1]!.signal.aborted).toBe(false);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("com uma que esperou mais de 2 segundos, ou de Marcar todos, o envio passa antes pela leitura; com toques de agora, sai direto", async () => {
    const steps: unknown[] = [];
    let answer: (result: RecordAttendanceResult) => void = () => {};
    let now = 0;
    const sender = createRollSender(
      (entries) => {
        steps.push(["envia", ...entries.map((mark) => mark.seq)]);
        return new Promise((resolve) => (answer = resolve));
      },
      (batch, result) => steps.push([result.ok ? "ok" : "volta", ...batch.map((mark) => mark.seq)]),
      undefined,
      undefined,
      undefined,
      () => now,
      async (batch, report) => {
        steps.push(["lê", ...batch.map((mark) => mark.seq)]);
        report(batch.slice(0, 1), { ok: false, error: "mudou" });
        return batch.slice(1);
      },
    );
    const push = (who: RollStudent, seq: number, all?: true) =>
      void sender.push([{ ...entry(who, "present", seq), seq, ...(all ? { all } : {}) }]);
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const respond = async () => {
      answer({ ok: true, saved: 1 });
      await tick();
    };
    push(ana, 1);
    now = 1_000;
    push(bia, 2);
    now = 3_000; // 2 segundos na fila: ainda é um toque de agora
    await respond();
    push(ana, 3);
    now = 4_000;
    push(caio, 4);
    now = 5_001;
    await respond();
    await respond();
    push(ana, 5, true);
    await tick();
    expect(steps).toEqual([
      ["envia", 1],
      ["ok", 1],
      ["envia", 2],
      ["ok", 2],
      ["lê", 3, 4],
      ["volta", 3],
      ["envia", 4],
      ["ok", 4],
      ["lê", 5],
      ["volta", 5],
    ]);
  });

  it("num envio recusado por UM aluno, a marcação que a pessoa já trocou não sai de novo nas partes", async () => {
    const { calls, send } = heldSend();
    const { list, onResult } = reports();
    const sender = createRollSender(send, onResult);
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    void sender.push([
      entry(ana, "present", 1),
      entry(bia, "present", 1),
      entry(caio, "present", 1),
    ]);
    void sender.push([entry(ana, "absent", 2)]);
    calls[0]!.respond({ ok: false, error: "Recusado.", code: "student_not_eligible" });
    for (let i = 1; i <= 3; i += 1) {
      await tick();
      calls[i]!.respond({ ok: true, saved: 1 });
    }
    await sender.idle();
    expect(calls.map((c) => c.entries.map((e) => [e.studentId, e.status]))).toEqual([
      [
        [ana.studentId, "present"],
        [bia.studentId, "present"],
        [caio.studentId, "present"],
      ],
      [[bia.studentId, "present"]],
      [[caio.studentId, "present"]],
      [[ana.studentId, "absent"]],
    ]);
    expect(list).toHaveLength(3);
  });

  it("clear descarta o que ainda não saiu", async () => {
    const sent: string[][] = [];
    let release = () => {};
    const sender = createRollSender(
      (entries) => {
        sent.push(entries.map((e) => e.studentId));
        return new Promise<RecordAttendanceResult>((resolve) => {
          release = () => resolve({ ok: true, saved: 1 });
        });
      },
      () => {},
    );
    void sender.push([entry(ana, "present", 1)]);
    void sender.push([entry(bia, "present", 2)]);
    sender.clear();
    release();
    await sender.idle();
    expect(sent).toEqual([[ana.studentId]]);
  });
});

describe("falha presa na tela (roll-R4)", () => {
  const ana = student("Ana");
  const bia = student("Bia");
  const NOT_ELIGIBLE =
    "Este aluno não pode entrar na turma nem na chamada (arquivado, inativo ou cancelado).";

  it("aluna arquivada em outro aparelho: o retrato que não a traz tira a linha e a falha", () => {
    const s = run(
      initRollState({ main: [ana, bia], onLeave: [], dropIns: [], others: [] }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [entry(ana, "present", 1)],
        result: refused("student_not_eligible", NOT_ELIGIBLE),
      },
    );
    expect(row(s, ana)).toMatchObject({ shown: null, sync: "failed" });
    // Sem marcação na tela, não há o que tocar para desistir: só o retrato resolve.
    const after = run(s, {
      type: "rebase",
      groups: { main: [bia], onLeave: [], dropIns: [], others: [] },
      renderedAt: 10,
    });
    expect(after.rows[ana.studentId]).toBeUndefined();
    expect(after.order.main).toEqual([bia.studentId]);
    expect(failedRows(after)).toEqual([]);
    expect(unmarkedMainIds(after)).toEqual([bia.studentId]);
  });

  it("a linha em dúvida que o retrato velho não traz continua; o retrato novo a resolve", () => {
    const s = run(
      initRollState(
        { main: [ana, bia], onLeave: [], dropIns: [], others: [] },
        { renderedAt: 100 },
      ),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: fail(NETWORK_ERROR) },
    );
    const without = { main: [bia], onLeave: [], dropIns: [], others: [] };
    expect(
      run(s, { type: "rebase", groups: without, renderedAt: 100 }).rows[ana.studentId],
    ).toMatchObject({
      sync: "failed",
    });
    expect(
      run(s, { type: "rebase", groups: without, renderedAt: 101 }).rows[ana.studentId],
    ).toBeUndefined();
  });

  it("aula cancelada no retrato: as falhas saem, o avulso que não foi gravado sai, e a resposta atrasada não traz falha de volta", () => {
    const gil = {
      id: "bbbbbbbb-0000-4000-8000-000000000041",
      fullName: "Gil",
      registrationNumber: 41,
      minor: false,
    };
    const groups = { main: [ana, bia], onLeave: [], dropIns: [], others: [] };
    const s = run(
      initRollState(groups),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(ana, "present", 1)], result: fail(NETWORK_ERROR) },
      { type: "addDropIn", request: 2, student: gil },
      {
        type: "resolve",
        entries: [{ studentId: gil.id, status: "present", request: 2 }],
        result: fail(NETWORK_ERROR),
      },
      { type: "request", request: 3, entries: [{ studentId: bia.studentId, status: "absent" }] },
    );
    expect(rollSync(s)).toEqual({ pending: 1, failed: 2, unsure: 2 });

    for (const type of ["rebase", "restore"] as const) {
      const cancelled = run(s, { type, groups, renderedAt: 50, cancelled: true });
      expect(cancelled.cancelled).toBe(true);
      expect(failedRows(cancelled)).toEqual([]);
      expect(rollSync(cancelled)).toEqual({ pending: 0, failed: 0, unsure: 0 });
      expect(cancelled.rows[gil.id]).toBeUndefined();
      expect(row(cancelled, ana)).toMatchObject({ shown: null, sync: "idle", unsureAfter: null });
      // A gravação que estava no ar volta recusada (aula cancelada): nada volta a falhar.
      const late = run(cancelled, {
        type: "resolve",
        entries: [entry(bia, "absent", 3)],
        result: refused("session_cancelled", "Esta aula foi cancelada."),
      });
      expect(row(late, bia)).toMatchObject({ shown: null, sync: "idle", failure: null });
      expect(failedRows(late)).toEqual([]);
    }
  });

  it("a chamada que começa cancelada também não guarda falha", () => {
    const s = run(
      initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] }, { cancelled: true }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [entry(ana, "present", 1)],
        result: refused("session_cancelled"),
      },
    );
    expect(row(s, ana)).toMatchObject({ shown: null, sync: "idle", failure: null });
  });
});

describe("Marcar todos presentes com marcação que não foi salva (roll-R5)", () => {
  const ana = student("Ana");
  const bia = student("Bia", "present");
  const caio = student("Caio");

  it("quem espera Tentar de novo fica de fora, e o botão diz restantes", () => {
    const s = run(
      initRollState({ main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    // Antes: a falta que falhou virava presente por baixo, sem aviso.
    expect(unmarkedMainIds(s)).toEqual([caio.studentId]);
    expect(mainFailedCount(s)).toBe(1);

    const onlyFailed = run(
      initRollState({ main: [ana], onLeave: [], dropIns: [], others: [] }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    expect(unmarkedMainIds(onlyFailed)).toEqual([]);
    expect(someMainMarked(onlyFailed)).toBe(true);
    expect(markAllDoneText(mainSaveCounts(onlyFailed))).toBe(
      "Resta salvar 1 marcação: toque em Tentar de novo.",
    );
  });

  it("textos no lugar do botão: não começam por Falta (nome de marcação) nem dizem que todos têm marcação quando falta salvar (ux-TEXTO-FALTA-SO-A-MARCACAO)", () => {
    const none = { failed: 0, alone: 0, changed: 0, waiting: 0 };
    expect(markAllDoneText(none)).toBe("Todos da lista têm marcação.");
    expect(markAllDoneText({ ...none, failed: 1 })).toBe(
      "Resta salvar 1 marcação: toque em Tentar de novo.",
    );
    expect(markAllDoneText({ failed: 1, alone: 2, changed: 1, waiting: 2 })).toBe(
      "Restam 3 marcações para salvar: toque em Tentar todas.",
    );
    // As que saem sozinhas quando o sinal voltar: não há o que tocar.
    expect(markAllDoneText({ ...none, alone: 1 })).toBe("Resta salvar 1 marcação.");
    expect(markAllDoneText({ ...none, alone: 8 })).toBe("Restam 8 marcações para salvar.");
    // Só alunos que outra pessoa mudou: não há "Tentar todas" na tela, a pessoa confere um por um.
    expect(markAllDoneText({ ...none, changed: 1 })).toBe("Resta conferir 1 aluno na lista.");
    expect(markAllDoneText({ ...none, changed: 2 })).toBe(
      "Restam 2 alunos para conferir na lista.",
    );
    for (const n of [1, 3])
      for (const key of ["failed", "alone", "changed", "waiting"] as const)
        expect(markAllDoneText({ ...none, [key]: n })).not.toMatch(/^Falta|Todos/);
  });

  it("com marcações ainda a caminho ou na fila, nada de 'Todos da lista têm marcação.' (ux-UX3-04)", () => {
    // Antes: "Marcar restantes" com a fila parada atrás de uma requisição sem resposta mostrava o
    // check verde e "Todos da lista têm marcação.", sem nada salvo.
    const pending = run(
      initRollState({ main: [ana, bia, caio], onLeave: [], dropIns: [], others: [] }),
      {
        type: "request",
        request: 1,
        entries: [
          { studentId: ana.studentId, status: "present" },
          { studentId: caio.studentId, status: "present" },
        ],
      },
    );
    expect(unmarkedMainIds(pending)).toEqual([]);
    expect(mainSaveCounts(pending)).toEqual({ failed: 0, alone: 0, changed: 0, waiting: 2 });
    expect(markAllDoneText(mainSaveCounts(pending))).toBe("2 marcações ainda estão sendo salvas.");
    expect(markAllDoneText({ failed: 0, alone: 0, changed: 0, waiting: 1 })).toBe(
      "1 marcação ainda está sendo salva.",
    );
    const done = run(pending, {
      type: "resolve",
      entries: [entry(ana, "present", 1), entry(caio, "present", 1)],
      result: ok,
    });
    expect(markAllDoneText(mainSaveCounts(done))).toBe("Todos da lista têm marcação.");
  });
});

describe("pergunta antes de sair por um link (roll-R6)", () => {
  it("na academia da chamada, só pergunta com falha; fora dela, também com gravação a caminho", () => {
    const none = { refused: 0, unconfirmed: 0 };
    const sync = { pending: 2, failed: 0, unsure: 0 };
    expect(leaveWarningCounts("/app/academia-demo/attendance", "academia-demo", sync)).toEqual(
      none,
    );
    expect(leaveWarningCounts("/app/academia-demo", "academia-demo", sync)).toEqual(none);
    expect(
      leaveWarningCounts("/app/academia-demo", "academia-demo", {
        pending: 2,
        failed: 2,
        unsure: 1,
      }),
    ).toEqual({ refused: 1, unconfirmed: 1 });
    for (const path of [
      "/app",
      "/account",
      "/platform",
      "/app/outra-academia",
      "/app/academia-demo-2",
    ]) {
      expect(leaveWarningCounts(path, "academia-demo", sync)).toEqual({
        refused: 0,
        unconfirmed: 2,
      });
    }
    expect(isAcademyPath("/app/academia-demo/classes/x", "academia-demo")).toBe(true);
    expect(isAcademyPath("/app/academia-demonstracao", "academia-demo")).toBe(false);
  });
});

describe("confirmação de fechar a chamada (pages-PAGES-01)", () => {
  it("lista vazia: ninguém leva falta", () => {
    expect(closeListText(0, 0)).toBe("Nenhum aluno na lista: ninguém leva falta.");
    expect(closeListText(5, 0)).toBe("Todos os alunos da lista já têm marcação.");
    expect(closeListText(5, 2)).toBe("Sem marcação agora: 2 alunos.");
    expect(closeListText(5, 1)).toBe("Sem marcação agora: 1 aluno.");
  });

  it("com falha na lista: o que falta e onde resolver", () => {
    const text = "Falta algo.";
    const failures = (count: number, changed = 0) => ({ text, count, changed });
    expect(closeFailureText(failures(1))).toBe(
      `${text} Para salvá-la, toque em Tentar de novo na lista.`,
    );
    expect(closeFailureText(failures(3))).toBe(
      `${text} Para salvá-las, toque em Tentar todas, acima da lista.`,
    );
    // Aluno que outra pessoa mudou. Antes: mandava tocar em Tentar de novo, que passa por cima dela.
    const one = `${text} 1 aluno mudou no sistema: confira na lista.`;
    expect(closeFailureText(failures(1, 1))).toBe(one);
    expect(closeFailureText(failures(3, 1))).toBe(one);
    expect(closeFailureText(failures(2, 2))).toBe(
      `${text} 2 alunos mudaram no sistema: confira um por um na lista.`,
    );
  });

  it("a conta conectada não lê mais a chamada: ela continua aberta, e a tela diz por quê e o que fazer", () => {
    const text = "1 marcação não foi salva.";
    const failures = { text, count: 1, changed: 0, signIn: true };
    // Antes: mandava tentar de novo, e a leitura seria negada outra vez.
    expect(closeFailureText(failures)).toBe(
      `${text} Para salvá-la, toque em Entrar de novo, acima da lista.`,
    );
    expect(closeFailureText(failures, "other_account")).toBe(
      `${text} Outra conta entrou neste aparelho: a chamada continua aberta. Toque em Entrar de novo para voltar à sua conta.`,
    );
    expect(closeFailureText(failures, "signed_out")).toBe(
      `${text} Sua sessão expirou: a chamada continua aberta. Toque em Entrar de novo.`,
    );
    expect(closeFailureText(failures, "no_access")).toBe(
      `${text} Esta conta não vê mais esta chamada, e ela continua aberta. Fale com o dono da academia.`,
    );
    // Quem perdeu o acesso não resolve entrando de novo.
    const reasons = ["refused", "unanswered", "signed_out", "other_account", "no_access"] as const;
    expect(reasons.filter(asksToSignIn)).toEqual(["signed_out", "other_account"]);
    expect(asksToSignIn(null)).toBe(false);
  });
});

describe("a trava do envio sozinho: o que a leitura diz do aluno de uma marcação parada (D-S16-3)", () => {
  const T = Date.parse("2027-02-19T22:00:00Z");
  const ana = student("Ana");
  const bia = student("Bia");
  const davi = student("Davi", null, { studentStatus: "on_leave" });
  /** "closing": a falta que nasceu do fechamento. */
  type Marks = Partial<Record<string, AttendanceStatus | "closing">>;
  /** O retrato com as marcações dadas (por nome); os outros, sem marcação. */
  const groups = (marks: Marks = {}) => {
    const at = (s: RollStudent): RollStudent => {
      const status = marks[s.fullName];
      if (!status) return { ...s, mark: null };
      return status === "closing"
        ? { ...s, mark: { status: "absent", dropIn: false, fromClosing: true } }
        : { ...s, mark: { status, dropIn: false } };
    };
    return { main: [at(ana), at(bia)], onLeave: [at(davi)], dropIns: [], others: [] };
  };
  const tapped = (over: Partial<MarkTap> = {}): MarkTap => ({
    before: null,
    mine: [],
    at: T,
    sends: 0,
    ...over,
  });

  /** A marcação do aluno falhou sem resposta (ou com a recusa dada), com o toque dela. */
  function parked(
    s: RollStudent,
    status: AttendanceStatus | null,
    tap: MarkTap | undefined = tapped(),
    { marks = {}, result = fail(NETWORK_ERROR) as RecordAttendanceResult } = {},
  ): RollState {
    return run(
      initRollState(groups(marks), { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: s.studentId, status }] },
      { type: "resolve", entries: [{ ...entry(s, status, 1), seq: 40, tap }], result },
    );
  }
  let clock = T;
  /** Uma leitura nova do banco. */
  const read = (marks: Marks, over: Partial<Extract<RollEvent, { type: "rebase" }>> = {}) => {
    clock += 1_000;
    return { type: "rebase" as const, groups: groups(marks), renderedAt: clock, ...over };
  };
  const names = (state: RollState) => rowsToResend(state).map((r) => r.fullName);
  const reason = (state: RollState, s: RollStudent) => failureReason(state, row(state, s));
  const WAITING =
    "Sem resposta do servidor. Deixe esta tela aberta: o envio recomeça sozinho quando o sinal voltar.";

  it("ninguém mudou o aluno: a marcação pode sair sozinha, com o mesmo seq", () => {
    const failed = parked(ana, "absent");
    // Antes de uma leitura, ainda não dá para dizer.
    expect(row(failed, ana).failure!.system).toBeUndefined();
    expect(names(failed)).toEqual([]);
    const after = run(failed, read({}));
    expect(row(after, ana).failure).toMatchObject({ status: "absent", system: "same" });
    expect(names(after)).toEqual(["Ana"]);
    expect(retryEntry(row(after, ana))).toEqual({
      studentId: ana.studentId,
      status: "absent",
      seq: 40,
    });
  });

  it("a correção da própria pessoa também: Presente já salvo, Falta tocada sem sinal", () => {
    const before = parked(ana, "absent", tapped({ before: "present" }), {
      marks: { Ana: "present" },
    });
    expect(names(run(before, read({ Ana: "present" })))).toEqual(["Ana"]);
    // Alguém tirou a marcação: não é mais o que havia no toque.
    expect(names(run(before, read({})))).toEqual([]);
  });

  it("outra pessoa mudou: a linha mostra o que está no sistema e pergunta, e nenhuma leitura seguinte a solta", () => {
    let s = parked(ana, "absent");
    for (let i = 0; i < 3; i += 1) {
      s = run(s, read({ Ana: "present" }));
      expect(row(s, ana)).toMatchObject({
        shown: "present",
        saved: "present",
        sync: "failed",
        failure: { status: "absent", system: "changed", tap: { before: null } },
      });
      expect(names(s)).toEqual([]);
    }
    expect(reason(s, ana)).toBe(
      "Este aluno mudou no sistema enquanto você estava sem sinal. Se a sua marcação é a certa, toque em Tentar de novo. Para ficar com a do sistema, toque em Presente.",
    );
    // Sem marcação no sistema, não há em que tocar para ficar com ela.
    const cleared = run(
      parked(ana, "absent", tapped({ before: "present" }), { marks: { Ana: "present" } }),
      read({}),
    );
    expect(reason(cleared, ana)).toBe(
      "Este aluno mudou no sistema enquanto você estava sem sinal. Se a sua marcação é a certa, toque em Tentar de novo.",
    );
    // O toque troca: é uma decisão nova, com seq novo (o banco ignoraria o de antes, se tivesse chegado).
    expect(retryEntry(row(s, ana))).toEqual({ studentId: ana.studentId, status: "absent" });
    // Ficar com o que está no sistema: tocar na marcação mostrada.
    expect(markTapAction(row(s, ana), "present")).toBe("send");
  });

  it("o banco já tem a marcação pedida: a falha sai, seja de quem for", () => {
    const s = run(parked(ana, "absent"), read({ Ana: "absent" }));
    expect(row(s, ana)).toMatchObject({ shown: "absent", sync: "idle", failure: null });
  });

  it("a marcação mais velha desta aba que chegou não é mudança de outra pessoa; só o relógio da aba diz", () => {
    const s = parked(ana, "absent", tapped({ mine: [{ status: "present", seq: 39 }] }));
    expect(needsTabClock(s)).toBe(true);
    const system = (clockOfTab?: Record<string, number>) =>
      row(run(s, read({ Ana: "present" }, { clock: clockOfTab })), ana).failure!.system;
    expect(system({ [ana.studentId]: 39 })).toBe("same");
    // A de antes não chegou: o Presente que está lá é de outra pessoa.
    expect(system({})).toBe("changed");
    // Leitura sem o relógio (a da página): ainda não dá para dizer.
    expect(system()).toBeUndefined();
    // Outra marcação, que esta aba nunca mandou: não precisa do relógio.
    expect(row(run(s, read({ Ana: "excused" })), ana).failure!.system).toBe("changed");
  });

  it("o banco está como no toque, mas uma marcação desta aba chegou antes: outra pessoa a trocou", () => {
    const at = { marks: { Ana: "present" as const } };
    const system = (s: RollState, clockOfTab?: Record<string, number>) =>
      row(run(s, read({ Ana: "present" }, { clock: clockOfTab })), ana).failure!.system;
    // A mais velha (39) ou a própria marcação parada (40) já tinha sido aplicada.
    const older = tapped({ before: "present", mine: [{ status: "absent", seq: 39 }] });
    const two = parked(ana, "excused", older, at);
    expect(system(two, { [ana.studentId]: 39 })).toBe("changed");
    expect(system(two, {})).toBe("same");
    // Sem o relógio não dá para dizer: a leitura seguinte o traz.
    expect(system(two)).toBeUndefined();
    const one = parked(ana, "absent", tapped({ before: "present" }), at);
    expect(system(one, { [ana.studentId]: 40 })).toBe("changed");
    expect(system(one, { [ana.studentId]: 12 })).toBe("same");
    // Sem o relógio (a página recarregada), ela pode sair: se tinha chegado, o banco a ignora.
    expect(system(one)).toBe("same");
  });

  it("a tela precisa ler o banco com marcação parada, e também com a aceita numa resposta que não diz se valeu", () => {
    const start = initRollState(groups(), { renderedAt: T });
    expect(needsReading(start)).toBe(false);
    expect(needsReading(parked(ana, "absent"))).toBe(true);
    const entries = [{ ...entry(ana, "absent", 1), seq: 40, resend: true }];
    const sending = run(start, { type: "request", request: 1, entries });
    expect(needsReading(sending)).toBe(false);
    const answer = (saved: number) =>
      run(sending, { type: "resolve", entries, result: { ok: true, saved, at: T + 1 } });
    expect(needsReading(answer(1))).toBe(false);
    // Aceita, mas o banco pode tê-la ignorado: a primeira tinha chegado, e alguém mudou o aluno depois.
    const doubtful = run(answer(0), { type: "settleSaved" });
    expect(needsReading(doubtful)).toBe(true);
    expect(needsReading(run(doubtful, read({}, { renderedAt: T + 2 })))).toBe(false);
  });

  it("a leitura pede o relógio da aba enquanto há marcação sem resposta", () => {
    expect(needsTabClock(parked(ana, "absent"))).toBe(true);
    const refusal = { result: refused("not_authenticated", "Sua sessão terminou.") };
    expect(needsTabClock(parked(ana, "absent", tapped(), refusal))).toBe(false);
    // Recusada, com uma mais velha sem resposta: só ele diz se a mais velha chegou.
    const older = tapped({ mine: [{ status: "present", seq: 39 }] });
    expect(needsTabClock(parked(ana, "absent", older, refusal))).toBe(true);
    expect(needsTabClock(initRollState(groups(), { renderedAt: T }))).toBe(false);
  });

  it("chamada fechada: nada sai sozinho, e a falta que nasceu do fechamento não conta como mudança de outra pessoa", () => {
    const s = run(
      parked(ana, "present"),
      read({ Ana: "closing", Bia: "closing" }, { closed: true }),
    );
    expect(row(s, ana)).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    expect(names(s)).toEqual([]);
    expect(reason(s, ana)).toBe(
      "A chamada foi fechada antes, e quem estava sem marcação levou falta. Para trocar, tente de novo.",
    );
    expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "present" }]);
    // Quem não leva falta ao fechar está como no toque: também espera a pessoa. Antes, a tela mandava
    // conferir a conexão, que estava boa.
    const same = run(parked(davi, "present"), read({}, { closed: true }));
    expect(row(same, davi).failure!.system).toBe("same");
    expect(names(same)).toEqual([]);
    expect(reason(same, davi)).toBe(
      "A chamada está fechada, e nada sai sozinho. Para salvar, tente de novo.",
    );
  });

  it("a falta que outra pessoa marcou antes de fechar não é a do fechamento, mesmo que esta tela nunca a tenha visto: Tentar todas não a troca", () => {
    const system = (state: RollState, s: RollStudent) => row(state, s).failure!.system;
    const both = run(
      parked(ana, "present"),
      { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [{ ...entry(bia, "present", 2), seq: 41, tap: tapped() }],
        result: fail(NETWORK_ERROR),
      },
    );
    // Antes: as duas passavam pela do fechamento, e um toque trocava também a que ela marcou.
    const closed = run(both, read({ Ana: "absent", Bia: "closing" }, { closed: true }));
    expect(system(closed, ana)).toBe("changed");
    expect(system(closed, bia)).toBe("closed");
    expect(retryEntries(closed)).toEqual([{ studentId: bia.studentId, status: "present" }]);
    // Numa segunda leitura, igual; e a do fechamento que alguém trocou depois não é mais dele.
    const later = run(closed, read({ Ana: "absent", Bia: "excused" }, { closed: true }));
    expect([system(later, ana), system(later, bia)]).toEqual(["changed", "changed"]);
    // Desfeita antes de fechar: o aluno estava sem marcação, e a falta é do fechamento.
    const undone = parked(ana, null, tapped({ before: "present" }), { marks: { Ana: "present" } });
    expect(system(run(undone, read({ Ana: "closing" }, { closed: true })), ana)).toBe("closed");
  });

  it("a aula cancelada e reaberta sem esta tela ver: a marcação de antes não sai sozinha, e um toque a manda", () => {
    const before = { changedAt: "2027-02-19T21:50:00.000001+00:00" };
    const after = { changedAt: "2027-02-19T22:05:00.000002+00:00" };
    const failed = parked(ana, "present", tapped(before));
    expect(names(run(failed, read({}, before)))).toEqual(["Ana"]);
    const s = run(failed, read({}, after));
    expect(row(s, ana).failure!.system).toBe("reopened");
    expect(names(s)).toEqual([]);
    expect(rowsToResend(s, true)).toEqual([]);
    expect(reason(s, ana)).toBe(
      "A aula mudou no sistema depois do seu toque. Se a marcação ainda vale, tente de novo.",
    );
    expect(mainSaveCounts(s)).toMatchObject({ failed: 1, alone: 0 });
    // Um toque só, também por "Tentar todas", com um seq novo: é uma decisão sobre a aula de agora.
    expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "present" }]);
    // Outra pessoa também marcou o aluno, ou a chamada foi fechada: é isso que a tela diz.
    expect(row(run(failed, read({ Ana: "excused" }, after)), ana).failure!.system).toBe("changed");
    const closed = run(failed, read({ Ana: "closing" }, { ...after, closed: true }));
    expect(row(closed, ana).failure!.system).toBe("closed");
    const onLeave = parked(davi, "present", tapped(before));
    expect(row(run(onLeave, read({}, { ...after, closed: true })), davi).failure!.system).toBe(
      "same",
    );
    // Marcação guardada por uma versão que não sabia da aula: continua saindo sozinha.
    expect(names(run(parked(ana, "present"), read({}, after)))).toEqual(["Ana"]);
  });

  it("não saem sozinhas: a recusada, a de desfazer ou remover, a sem o toque guardado e a de aula cancelada", () => {
    const refusal = refused("not_authenticated", "Sua sessão terminou.");
    expect(names(run(parked(ana, "absent", tapped(), { result: refusal }), read({})))).toEqual([]);
    const undo = parked(ana, null, tapped({ before: "present" }), { marks: { Ana: "present" } });
    expect(names(run(undo, read({ Ana: "present" })))).toEqual([]);
    const old = run(
      initRollState(groups(), { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
      read({}),
    );
    expect(row(old, ana).failure!.system).toBeUndefined();
    expect(names(old)).toEqual([]);
    expect(names(run(parked(ana, "absent"), read({}, { cancelled: true })))).toEqual([]);
  });

  it("recusada, com o aluno mudado depois: pergunta sem falar em sinal", () => {
    const refusal = refused("not_authenticated", "Sua sessão terminou.");
    const s = run(parked(ana, "absent", tapped(), { result: refusal }), read({ Ana: "present" }));
    expect(reason(s, ana)).toBe(
      "Este aluno mudou no sistema nesse meio-tempo. Se a sua marcação é a certa, toque em Tentar de novo. Para ficar com a do sistema, toque em Presente.",
    );
  });

  it("Tentar todas leva o que ninguém mudou, e o aviso diz quantos ficam para conferir um por um", () => {
    const both = run(
      parked(ana, "absent"),
      { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [{ ...entry(bia, "present", 2), seq: 41, tap: tapped() }],
        result: fail(NETWORK_ERROR),
      },
      { type: "request", request: 3, entries: [{ studentId: davi.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [{ ...entry(davi, "present", 3), seq: 42, tap: tapped() }],
        result: fail(NETWORK_ERROR),
      },
    );
    const s = run(both, read({ Ana: "present" }));
    expect(retryEntries(s)).toEqual([
      { studentId: bia.studentId, status: "present", seq: 41 },
      { studentId: davi.studentId, status: "present", seq: 42 },
    ]);
    expect(failureSummary(s)).toEqual({
      count: 3,
      retriable: 2,
      changed: 1,
      text: "3 marcações estão sem confirmação.",
      // O motivo comum é o das que "Tentar todas" leva; a de Ana pergunta na linha dela.
      sharedMessage: WAITING,
      signIn: false,
      sending: false,
      over: false,
    });
    expect(mainSaveCounts(s)).toEqual({ failed: 0, alone: 1, changed: 1, waiting: 0 });
    // Só a mudada: sem motivo comum e sem "Tentar todas".
    const alone = run(parked(ana, "absent"), read({ Ana: "present" }));
    expect(failureSummary(alone)).toMatchObject({ retriable: 0, changed: 1, sharedMessage: null });
  });

  it("o leitor de tela ouve uma vez que o aluno mudou", () => {
    const s = run(parked(ana, "absent"), { type: "announce" }, read({ Ana: "present" }));
    expect(run(s, { type: "announce" }).announcement.text).toBe(
      "Ana mudou no sistema: confira na lista.",
    );
    const again = run(s, { type: "announce" }, read({ Ana: "present" }));
    expect(run(again, { type: "announce" })).toBe(again);
    expect(announcementText(0, [], [], 0, ["Ana", "Bia"])).toBe(
      "2 alunos mudaram no sistema: confira um por um na lista.",
    );
    // Sair e voltar para a chamada: a falha e a mudança são ditas de novo.
    const back = run(again, { type: "restore", groups: groups({ Ana: "present" }) });
    expect(back.unannounced).toEqual({
      saved: 0,
      cleared: 0,
      failed: [],
      unsure: ["Ana"],
      changed: ["Ana"],
    });
  });

  it("um retrato mais velho que o último lido não traz de volta o que outra pessoa já trocou", () => {
    const at = T + 50_000;
    const newest = run(
      parked(ana, "absent"),
      read({ Ana: "present", Bia: "excused" }, { renderedAt: at }),
    );
    // A página que cruzou com a leitura, ou a do cache de voltar/avançar.
    for (const type of ["rebase", "restore"] as const) {
      const older = run(newest, { type, groups: groups(), renderedAt: at - 1 });
      expect(row(older, bia)).toMatchObject({ saved: "excused", shown: "excused" });
      expect(row(older, ana).failure!.system).toBe("changed");
      expect(older.snapshotAt).toBe(at);
    }
    // Com a aula noutra situação, ele vale: é o que a página mostra.
    const closed = run(newest, read({}, { renderedAt: at - 1, closed: true }));
    expect(closed.closed).toBe(true);
  });

  it("esperando o sinal, a tela diz que o envio recomeça sozinho, também antes da primeira leitura", () => {
    const failed = parked(ana, "absent");
    for (const s of [failed, run(failed, read({}))]) {
      expect(failureSummary(s)).toMatchObject({ sharedMessage: WAITING, retriable: 1 });
      expect(markAllDoneText(mainSaveCounts(s))).toBe("Resta salvar 1 marcação.");
    }
  });

  it("no fim da lista, junto de Fechar chamada: quantas esperam o sinal, e que a tela fica aberta", () => {
    const one = parked(ana, "absent");
    expect(waitingSignalText(one)).toBe(
      "1 marcação espera o sinal e sai sozinha quando ele voltar. Deixe esta tela aberta.",
    );
    const two = run(
      one,
      { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [{ ...entry(bia, "present", 2), seq: 41, tap: tapped() }],
        result: fail(NETWORK_ERROR),
      },
    );
    expect(waitingSignalText(two)).toBe(
      "2 marcações esperam o sinal e saem sozinhas quando ele voltar. Deixe esta tela aberta.",
    );
    // Quem não sai sozinha não entra na conta: outra pessoa mudou o aluno, a chamada fechou, a sessão acabou.
    expect(waitingSignalText(run(two, read({ Ana: "present" })))).toContain("1 marcação espera");
    expect(waitingSignalText(run(two, read({}, { closed: true })))).toBe("");
    expect(waitingSignalText(run(two, { type: "denied", reason: "signed_out" }))).toBe("");
    expect(waitingSignalText(run(parked(ana, "absent", tapped({ sends: 5 })), read({})))).toBe("");
  });

  it("depois de 5 envios sozinhos, ou de 12 horas do toque, a marcação espera a pessoa, e a tela para de prometer", () => {
    const fourth = run(parked(ana, "absent", tapped({ sends: 4 })), read({}));
    expect(names(fourth)).toEqual(["Ana"]);
    const spent = run(parked(ana, "absent", tapped({ sends: 5 })), read({}));
    const held = run(fourth, { type: "holdForTap", studentIds: [ana.studentId] });
    for (const s of [spent, held]) {
      expect(names(s)).toEqual([]);
      expect(reason(s, ana)).toBe(NETWORK_ERROR);
      expect(markAllDoneText(mainSaveCounts(s))).toBe(
        "Resta salvar 1 marcação: toque em Tentar de novo.",
      );
      // "Fechar chamada" é um toque, e o de cada marcação também: as duas ainda vão.
      expect(rowsToResend(s, true).map((r) => r.fullName)).toEqual(["Ana"]);
      expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "absent", seq: 40 }]);
    }
    const twelveHours = 12 * 60 * 60 * 1000;
    expect(tapIsRecent(row(fourth, ana), T + twelveHours)).toBe(true);
    expect(tapIsRecent(row(fourth, ana), T + twelveHours + 1)).toBe(false);
  });

  it("Fechar chamada manda antes só o que a trava deixa", () => {
    const closing = (s: RollState) => rowsToResend(s, true);
    // Sem uma leitura, ou com o aluno mudado, a chamada fechada ou a marcação de desfazer: não.
    expect(closing(parked(ana, "absent"))).toEqual([]);
    expect(closing(run(parked(ana, "absent"), read({ Ana: "present" })))).toEqual([]);
    expect(closing(run(parked(ana, "absent"), read({}, { closed: true })))).toEqual([]);
    const undo = parked(ana, null, tapped({ before: "present" }), { marks: { Ana: "present" } });
    expect(closing(run(undo, read({ Ana: "present" })))).toEqual([]);
    const refusal = refused("not_authenticated", "Sua sessão terminou.");
    expect(closing(run(parked(ana, "absent", tapped(), { result: refusal }), read({})))).toEqual(
      [],
    );
  });

  it("a tela que não grava (prazo do professor, academia suspensa) não manda nem promete", () => {
    const s = run(parked(ana, "absent"), read({}, { canSend: false }));
    expect(names(s)).toEqual([]);
    // Antes: "Não foi possível falar com o servidor. Confira a conexão", com a conexão boa.
    expect(reason(s, ana)).toBe(
      "Agora esta chamada está só para consulta: nada mais é salvo por aqui.",
    );
    expect(names(run(s, read({})))).toEqual(["Ana"]);
    // O aluno que outra pessoa mudou, ou a chamada fechada: sem "Tentar de novo" na tela, o texto não manda tocar nele.
    const other = run(parked(ana, "absent"), read({ Ana: "present" }, { canSend: false }));
    expect(reason(other, ana)).toBe(
      "Agora esta chamada está só para consulta: nada mais é salvo por aqui.",
    );
    // A recusa do banco continua com o motivo dela.
    const refusal = { result: refused("academy_suspended", "A academia está suspensa.") };
    const told = run(parked(ana, "absent", tapped(), refusal), read({}, { canSend: false }));
    expect(reason(told, ana)).toBe("A academia está suspensa.");
  });

  it("leitura negada: a tela diz por quê, e só oferece entrar de novo quando isso resolve", () => {
    const denied = (why: "signed_out" | "other_account" | "no_access") =>
      run(parked(ana, "absent"), read({}), { type: "denied", reason: why });
    const said = {
      signed_out: ["Sua sessão expirou. Entre de novo.", true],
      // Antes, as duas abaixo também diziam que a sessão tinha expirado.
      other_account: [
        "Outra conta entrou neste aparelho. Toque em Entrar de novo para voltar à sua conta.",
        true,
      ],
      no_access: ["Esta conta não vê mais esta chamada. Fale com o dono da academia.", false],
    } as const;
    for (const why of ["signed_out", "other_account", "no_access"] as const) {
      const [text, signIn] = said[why];
      expect(names(denied(why))).toEqual([]);
      expect(reason(denied(why), ana)).toBe(text);
      expect(failureSummary(denied(why))).toMatchObject({ sharedMessage: text, signIn });
    }
  });

  it("leitura negada, e a página se atualiza com a sessão da outra conta: a tela continua dizendo por quê", () => {
    const other = run(parked(ana, "absent"), read({}), { type: "denied", reason: "other_account" });
    const why =
      "Outra conta entrou neste aparelho. Toque em Entrar de novo para voltar à sua conta.";
    // Antes, a página atualizada apagava o aviso, e a tela mandava esperar um sinal que já tinha voltado.
    const page = { ...read({}), page: true } as RollEvent;
    expect(reason(run(other, page), ana)).toBe(why);
    expect(names(run(other, page))).toEqual([]);
    // A leitura de quem abriu a chamada é a que desfaz.
    expect(reason(run(other, page, read({})), ana)).toBe(WAITING);
  });

  it("leitura negada (a sessão acabou): vale até uma leitura ou gravação dar certo", () => {
    const denied = run(parked(ana, "absent"), read({}), { type: "denied", reason: "signed_out" });
    expect(run(denied, { type: "denied", reason: "signed_out" })).toBe(denied);
    const saved = run(
      denied,
      { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(bia, "present", 2)], result: ok },
    );
    for (const s of [run(denied, read({})), saved]) {
      expect(reason(s, ana)).toBe(WAITING);
      expect(failureSummary(s)).toMatchObject({ signIn: false });
    }
  });

  it("o leitor de tela não ouve cada tentativa: só a primeira falha e a hora em que a marcação passa a esperar a pessoa", () => {
    const heard = (sends: number) =>
      parked(ana, "absent", tapped({ sends })).unannounced.unsure.length;
    // 0: o toque. 1: o primeiro envio de uma página recarregada, que não disse nada ao abrir.
    expect([0, 1, 2, 3, 4, 5].map(heard)).toEqual([1, 1, 0, 0, 0, 1]);
  });

  it("uma mais velha e diferente desta aba ainda pode chegar: a marcação sai mais uma vez, mesmo com o banco já igual a ela", () => {
    // Presente salvo, Falta por engano e Presente de novo, as duas sem resposta.
    const tap = tapped({ before: "present", mine: [{ status: "absent", seq: 39 }] });
    const after = (clockOfTab?: Record<string, number>, over: Partial<MarkTap> = {}) =>
      run(
        parked(ana, "present", { ...tap, ...over }, { marks: { Ana: "present" } }),
        read({ Ana: "present" }, { clock: clockOfTab }),
      );
    for (const clockOfTab of [undefined, {}, { [ana.studentId]: 38 }]) {
      expect(names(after(clockOfTab))).toEqual(["Ana"]);
    }
    // O banco já passou dela, ou acabaram os envios: nada ficou sem salvar.
    const gone = [after({ [ana.studentId]: 39 }), after({}, { sends: 5 })];
    // A mais velha pedia o mesmo: chegar ou não dá no mesmo.
    gone.push(after({}, { mine: [{ status: "present", seq: 39 }] }));
    for (const s of gone) expect(row(s, ana)).toMatchObject({ sync: "idle", failure: null });
  });
});

describe("a lista não anda debaixo do dedo: a falha que chega depois do toque espera a lista parar", () => {
  const T = Date.parse("2027-02-17T22:00:00Z");
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio", null, { studentStatus: "on_leave" });
  const groups = { main: [ana, bia], onLeave: [caio], dropIns: [], others: [] };
  const marked = [ana, bia, caio].map((s, i) => ({
    ...entry(s, "present", 1),
    seq: 40 + i,
    tap: { before: null, mine: [], at: T, sends: 0 },
  }));
  const present = marked.map(({ studentId, status }) => ({ studentId, status }));
  const sending = run(initRollState(groups, { renderedAt: T }), {
    type: "request",
    request: 1,
    entries: present,
  });
  /** As marcações caem `after` milésimos depois do toque. */
  const fell = (after: number, entries: OutboxEntry[] = marked, from = sending) =>
    run(from, { type: "resolve", entries, result: fail(NETWORK_ERROR), now: T + after });

  it("6 segundos depois: nenhum aviso abre, nem o de cima da lista nem o grupo recolhido; quando ela para, abrem todos", () => {
    const s = fell(6_000);
    // Antes: as linhas cresciam aqui, e a Falta mirada num aluno caía no de cima.
    expect([ana, bia, caio].map((who) => noticeWaits(row(s, who)))).toEqual([true, true, true]);
    expect(failureSummary(s, true)).toBeNull();
    expect(groupFailedCount(s, "onLeave")).toBe(0);
    // Quem fecha a chamada nesse instante já lê quantas são, e o lugar de "Marcar todos" também diz.
    expect(failureSummary(s)).toMatchObject({ count: 3, retriable: 3 });
    expect(markAllDoneText(mainSaveCounts(s))).toBe("Restam 2 marcações para salvar.");

    const still = run(s, { type: "releasePlaces" });
    expect([ana, bia, caio].some((who) => noticeWaits(row(still, who)))).toBe(false);
    expect(failureSummary(still, true)).toEqual(failureSummary(s));
    expect(groupFailedCount(still, "onLeave")).toBe(1);
    expect(heldForCalm(still)).toBeNull();
  });

  it("a resposta na hora ao toque (sem conexão) abre já: ninguém mirou a linha seguinte", () => {
    expect(noticeWaits(row(fell(ROLL_INSTANT_MS), ana))).toBe(false);
    expect(failureSummary(fell(5), true)).toMatchObject({ count: 3 });
    expect(noticeWaits(row(fell(ROLL_INSTANT_MS + 1), ana))).toBe(true);
    // No mesmo envio, cada marcação conta do próprio toque.
    const [first, second] = marked;
    const later = { ...second!, tap: { ...second!.tap, at: T + 5_900 } };
    const mixed = fell(6_000, [first!, later]);
    expect([noticeWaits(row(mixed, ana)), noticeWaits(row(mixed, bia))]).toEqual([true, false]);
    // O quadro de cima fala só do aviso aberto: se contasse os outros, cresceria.
    expect(failureSummary(mixed, true)).toMatchObject({ count: 1 });
  });

  it("a tela sabe quando as linhas andam (rowsLayout): só quando um aviso abre, fecha ou muda de texto", () => {
    const waiting = fell(6_000);
    expect(rowsLayout(waiting)).toBe(rowsLayout(sending));
    const open = run(waiting, { type: "releasePlaces" });
    expect(rowsLayout(open)).not.toBe(rowsLayout(waiting));
    // Indo de novo, com o aviso na tela: nada anda.
    const again = run(open, { type: "request", request: 2, entries: present, keepPlace: true });
    expect(rowsLayout(again)).toBe(rowsLayout(open));
    expect(rowsLayout(run(open, { type: "denied", reason: "signed_out" }))).not.toBe(
      rowsLayout(open),
    );
    const asks = { main: [{ ...ana, mark: { status: "absent" as const, dropIn: false } }, bia] };
    const read = { type: "rebase" as const, renderedAt: T + 7_000 };
    expect(rowsLayout(run(open, { ...read, groups }))).toBe(rowsLayout(open));
    expect(rowsLayout(run(open, { ...read, groups: { ...groups, ...asks } }))).not.toBe(
      rowsLayout(open),
    );
  });

  it("cada falha que chega recomeça a pausa", () => {
    const one = fell(3_000, [marked[0]!]);
    const two = fell(5_000, [marked[1]!], one);
    expect(heldForCalm(sending)).toBeNull();
    expect(heldForCalm(one)).not.toBeNull();
    expect(heldForCalm(two)).not.toBe(heldForCalm(one));
  });

  it("saindo de novo sozinha, o aviso que esperava continua esperando, e o aberto continua aberto; salva antes de abrir, não sobra nada", () => {
    const again = marked.map((e) => ({ ...e, request: 2, resend: true }));
    const resend = (s: RollState) =>
      run(s, { type: "request", request: 2, entries: present, keepPlace: true });
    const waiting = resend(fell(6_000));
    expect(noticeWaits(row(waiting, ana))).toBe(true);
    expect(noticeWaits(row(fell(9_000, again, waiting), ana))).toBe(true);
    const open = resend(run(fell(6_000), { type: "releasePlaces" }));
    expect(noticeWaits(row(open, ana))).toBe(false);
    expect(noticeWaits(row(fell(90_000, again, open), ana))).toBe(false);
    const saved = run(waiting, {
      type: "resolve",
      entries: again,
      result: { ok: true, saved: 3, at: T + 7_000 },
    });
    expect(failureSummary(saved, true)).toBeNull();
    expect(heldForCalm(saved)).toBe("");
    expect(noticeOf(row(run(saved, { type: "releasePlaces" }), ana))).toBeNull();
  });
});

describe("a lista não anda debaixo do dedo: os alunos só entram, saem ou trocam de lugar com ela parada", () => {
  const T = Date.parse("2027-02-17T22:00:00Z");
  const ana = student("Ana");
  const bia = student("Bia");
  const caio = student("Caio");
  const aline = student("Aline", "present");
  const marked = (s: RollStudent, status: AttendanceStatus): RollStudent => ({
    ...s,
    mark: { status, dropIn: false },
  });
  const lists = (main: RollStudent[], onLeave: RollStudent[] = []) => ({
    main,
    onLeave,
    dropIns: [],
    others: [],
  });
  const screen = initRollState(lists([ana, bia, caio]), { renderedAt: T });
  const read = (groups: ReturnType<typeof lists>, over: Partial<RollEvent> = {}, at = T + 1_000) =>
    ({ type: "rebase", groups, renderedAt: at, hold: true, ...over }) as RollEvent;
  const still: RollEvent = { type: "releasePlaces" };
  const main = (state: RollState) => groupRows(state, "main").map((r) => [r.fullName, r.shown]);

  it("matricularam uma aluna: as marcações entram já, e a linha dela, quando a lista para", () => {
    const s = run(screen, read(lists([aline, ana, marked(bia, "absent"), caio])));
    // Antes: a linha da Aline entrava aqui, e o toque na Falta de um aluno caía no de cima.
    expect(main(s)).toEqual([
      ["Ana", null],
      ["Bia", "absent"],
      ["Caio", null],
    ]);
    expect(heldForCalm(s)).not.toBeNull();
    const now = run(s, still);
    expect(main(now)).toEqual([
      ["Aline", "present"],
      ["Ana", null],
      ["Bia", "absent"],
      ["Caio", null],
    ]);
    expect(heldForCalm(now)).toBeNull();
    // Um toque no meio da espera continua valendo depois dela.
    const tap = [{ studentId: caio.studentId, status: "absent" as const }];
    const tapped = run(s, { type: "request", request: 1, entries: tap }, still);
    expect(row(tapped, caio)).toMatchObject({ shown: "absent", sync: "pending" });
  });

  it("afastaram um aluno: ele continua no lugar dele até a lista parar", () => {
    const away = { ...marked(bia, "present"), studentStatus: "on_leave" as const };
    const s = run(screen, read(lists([ana, caio], [away])));
    expect(main(s).map(([name]) => name)).toEqual(["Ana", "Bia", "Caio"]);
    expect(row(s, bia)).toMatchObject({ group: "main", shown: "present" });
    const now = run(s, still);
    expect(groupRows(now, "onLeave").map((r) => r.fullName)).toEqual(["Bia"]);
    expect(row(now, bia)).toMatchObject({ group: "onLeave", shown: "present" });
  });

  it("a lista de um retrato mais velho que a tela não entra, nem fica esperando para sempre", () => {
    const newer = run(screen, read(lists([ana, bia, caio]), {}, T + 5_000));
    const closed = { closed: true } as Partial<RollEvent>;
    const s = run(newer, read(lists([ana, caio]), closed, T + 2_000), still);
    expect(main(s).map(([name]) => name)).toEqual(["Ana", "Bia", "Caio"]);
    expect(heldForCalm(s)).toBeNull();
  });

  /** A marcação da Bia falhou `after` milésimos depois do toque. */
  const parkedBia = (
    status: AttendanceStatus | null = "present",
    result: RecordAttendanceResult = fail(NETWORK_ERROR),
    after = 0,
  ) =>
    run(
      screen,
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status }] },
      {
        type: "resolve",
        entries: [
          {
            ...entry(bia, status, 1),
            seq: 40,
            tap: { before: null, mine: [], at: T, sends: 0 },
          },
        ],
        result,
        now: T + after,
      },
    );

  it("inativaram um aluno: a linha fica sem marcação, como está no banco, e a parada dele não sai sozinha; quando ela sai, a tela diz que a marcação não entrou", () => {
    const parked = run(parkedBia(), read(lists([ana, bia, caio])));
    expect(rowsToResend(parked).map((r) => r.fullName)).toEqual(["Bia"]);
    const s = run(parked, read(lists([ana, caio]), {}, T + 2_000));
    expect(row(s, bia)).toMatchObject({ shown: null, saved: null, sync: "failed" });
    expect(rowsToResend(s)).toEqual([]);
    expect(s.lost).toEqual([]);
    const gone = run(s, still);
    expect(gone.rows[bia.studentId]).toBeUndefined();
    // Antes: a linha sumia com a marcação, sem uma palavra.
    expect(gone.lost.map(lostMarkText)).toEqual([
      "Bia saiu da lista no sistema. A sua marcação (Presente) não entrou.",
    ]);
    expect(rowsLayout(run(gone, { type: "dismissLost" }))).not.toBe(rowsLayout(gone));
    expect(run(gone, { type: "dismissLost" }).lost).toEqual([]);
    // Uma leitura seguinte não o tira da tela, nem o repete.
    expect(run(gone, read(lists([ana, caio]), {}, T + 3_000)).lost).toEqual(gone.lost);
  });

  it("não repete o que a pessoa já leu (a recusa na linha), nem fala do que ela pediu para apagar", () => {
    const without = lists([ana, caio]);
    const lost = (state: RollState) => run(state, read(without), still).lost.length;
    expect(lost(parkedBia("present", refused()))).toBe(0);
    // Recusada com o aviso ainda por abrir: a pessoa não chegou a ler.
    expect(lost(parkedBia("present", refused(), 6_000))).toBe(1);
    expect(lost(parkedBia(null))).toBe(0);
    expect(lost(screen)).toBe(0);
    // Aula cancelada: nenhuma marcação vale, e a página diz isso.
    const cancelled = { cancelled: true } as Partial<RollEvent>;
    expect(run(parkedBia(), read(without, cancelled)).lost).toEqual([]);
  });

  it("a mesma lista não espera nada; um retrato mais novo decide, e a aula cancelada ou a volta à chamada entram já", () => {
    expect(run(screen, read(lists([ana, marked(bia, "absent"), caio]))).list).toBeNull();
    const waiting = run(screen, read(lists([aline, ana, bia, caio])));
    // Tiraram a Aline antes de a lista parar.
    const undone = run(waiting, read(lists([ana, bia, caio]), {}, T + 2_000));
    expect(undone.list).toBeNull();
    expect(main(run(undone, still)).map(([name]) => name)).toEqual(["Ana", "Bia", "Caio"]);
    for (const event of [
      read(lists([ana, caio]), { cancelled: true } as Partial<RollEvent>),
      { type: "restore", groups: lists([ana, caio]), renderedAt: T + 1_000 } as RollEvent,
    ])
      expect(main(run(screen, event)).map(([name]) => name)).toEqual(["Ana", "Caio"]);
  });
});

describe("a lista não anda debaixo do dedo: o aviso que sai sem um toque na linha guarda o lugar", () => {
  const T = Date.parse("2027-02-19T22:00:00Z");
  const ana = student("Ana");
  const bia = student("Bia");
  const groups = { main: [ana, bia], onLeave: [], dropIns: [], others: [] };
  const entries = [ana, bia].map((s, i) => ({
    ...entry(s, "present", 1),
    seq: 40 + i,
    tap: { before: null, mine: [], at: T, sends: 0 },
  }));
  const present = entries.map(({ studentId, status }) => ({ studentId, status }));
  /** As duas ficaram sem resposta, e a leitura mostrou que ninguém mudou os alunos. */
  const parked = run(
    initRollState(groups, { renderedAt: T }),
    { type: "request", request: 1, entries: present },
    { type: "resolve", entries, result: fail(NETWORK_ERROR) },
    { type: "rebase", groups, renderedAt: T + 1_000 },
  );
  const again = entries.map((e) => ({ ...e, request: 2, resend: true }));
  const sending = run(parked, { type: "request", request: 2, entries: present, keepPlace: true });
  /** O aviso de cada linha: o texto, e se ele está na tela ou só guarda o lugar. */
  const notices = (state: RollState) =>
    [ana, bia].map((s) => {
      const notice = noticeOf(row(state, s));
      return notice && [failureTitle(notice), noticeIsOver(row(state, s)) ? "lugar" : "na tela"];
    });
  const onScreen = ["Sem confirmação: Presente.", "na tela"];
  const placeOnly = ["Sem confirmação: Presente.", "lugar"];

  it("saindo de novo sozinha, os avisos continuam iguais, também o de cima da lista; na falha, nada muda", () => {
    const before = failureSummary(parked)!;
    expect(before).toMatchObject({ count: 2, retriable: 2, sending: false, over: false });
    // Antes: os avisos sumiam aqui e voltavam na falha, e as linhas subiam e desciam.
    expect(notices(sending)).toEqual([onScreen, onScreen]);
    expect(failureSummary(sending)).toEqual({ ...before, sending: true });
    expect(rollSync(sending)).toEqual({ pending: 2, failed: 0, unsure: 0 });
    const failedAgain = run(sending, {
      type: "resolve",
      entries: again,
      result: fail(NETWORK_ERROR),
    });
    expect(notices(failedAgain)).toEqual([onScreen, onScreen]);
    expect(failureSummary(failedAgain)).toEqual(before);
    expect(row(failedAgain, ana)).toMatchObject({ sync: "failed", place: null });
  });

  it("salva, o aviso some da vista e guarda o lugar até a lista parar", () => {
    const saved = run(sending, {
      type: "resolve",
      entries: again,
      result: { ok: true, saved: 2, at: T + 2_000 },
    });
    expect(notices(saved)).toEqual([placeOnly, placeOnly]);
    expect(row(saved, ana)).toMatchObject({ sync: "saved", failure: null });
    expect(failureSummary(saved)).toEqual({ ...failureSummary(parked)!, over: true });
    expect(failedRows(saved)).toEqual([]);
    const released = run(saved, { type: "releasePlaces" });
    expect(notices(released)).toEqual([null, null]);
    expect(failureSummary(released)).toBeNull();
    expect(run(released, { type: "releasePlaces" })).toBe(released);
    // Com uma ainda a caminho, o lugar dela não é devolvido.
    expect(notices(run(sending, { type: "releasePlaces" }))).toEqual([onScreen, onScreen]);
  });

  it("a leitura mostra que o banco já tinha a marcação: o aviso também guarda o lugar", () => {
    const marked = {
      ...groups,
      main: [ana, bia].map((s) => ({ ...s, mark: { status: "present" as const, dropIn: false } })),
    };
    const read = run(parked, { type: "rebase", groups: marked, renderedAt: T + 2_000 });
    expect(row(read, ana)).toMatchObject({ sync: "idle", saved: "present", failure: null });
    expect(notices(read)).toEqual([placeOnly, placeOnly]);
    // De volta de outra tela, a chamada aparece de novo: não há lugar a guardar.
    const back = run(read, { type: "restore", groups: marked, renderedAt: T + 3_000 });
    expect(notices(back)).toEqual([null, null]);
  });

  it("o toque na linha tira o aviso na hora", () => {
    const tapped = run(parked, {
      type: "request",
      request: 2,
      entries: [{ studentId: ana.studentId, status: "excused" }],
    });
    expect(notices(tapped)).toEqual([null, onScreen]);
    // Também o que só guardava o lugar.
    const saved = run(
      sending,
      { type: "resolve", entries: again, result: { ok: true, saved: 2 } },
      { type: "request", request: 3, entries: [{ studentId: ana.studentId, status: "excused" }] },
    );
    expect(notices(saved)).toEqual([null, placeOnly]);
  });

  it("uma recusada e outra salva no mesmo envio: o aviso de cima fala só da que ficou", () => {
    const [first, second] = again;
    const mixed = run(
      sending,
      { type: "resolve", entries: [first!], result: { ok: true, saved: 1 } },
      { type: "resolve", entries: [second!], result: refused() },
    );
    expect(notices(mixed)).toEqual([placeOnly, ["Não salvo: Presente.", "na tela"]]);
    expect(failureSummary(mixed)).toMatchObject({
      count: 1,
      text: "1 marcação não foi salva.",
      sending: false,
      over: false,
    });
  });
});

describe("requisição sem resposta e as marcações que vieram depois dela (roll-ROLL2-01)", () => {
  const T = Date.parse("2026-12-18T21:00:00Z");
  const ana = student("Ana", "present");
  const bia = student("Bia");
  const groups = { main: [ana, bia], onLeave: [], dropIns: [], others: [] };
  const withMark = (status: AttendanceStatus | null) => ({
    ...groups,
    main: [{ ...ana, mark: status ? { status, dropIn: false } : null }, bia],
  });

  it("cortada: em dúvida, com Tentar de novo, até um retrato feito depois", () => {
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    expect(row(s, ana)).toMatchObject({
      shown: "present",
      saved: "present",
      sync: "failed",
      failure: { status: "absent", message: NETWORK_ERROR, unsure: true },
      unsureAfter: T,
    });
    expect(isUnsure(row(s, ana))).toBe(true);
    expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "absent" }]);
    const settled = run(s, { type: "rebase", groups: withMark("absent"), renderedAt: T + 1 });
    expect(row(settled, ana)).toMatchObject({ sync: "idle", shown: "absent", unsureAfter: null });
  });

  it("a antiga que responde depois de uma escolha mais nova já confirmada não muda a tela, nem o que a linha sabe do banco, nem a deixa em dúvida (o seq da aba)", () => {
    const newer = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "excused" }] },
      {
        type: "resolve",
        entries: [entry(ana, "excused", 2)],
        result: { ok: true, saved: 1, at: T + 30_000 },
      },
    );
    for (const result of [
      { ok: true as const, saved: 0, at: T + 40_000 },
      fail(NETWORK_ERROR),
      refused("correction_window_expired", "Prazo encerrado."),
    ]) {
      const s = run(newer, { type: "resolve", entries: [entry(ana, "absent", 1)], result });
      expect(row(s, ana)).toMatchObject({
        saved: "excused",
        shown: "excused",
        sync: "saved",
        failure: null,
        unsureAfter: null,
        confirmed: 2,
        confirmedAt: T + 30_000,
      });
      expect(retryEntries(s)).toEqual([]);
    }
  });

  it("a mais velha sem resposta deixa a linha em dúvida, e a mais nova confirmada encerra", () => {
    const olderFirst = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "excused" }] },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    expect(isUnsure(row(olderFirst, ana))).toBe(true);
    const confirmed = run(olderFirst, {
      type: "resolve",
      entries: [entry(ana, "excused", 2)],
      result: { ok: true, saved: 1 },
    });
    expect(row(confirmed, ana)).toMatchObject({ unsureAfter: null, unsureReq: 0, sync: "saved" });
  });

  it("a recusa da escolha nova chega antes da resposta da mais velha: a linha mostra o que o banco ficou tendo, e a falha continua oferecendo a escolha mais nova", () => {
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "excused" }] },
      {
        type: "resolve",
        entries: [entry(ana, "excused", 2)],
        result: refused("correction_window_expired", "Prazo encerrado."),
      },
      {
        type: "resolve",
        entries: [entry(ana, "absent", 1)],
        result: { ok: true, saved: 1, at: T + 1 },
      },
    );
    expect(row(s, ana)).toMatchObject({
      saved: "absent",
      shown: "absent",
      sync: "failed",
      failure: { status: "excused" },
    });
    expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "excused" }]);
  });

  it("a falha guarda o seq da marcação, e Tentar de novo manda a mesma marcação com o mesmo seq", () => {
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      {
        type: "resolve",
        entries: [{ ...entry(ana, "absent", 1), seq: 41 }],
        result: fail(NETWORK_ERROR),
      },
      { type: "request", request: 2, entries: [{ studentId: bia.studentId, status: "excused" }] },
      {
        type: "resolve",
        entries: [{ ...entry(bia, "excused", 2), seq: 42 }],
        result: refused("correction_window_expired", "Prazo encerrado."),
      },
    );
    expect(row(s, ana).failure).toMatchObject({ status: "absent", seq: 41, unsure: true });
    expect(row(s, bia).failure).toMatchObject({ status: "excused", seq: 42, unsure: false });
    expect(retryEntries(s)).toEqual([
      { studentId: ana.studentId, status: "absent", seq: 41 },
      { studentId: bia.studentId, status: "excused", seq: 42 },
    ]);
  });
});

describe("terceira revisão: retrato velho e avulso incluído de novo (roll-ROLL3-02, 04)", () => {
  const T = Date.parse("2026-12-18T22:30:00Z");
  const ana = student("Ana", "present");
  const gil = student("Gil", null, { mark: { status: "present", dropIn: true } });
  const groups = { main: [ana], onLeave: [], dropIns: [gil], others: [] };

  it("falha sem resposta: depois do retrato que parece resolver a dúvida, tocar na marcação mostrada e Remover avulso ainda vão ao banco (ROLL3-02, mitigação)", () => {
    // O retrato pode ter sido feito com a requisição ainda no servidor: a tela não desiste sozinha.
    const hugo = student("Hugo");
    const candidate = {
      id: hugo.studentId,
      fullName: hugo.fullName,
      registrationNumber: hugo.registrationNumber,
      minor: false,
    };
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "addDropIn", request: 2, student: candidate },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
      { type: "resolve", entries: [entry(hugo, "present", 2)], result: fail(NETWORK_ERROR) },
      // Retrato feito depois do instante que a aba conhecia (Ana Presente, sem Hugo).
      { type: "rebase", groups, renderedAt: T + 1 },
    );
    expect(isUnsure(row(s, ana))).toBe(false);
    expect(row(s, ana)).toMatchObject({
      sync: "failed",
      shown: "present",
      failure: { unsure: true },
    });
    // Antes: "dismiss" (só na tela), com a Falta talvez no banco.
    expect(markTapAction(row(s, ana), "present")).toBe("send");
    expect(run(s, { type: "dismissFailure", studentId: ana.studentId })).toBe(s);
    // Hugo: a inclusão sem resposta pode estar no banco; "Remover avulso" vai ao banco.
    expect(isUnsure(row(s, hugo))).toBe(false);
    expect(row(s, hugo)).toMatchObject({ sync: "failed", shown: null, failure: { unsure: true } });
    expect(removeDropInAction(row(s, hugo))).toBe("send");
    expect(run(s, { type: "discardRow", studentId: hugo.studentId })).toBe(s);
  });

  it("avulso incluído de novo depois de uma remoção confirmada: o retrato de antes da remoção não passa por cima (ROLL3-04)", () => {
    const candidate = {
      id: gil.studentId,
      fullName: gil.fullName,
      registrationNumber: gil.registrationNumber,
      minor: false,
    };
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: gil.studentId, status: null }] },
      {
        type: "resolve",
        entries: [entry(gil, null, 1)],
        result: { ok: true, saved: 1, at: T + 3_000 },
      },
      { type: "addDropIn", request: 2, student: candidate },
      { type: "resolve", entries: [entry(gil, "present", 2)], result: fail(NETWORK_ERROR) },
      // Voltar do navegador: o retrato do cache é de antes da remoção (Gil presente).
      { type: "restore", groups, renderedAt: T },
    );
    // Antes: a falha sumia e a tela mostrava Presente, sem nada no banco.
    expect(row(s, gil)).toMatchObject({ sync: "failed", shown: null, saved: null });
  });
});

describe("linha que o retrato não traz (achado do teste de modelo, mesma causa da ROLL3-05)", () => {
  const T = Date.parse("2026-12-18T21:00:00Z");
  const bia = student("Bia", "excused", { studentStatus: "active", archived: true });
  const withBia = { main: [], onLeave: [], dropIns: [], others: [bia] };
  const withoutBia = { main: [], onLeave: [], dropIns: [], others: [] };

  it("o retrato mais novo sem o aluno diz que o banco não tem marcação dele: a recusa não vira 'Salvo'", () => {
    let s = initRollState(withBia, { renderedAt: T });
    s = run(
      s,
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status: "excused" }] },
      // Outro aparelho apagou a marcação; o retrato novo não traz Bia (arquivada, sem marcação).
      { type: "rebase", groups: withoutBia, renderedAt: T + 5_000 },
    );
    // A escolha continua a caminho, mas o banco não tem mais a Justificada.
    expect(row(s, bia)).toMatchObject({ sync: "pending", shown: "excused", saved: null });
    s = run(s, {
      type: "resolve",
      entries: [entry(bia, "excused", 1)],
      result: refused("student_not_eligible", "Este aluno não pode."),
    });
    // Antes: "o banco já tem esta marcação" (o saved velho) → linha parada em Justificada, sem
    // falha, com nada no banco.
    expect(row(s, bia)).toMatchObject({
      sync: "failed",
      shown: null,
      failure: { status: "excused", unsure: false },
    });
  });

  it("gravação confirmada depois do retrato continua valendo (o retrato é mais velho que ela)", () => {
    const gil = student("Gil", null, { mark: { status: "present", dropIn: true } });
    let s = run(
      initRollState({ main: [], onLeave: [], dropIns: [], others: [] }, { renderedAt: T }),
      {
        type: "addDropIn",
        request: 1,
        student: {
          id: gil.studentId,
          fullName: "Gil",
          registrationNumber: gil.registrationNumber,
          minor: false,
        },
      },
      {
        type: "resolve",
        entries: [entry(gil, "present", 1)],
        result: { ok: true, saved: 1, at: T + 3_000 },
      },
    );
    s = run(s, {
      type: "rebase",
      groups: { main: [], onLeave: [], dropIns: [], others: [] },
      renderedAt: T + 1_000,
    });
    expect(row(s, gil)).toMatchObject({ saved: "present", shown: "present" });
  });
});

describe("avulso removido não volta com um retrato mais velho que a remoção (roll-ROLL2-02)", () => {
  const T = Date.parse("2026-12-18T21:00:00Z");
  const ana = student("Ana");
  const gil = student("Gil", null, { mark: { status: "present", dropIn: true } });
  const groups = { main: [ana], onLeave: [], dropIns: [gil], others: [] };
  const withoutGil = { main: [ana], onLeave: [], dropIns: [], others: [] };

  /** "Remover avulso" confirmado às T + 3 s. */
  function removed(): RollState {
    return run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: gil.studentId, status: null }] },
      {
        type: "resolve",
        entries: [entry(gil, null, 1)],
        result: { ok: true, saved: 1, at: T + 3_000 },
      },
    );
  }

  it("o retrato de antes da remoção (cache de voltar/avançar) não traz o avulso de volta", () => {
    const s = removed();
    expect(s.rows[gil.studentId]).toBeUndefined();
    expect(s.removedAt).toEqual({ [gil.studentId]: T + 3_000 });
    for (const type of ["rebase", "restore"] as const) {
      const back = run(s, { type, groups, renderedAt: T });
      expect(back.rows[gil.studentId]).toBeUndefined();
      expect(back.order.dropIns).toEqual([]);
      expect(rollCounts(back).present).toBe(0);
      expect(back.removedAt).toEqual({ [gil.studentId]: T + 3_000 });
    }
  });

  it("um retrato feito depois da remoção manda, e a remoção deixa de ficar guardada", () => {
    const s = run(removed(), { type: "rebase", groups: withoutGil, renderedAt: T + 4_000 });
    expect(s.removedAt).toEqual({});
    // Incluído de novo em outro aparelho, depois: o retrato mais novo o traz.
    const again = run(s, { type: "rebase", groups, renderedAt: T + 9_000 });
    expect(again.rows[gil.studentId]).toMatchObject({ group: "dropIns", saved: "present" });
  });

  it("incluído de novo nesta aba: a remoção antiga não vale mais para ele", () => {
    const s = run(removed(), {
      type: "addDropIn",
      request: 2,
      student: {
        id: gil.studentId,
        fullName: gil.fullName,
        registrationNumber: gil.registrationNumber,
        minor: false,
      },
    });
    expect(s.removedAt).toEqual({});
    const back = run(s, { type: "restore", groups, renderedAt: T });
    expect(back.rows[gil.studentId]).toMatchObject({ shown: "present", sync: "pending" });
  });

  it("incluído de novo e recusado pelo banco: ao sair da tela, a remoção volta a valer", () => {
    const s = run(
      removed(),
      {
        type: "addDropIn",
        request: 2,
        student: {
          id: gil.studentId,
          fullName: gil.fullName,
          registrationNumber: gil.registrationNumber,
          minor: false,
        },
      },
      {
        type: "resolve",
        entries: [entry(gil, "present", 2)],
        result: refused("student_not_eligible"),
      },
      { type: "discardRow", studentId: gil.studentId },
    );
    expect(s.rows[gil.studentId]).toBeUndefined();
    expect(s.removedAt).toEqual({ [gil.studentId]: T + 3_000 });
    expect(run(s, { type: "restore", groups, renderedAt: T }).rows[gil.studentId]).toBeUndefined();
  });

  it("o retrato de antes da remoção já o traz na turma (matriculado em outro aparelho): fica na lista, sem a marcação", () => {
    for (const enrolled of [
      { main: [ana, gil], onLeave: [], dropIns: [], others: [] },
      { main: [ana], onLeave: [gil], dropIns: [], others: [] },
    ]) {
      const back = run(removed(), {
        type: "restore",
        groups: enrolled,
        renderedAt: T + 1_000,
      });
      expect(row(back, gil)).toMatchObject({ saved: null, shown: null, sync: "idle" });
      expect(hasAnyMark(back)).toBe(false);
      // Marcado de novo depois: o retrato mais novo manda.
      const newer = run(back, { type: "rebase", groups: enrolled, renderedAt: T + 9_000 });
      expect(row(newer, gil)).toMatchObject({ saved: "present", shown: "present" });
    }
  });
});

describe("grupo Afastados com marcação que não foi salva (roll-ROLL2-04)", () => {
  it("o título do grupo recolhido diz quantas marcações não foram salvas", () => {
    const davi = student("Davi", null, { studentStatus: "on_leave" });
    const eva = student("Eva", null, { studentStatus: "on_leave" });
    const s = run(
      initRollState({ main: [student("Ana")], onLeave: [davi, eva], dropIns: [], others: [] }),
      {
        type: "request",
        request: 1,
        entries: [
          { studentId: davi.studentId, status: "absent" },
          { studentId: eva.studentId, status: "absent" },
        ],
      },
      {
        type: "resolve",
        entries: [entry(davi, "absent", 1), entry(eva, "absent", 1)],
        result: fail(NETWORK_ERROR),
      },
    );
    expect(groupFailedCount(s, "onLeave")).toBe(2);
    expect(groupFailedCount(s, "main")).toBe(0);
    // "a conferir" vale para a recusada e para a sem confirmação, sem afirmar o que não se sabe
    // (roll-ROLL3-07, ux-UX3-03); a linha diz qual é qual.
    expect(unsavedCountText(2)).toBe("2 marcações a conferir");
    expect(unsavedCountText(1)).toBe("1 marcação a conferir");
  });
});

describe("desfazer marcações (chamada feita na aula errada)", () => {
  const T = Date.parse("2026-12-18T21:00:00Z");
  const ana = student("Ana", "present");
  const bia = student("Bia");
  const caio = student("Caio", "absent");
  const davi = student("Davi", "excused", { studentStatus: "on_leave" });
  const gil = student("Gil", null, { mark: { status: "present", dropIn: true } });
  const hugo = student("Hugo", "absent", { studentStatus: "cancelled" });
  const groups = { main: [ana, bia, caio], onLeave: [davi], dropIns: [gil], others: [hugo] };
  const marked = [ana, caio, davi, gil, hugo];
  const base = initRollState(groups, { renderedAt: T });

  /** O que a tela faz depois de "Confirmar e desfazer". */
  const undo = (state: RollState, request: number): RollEvent => ({
    type: "request",
    request,
    entries: clearableRows(state).map(({ studentId }) => ({ studentId, status: null })),
  });
  const cleared = (students: RollStudent[], request: number, at = T + 3_000): RollEvent => ({
    type: "resolve",
    entries: students.map((s) => entry(s, null, request)),
    result: { ok: true, saved: students.length, at },
  });

  it("apaga todos os grupos, na ordem da tela, e deixa quem não tem marcação", () => {
    expect(clearableRows(base).map((r) => r.fullName)).toEqual([
      "Ana",
      "Caio",
      "Davi",
      "Gil",
      "Hugo",
    ]);
  });

  it("confirmado: ninguém tem marcação, e a aula já pode ser cancelada sem recarregar a página", () => {
    const sent = run(base, undo(base, 1));
    expect(clearStatus(sent)).toEqual({ kind: "pending", text: "Desfazendo as marcações…" });
    // Já está sendo desfeita: não vai de novo, e cancelar ainda espera o banco confirmar.
    expect(clearableRows(sent)).toEqual([]);
    expect(hasAnyMark(sent)).toBe(true);

    const done = run(sent, cleared(marked, 1));
    expect(hasAnyMark(done)).toBe(false);
    expect(clearableRows(done)).toEqual([]);
    expect(clearStatus(done)).toEqual({ kind: "done", text: "Marcações desfeitas." });
    expect(rollCounts(done)).toEqual({ present: 0, absent: 0, excused: 0, unmarked: 3 });
    expect(run(done, { type: "announce" }).announcement.text).toBe("5 marcações desfeitas.");
  });

  it("quem é da turma continua na lista; o avulso e quem já tinha saído saem dela", () => {
    const done = run(base, undo(base, 1), cleared(marked, 1));
    expect(groupRows(done, "main").map((r) => r.fullName)).toEqual(["Ana", "Bia", "Caio"]);
    expect(groupRows(done, "onLeave").map((r) => r.fullName)).toEqual(["Davi"]);
    // O banco não aceita marcação nova do Hugo (cancelado): a linha dele não teria o que fazer aqui.
    expect(groupRows(done, "dropIns")).toEqual([]);
    expect(groupRows(done, "others")).toEqual([]);
    expect(done.rows[hugo.studentId]).toBeUndefined();
  });

  it("um retrato mais velho que o desfazer não traz de volta quem saiu; o mais novo manda", () => {
    const done = run(base, undo(base, 1), cleared(marked, 1));
    for (const type of ["rebase", "restore"] as const) {
      const back = run(done, { type, groups, renderedAt: T });
      expect(hasAnyMark(back)).toBe(false);
      expect(groupRows(back, "others")).toEqual([]);
      expect(groupRows(back, "dropIns")).toEqual([]);
    }
    // Marcado de novo em outro aparelho, depois: o retrato mais novo traz os dois.
    const newer = run(done, { type: "rebase", groups, renderedAt: T + 9_000 });
    expect(groupRows(newer, "others").map((r) => r.fullName)).toEqual(["Hugo"]);
    expect(groupRows(newer, "dropIns").map((r) => r.fullName)).toEqual(["Gil"]);
  });

  it("sem conexão: as marcações voltam à tela, e a pessoa vê o que falta desfazer", () => {
    const s = run(base, undo(base, 1), {
      type: "resolve",
      entries: marked.map((student) => entry(student, null, 1)),
      result: fail(NETWORK_ERROR),
    });
    expect(clearStatus(s)).toEqual({
      kind: "failed",
      text: "Não deu para desfazer tudo. O aviso acima da lista diz o que falta.",
    });
    expect(failureSummary(s)).toMatchObject({ count: 5, retriable: 5 });
    expect(clearableRows(s)).toHaveLength(5);
    // "Tentar todas" apaga de novo, e não marca ninguém.
    expect(retryEntries(s).every((e) => e.status === null)).toBe(true);
  });

  it("a falha diz o que a pessoa pediu: remover o avulso ou desfazer a marcação", () => {
    const s = run(base, undo(base, 1), {
      type: "resolve",
      entries: marked.map((student) => entry(student, null, 1)),
      result: fail(NETWORK_ERROR),
    });
    const title = (who: RollStudent) => failureTitle(row(s, who).failure!, row(s, who).group);
    expect(title(ana)).toBe("Sem confirmação: Desfazer marcação.");
    expect(title(hugo)).toBe("Sem confirmação: Desfazer marcação.");
    expect(title(gil)).toBe("Sem confirmação: Remover avulso.");
    expect(failureLabel("absent", "main")).toBe("Falta");
  });

  it("Tentar de novo num desfazer é um pedido novo (sem seq); no avulso e numa marcação, o mesmo seq", () => {
    // Com o mesmo seq, o banco ignoraria o pedido se o primeiro tivesse chegado e a chamada fosse
    // fechada depois: a falta do fechamento ficaria, e a tela diria que ela saiu.
    const failed = run(base, undo(base, 1), {
      type: "resolve",
      entries: marked.map((student, i) => ({ ...entry(student, null, 1), seq: 40 + i })),
      result: fail(NETWORK_ERROR),
    });
    expect(retryEntries(failed)).toEqual([
      { studentId: ana.studentId, status: null },
      { studentId: caio.studentId, status: null },
      { studentId: davi.studentId, status: null },
      { studentId: gil.studentId, status: null, seq: 43 },
      { studentId: hugo.studentId, status: null },
    ]);
    const tapped = run(
      base,
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [{ ...entry(bia, "present", 1), seq: 40 }],
        result: fail(NETWORK_ERROR),
      },
    );
    expect(retryEntries(tapped)).toEqual([
      { studentId: bia.studentId, status: "present", seq: 40 },
    ]);
  });

  it("marcação a caminho também é desfeita: a mais nova da aba vale", () => {
    const s = run(base, {
      type: "request",
      request: 1,
      entries: [{ studentId: bia.studentId, status: "present" }],
    });
    expect(clearableRows(s).map((r) => r.fullName)).toContain("Bia");
  });

  it("falha recusada, sem nada gravado, só sai da tela; a sem confirmação vai ao banco", () => {
    const alone = initRollState({ main: [ana, bia], onLeave: [], dropIns: [], others: [] });
    const tap = (request: number): RollEvent => ({
      type: "request",
      request,
      entries: [{ studentId: bia.studentId, status: "absent" }],
    });
    const no = run(alone, tap(1), {
      type: "resolve",
      entries: [entry(bia, "absent", 1)],
      result: refused("student_not_eligible"),
    });
    expect(refusedUnmarkedRows(no).map((r) => r.fullName)).toEqual(["Bia"]);
    expect(clearableRows(no).map((r) => r.fullName)).toEqual(["Ana"]);

    const unsure = run(alone, tap(1), {
      type: "resolve",
      entries: [entry(bia, "absent", 1)],
      result: fail(NETWORK_ERROR),
    });
    expect(refusedUnmarkedRows(unsure)).toEqual([]);
    expect(clearableRows(unsure).map((r) => r.fullName)).toEqual(["Ana", "Bia"]);
  });

  it("aluno inativo com a remoção já gravada: a marcação antiga não volta como salva", () => {
    // A página recarregou com a remoção no servidor: o retrato ainda traz a falta do Hugo, e a
    // marcação guardada na aba sai de novo. O banco só recusa por "inativo" quem não tem marcação.
    const s = run(
      base,
      { type: "request", request: 2, entries: [{ studentId: hugo.studentId, status: "absent" }] },
      {
        type: "resolve",
        entries: [entry(hugo, "absent", 2)],
        result: refused("student_not_eligible"),
      },
    );
    expect(row(s, hugo)).toMatchObject({ saved: null, shown: null, sync: "failed" });
    expect(row(s, hugo).failure).toMatchObject({ status: "absent", unsure: false });
    // Outra recusa não diz o que o banco tem: a marcação da tela continua.
    const closed = run(
      base,
      { type: "request", request: 2, entries: [{ studentId: hugo.studentId, status: "present" }] },
      { type: "resolve", entries: [entry(hugo, "present", 2)], result: refused() },
    );
    expect(row(closed, hugo)).toMatchObject({ saved: "absent", shown: "absent", sync: "failed" });
  });

  it("marcar de novo depois de desfazer tira o 'Marcações desfeitas.' da tela", () => {
    const done = run(base, undo(base, 1), cleared(marked, 1));
    const again = run(done, {
      type: "request",
      request: 2,
      entries: [{ studentId: bia.studentId, status: "present" }],
    });
    expect(clearStatus(again)).toBeNull();
    expect(hasAnyMark(again)).toBe(true);
  });

  it("tocar de novo na mesma marcação continua sem desmarcar", () => {
    expect(markTapAction(row(base, ana), "present")).toBe("none");
  });

  it("a confirmação diz quantas marcações vão ser apagadas", () => {
    expect(clearMarksText(1)).toBe("A marcação desta aula vai ser apagada.");
    expect(clearMarksText(12)).toBe("As 12 marcações desta aula vão ser apagadas.");
  });
});
