import { describe, expect, it, vi } from "vitest";

import {
  announcementText,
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
  initRollState,
  isAcademyPath,
  isEntryFailure,
  isNoop,
  isUnsure,
  hasLiveHung,
  leaveWarningCounts,
  mainFailedCount,
  mainSaveCounts,
  markAllDoneText,
  type MarkEntry,
  markTapAction,
  HUNG_ERROR,
  needsTabClock,
  NETWORK_ERROR,
  type OutboxEntry,
  refusedUnmarkedRows,
  retryEntries,
  retryEntry,
  type RollEntry,
  type RollEvent,
  rollCounts,
  rollReducer,
  type RollState,
  removeDropInAction,
  rollHasHung,
  rollSync,
  rowsToResend,
  someMainMarked,
  type SendTiming,
  takeBatch,
  unmarkedMainIds,
  unsavedCountText,
  unsavedLeaveMessage,
  unsavedText,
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

describe("createRollSender: tempo-limite de cada requisição (roll-R2, roll-ROLL2-01, roll-ROLL2-03)", () => {
  const ana = student("Ana");
  const bia = student("Bia");

  /** Envio falso: cada chamada fica no ar até o teste responder. */
  function heldSend() {
    const calls: { entries: MarkEntry[]; respond: (r: RecordAttendanceResult) => void }[] = [];
    const send = (entries: MarkEntry[]) =>
      new Promise<RecordAttendanceResult>((resolve) => {
        calls.push({ entries, respond: resolve });
      });
    return { calls, send };
  }

  type Report = { ids: string[]; result: RecordAttendanceResult; timing: SendTiming };
  function reports() {
    const list: Report[] = [];
    const onResult = (batch: OutboxEntry[], result: RecordAttendanceResult, timing: SendTiming) =>
      list.push({ ids: batch.map((e) => e.studentId), result, timing });
    return { list, onResult };
  }

  it("a requisição pendurada é avisada no tempo-limite, continua no ar, e a fila segue sem esperar por ela (o seq da aba decide no banco)", async () => {
    vi.useFakeTimers();
    try {
      const { calls, send } = heldSend();
      const { list, onResult } = reports();
      const sender = createRollSender(send, onResult, 300, 64, 1_000);
      void sender.push([{ ...entry(ana, "absent", 1), seq: 11 }]);
      void sender.push([{ ...entry(bia, "present", 2), seq: 12 }]);
      await vi.advanceTimersByTimeAsync(999);
      expect(list).toEqual([]);
      // Uma por vez enquanto a primeira responde dentro do tempo-limite.
      expect(calls).toHaveLength(1);
      // Cada marcação vai com o seq dela.
      expect(calls[0]!.entries).toEqual([{ studentId: ana.studentId, status: "absent", seq: 11 }]);

      await vi.advanceTimersByTimeAsync(1);
      expect(list).toEqual([
        { ids: [ana.studentId], result: { ok: false, error: NETWORK_ERROR }, timing: "hang" },
      ]);
      expect(isEntryFailure(list[0]!.result)).toBe(false);
      // Antes: a fila esperava a pendurada, e Bia ficava parada atrás dela (por minutos, com a
      // conexão presa). Agora Bia sai na hora: se a de Ana chegar depois, o banco a ignora.
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((c) => c.entries.map((e) => e.studentId))).toEqual([
        [ana.studentId],
        [bia.studentId],
      ]);
      calls[1]!.respond({ ok: true, saved: 1, at: 60 });
      await vi.advanceTimersByTimeAsync(0);
      expect(list[1]).toEqual({
        ids: [bia.studentId],
        result: { ok: true, saved: 1, at: 60 },
        timing: "answer",
      });

      // A fila está vazia, mas a pendurada ainda está no ar: idle espera por ela.
      let idle = false;
      void sender.idle().then(() => {
        idle = true;
      });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(idle).toBe(false);
      // A de Ana termina: o resultado tardio chega, e só então a fila fica parada.
      calls[0]!.respond({ ok: true, saved: 0, at: 70 });
      await vi.advanceTimersByTimeAsync(0);
      expect(idle).toBe(true);
      expect(list.map((r) => [r.ids[0], r.timing])).toEqual([
        [ana.studentId, "hang"],
        [bia.studentId, "answer"],
        [ana.studentId, "late"],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("com várias penduradas, cada marcação seguinte sai (nenhuma estoura o tempo-limite sem ter saído do navegador)", async () => {
    vi.useFakeTimers();
    try {
      const { calls, send } = heldSend();
      const { list, onResult } = reports();
      const sender = createRollSender(send, onResult, 300, 64, 1_000);
      void sender.push([entry(ana, "absent", 1)]);
      await vi.advanceTimersByTimeAsync(100);
      void sender.push([entry(bia, "present", 2)]);
      await vi.advanceTimersByTimeAsync(900);
      // Ana pendurou; Bia sai na hora, com o relógio dela começando agora.
      expect(calls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(999);
      expect(list.map((r) => [r.ids[0], r.timing])).toEqual([[ana.studentId, "hang"]]);
      await vi.advanceTimersByTimeAsync(1);
      expect(list.map((r) => [r.ids[0], r.timing])).toEqual([
        [ana.studentId, "hang"],
        [bia.studentId, "hang"],
      ]);
      // Os resultados tardios chegam fora de ordem, e cada um é avisado.
      calls[1]!.respond({ ok: true, saved: 1, at: 20 });
      calls[0]!.respond({ ok: true, saved: 1, at: 10 });
      await sender.idle();
      expect(list.map((r) => [r.ids[0], r.timing, r.result.ok])).toEqual([
        [ana.studentId, "hang", false],
        [bia.studentId, "hang", false],
        [bia.studentId, "late", true],
        [ana.studentId, "late", true],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("resultado tardio recusado por UM aluno de um envio de vários: as partes saem, e cada uma diz o seu", async () => {
    vi.useFakeTimers();
    try {
      const { calls, send } = heldSend();
      const { list, onResult } = reports();
      const sender = createRollSender(send, onResult, 300, 64, 1_000);
      void sender.push([entry(ana, "present", 1), entry(bia, "present", 1)]);
      await vi.advanceTimersByTimeAsync(1_000);
      calls[0]!.respond({ ok: false, error: "Recusado.", code: "student_not_eligible" });
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((c) => c.entries.length)).toEqual([2, 1]);
      calls[1]!.respond({ ok: true, saved: 1, at: 5 });
      await vi.advanceTimersByTimeAsync(0);
      calls[2]!.respond({ ok: false, error: "Recusado.", code: "student_not_eligible" });
      await sender.idle();
      expect(list.map((r) => [r.ids.length, r.timing, r.result.ok])).toEqual([
        [2, "hang", false],
        [2, "late", false],
        [1, "answer", true],
        [1, "answer", false],
      ]);
    } finally {
      vi.useRealTimers();
    }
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
    const none = { failed: 0, changed: 0, waiting: 0 };
    expect(markAllDoneText(none)).toBe("Todos da lista têm marcação.");
    expect(markAllDoneText({ ...none, failed: 1 })).toBe(
      "Resta salvar 1 marcação: toque em Tentar de novo.",
    );
    expect(markAllDoneText({ failed: 3, changed: 1, waiting: 2 })).toBe(
      "Restam 3 marcações para salvar: toque em Tentar todas.",
    );
    // Só alunos que outra pessoa mudou: não há "Tentar todas" na tela, a pessoa confere um por um.
    expect(markAllDoneText({ ...none, changed: 1 })).toBe("Resta conferir 1 aluno na lista.");
    expect(markAllDoneText({ ...none, changed: 2 })).toBe(
      "Restam 2 alunos para conferir na lista.",
    );
    for (const n of [1, 3])
      for (const key of ["failed", "changed", "waiting"] as const)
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
    expect(mainSaveCounts(pending)).toEqual({ failed: 0, changed: 0, waiting: 2 });
    expect(markAllDoneText(mainSaveCounts(pending))).toBe("2 marcações ainda estão sendo salvas.");
    // A requisição passou do tempo-limite e continua no ar: ainda está sendo salva (sem "Tentar
    // de novo", que só a poria na fila atrás dela).
    const hung = run(pending, {
      type: "hang",
      entries: [entry(ana, "present", 1), entry(caio, "present", 1)],
    });
    expect(mainSaveCounts(hung)).toEqual({ failed: 0, changed: 0, waiting: 2 });
    expect(markAllDoneText({ failed: 0, changed: 0, waiting: 1 })).toBe(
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
    const failures = (count: number, retriable: number, changed: number) => ({
      text,
      count,
      retriable,
      changed,
    });
    const one = `${text} Para salvá-la, toque em Tentar de novo na lista.`;
    expect(closeFailureText(failures(1, 1, 0))).toBe(one);
    expect(closeFailureText(failures(1, 0, 1))).toBe(one);
    expect(closeFailureText(failures(3, 3, 0))).toBe(
      `${text} Para salvá-las, toque em Tentar todas, acima da lista.`,
    );
    // Aluno que outra pessoa mudou: "Tentar todas" não o leva.
    expect(closeFailureText(failures(3, 2, 1))).toBe(`${text} Confira na lista antes de fechar.`);
    expect(closeFailureText(failures(2, 0, 2))).toBe(`${text} Confira na lista antes de fechar.`);
    // Só requisição ainda no ar: não há botão a tocar.
    expect(closeFailureText(failures(1, 0, 0))).toBe(text);
  });
});

describe("a trava do envio sozinho: o que a leitura diz do aluno de uma marcação parada (D-S16-3)", () => {
  const T = Date.parse("2027-02-19T22:00:00Z");
  const ana = student("Ana");
  const bia = student("Bia");
  const davi = student("Davi", null, { studentStatus: "on_leave" });
  type Marks = Partial<Record<string, AttendanceStatus>>;
  /** O retrato com as marcações dadas (por nome); os outros, sem marcação. */
  const groups = (marks: Marks = {}) => {
    const at = (s: RollStudent) => {
      const status = marks[s.fullName];
      return { ...s, mark: status ? { status, dropIn: false } : null };
    };
    return { main: [at(ana), at(bia)], onLeave: [at(davi)], dropIns: [], others: [] };
  };
  const tapped = (over: Partial<MarkTap> = {}): MarkTap => ({ before: null, mine: [], ...over });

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
    expect(failureReason(row(s, ana).failure!)).toBe(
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
    expect(needsTabClock(parked(ana, "absent"))).toBe(false);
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

  it("chamada fechada: nada sai sozinho, e a falta que nasceu do fechamento não conta como mudança de outra pessoa", () => {
    const s = run(parked(ana, "present"), read({ Ana: "absent", Bia: "absent" }, { closed: true }));
    expect(row(s, ana)).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    expect(names(s)).toEqual([]);
    expect(failureReason(row(s, ana).failure!)).toBe(
      "A chamada foi fechada antes, e quem estava sem marcação levou falta. Para trocar, tente de novo.",
    );
    expect(retryEntries(s)).toEqual([{ studentId: ana.studentId, status: "present" }]);
    // Ninguém mudou, e a chamada está fechada: também espera a pessoa.
    const same = run(parked(davi, "present"), read({}, { closed: true }));
    expect(row(same, davi).failure!.system).toBe("same");
    expect(names(same)).toEqual([]);
  });

  it("a falta não é do fechamento: já estava lá com a chamada aberta, é de um afastado, ou o aluno tinha marcação", () => {
    const system = (state: RollState, s: RollStudent) => row(state, s).failure!.system;
    const seen = run(
      parked(ana, "present"),
      read({ Ana: "absent" }),
      read({ Ana: "absent" }, { closed: true }),
    );
    expect(system(seen, ana)).toBe("changed");
    const onLeave = run(parked(davi, "present"), read({ Davi: "absent" }, { closed: true }));
    expect(system(onLeave, davi)).toBe("changed");
    const marked = parked(ana, "excused", tapped({ before: "present" }), {
      marks: { Ana: "present" },
    });
    expect(system(run(marked, read({ Ana: "absent" }, { closed: true })), ana)).toBe("changed");
    // Desfeita antes de fechar: o aluno estava sem marcação, e a falta é do fechamento.
    const undone = parked(ana, null, tapped({ before: "present" }), { marks: { Ana: "present" } });
    expect(system(run(undone, read({ Ana: "absent" }, { closed: true })), ana)).toBe("closed");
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
    expect(failureReason(row(s, ana).failure!)).toBe(
      "Este aluno mudou no sistema nesse meio-tempo. Se a sua marcação é a certa, toque em Tentar de novo.",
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
      sharedMessage: NETWORK_ERROR,
      signIn: false,
    });
    expect(mainSaveCounts(s)).toEqual({ failed: 1, changed: 1, waiting: 0 });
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
});

describe("requisição que passou do tempo-limite e continua no ar: hang e late (roll-ROLL2-01)", () => {
  // Antes: o tempo-limite só parava de esperar. A requisição continuava viva, mas a dúvida
  // acabava com um retrato novo ou com o sucesso de uma marcação mais nova; a gravação tardia
  // chegava ao banco depois, e a tela ficava com Presente e o banco com Falta, sem aviso.
  const T = Date.parse("2026-12-18T21:00:00Z");
  const ana = student("Ana", "present");
  const bia = student("Bia");
  const groups = { main: [ana, bia], onLeave: [], dropIns: [], others: [] };
  const withMark = (status: AttendanceStatus | null) => ({
    ...groups,
    main: [{ ...ana, mark: status ? { status, dropIn: false } : null }, bia],
  });

  /** Ana tinha Presente; a Falta passou do tempo-limite e continua no ar. */
  function hungAbsent(): RollState {
    return run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "hang", entries: [entry(ana, "absent", 1)] },
    );
  }

  it("no tempo-limite, a linha mostra a falha sem confirmação, e a requisição fica contada como no ar", () => {
    const s = hungAbsent();
    expect(row(s, ana)).toMatchObject({
      shown: "present",
      saved: "present",
      sync: "failed",
      // O motivo diz o que acontece com as marcações seguintes (esperam na fila) e com a página
      // recarregada (ux-UX3-01), e não "confira a conexão e tente de novo".
      failure: { status: "absent", message: HUNG_ERROR, unsure: true },
      hung: 1,
      unsureAfter: null,
    });
    expect(isUnsure(row(s, ana))).toBe(true);
    expect(failureTitle(row(s, ana).failure!)).toBe("Sem confirmação: Falta.");
    expect(s.unannounced).toMatchObject({ failed: [], unsure: ["Ana"] });
    // "Tentar de novo" só poria a mesma marcação na fila atrás dela: fica de fora até ela terminar.
    expect(retryEntries(s)).toEqual([]);
    expect(rollHasHung(s)).toBe(true);
  });

  it("com a requisição no ar, nenhum retrato encerra a dúvida: tocar no Presente mostrado manda de novo, e desistir não vale", () => {
    for (const type of ["rebase", "restore"] as const) {
      // Retrato feito DEPOIS do tempo-limite, com a Falta ainda no ar (o banco ainda tem Presente).
      const s = run(hungAbsent(), { type, groups: withMark("present"), renderedAt: T + 30_000 });
      const r = row(s, ana);
      expect(r).toMatchObject({ sync: "failed", hung: 1, failure: { status: "absent" } });
      expect(isUnsure(r)).toBe(true);
      expect(markTapAction(r, "present")).toBe("send");
      expect(run(s, { type: "dismissFailure", studentId: ana.studentId })).toBe(s);
    }
  });

  it("o resultado tardio vale: a Falta gravada vira Salvo, com o instante da gravação", () => {
    const s = run(hungAbsent(), {
      type: "late",
      entries: [entry(ana, "absent", 1)],
      result: { ok: true, saved: 1, at: T + 40_000 },
    });
    expect(row(s, ana)).toMatchObject({
      saved: "absent",
      shown: "absent",
      sync: "saved",
      failure: null,
      hung: 0,
      unsureAfter: null,
      confirmedAt: T + 40_000,
    });
    expect(s.serverTime).toBe(T + 40_000);
    expect(s.unannounced.saved).toBe(1);
  });

  it("tocou no Presente com a Falta no ar: o Presente espera na fila; a Falta tardia só atualiza o banco, e a linha continua a caminho", () => {
    const s = run(
      hungAbsent(),
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      {
        type: "late",
        entries: [entry(ana, "absent", 1)],
        result: { ok: true, saved: 1, at: T + 40_000 },
      },
    );
    expect(row(s, ana)).toMatchObject({
      saved: "absent",
      shown: "present",
      sync: "pending",
      hung: 0,
      failure: null,
    });
    const after = run(s, {
      type: "resolve",
      entries: [entry(ana, "present", 2)],
      result: { ok: true, saved: 1, at: T + 41_000 },
    });
    expect(row(after, ana)).toMatchObject({ saved: "present", shown: "present", sync: "saved" });
  });

  it("resposta antiga que chega depois de uma escolha mais nova já confirmada: não muda a tela nem o que a linha sabe do banco (o seq da aba)", async () => {
    // A fila segue sem esperar a pendurada: o Presente sai e é confirmado com a Falta ainda no ar.
    const s = run(
      hungAbsent(),
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "present" }] },
      {
        type: "resolve",
        entries: [entry(ana, "present", 2)],
        result: { ok: true, saved: 1, at: T + 30_000 },
      },
    );
    // A Falta continua no ar (`hung`), mas o banco ignora a marcação mais velha da aba: ela não
    // muda mais nada, e a linha não fica em dúvida nem trava fechar ou incluir avulso.
    expect(row(s, ana)).toMatchObject({
      saved: "present",
      shown: "present",
      sync: "saved",
      hung: 1,
    });
    expect(hasLiveHung(row(s, ana))).toBe(false);
    expect(isUnsure(row(s, ana))).toBe(false);
    expect(rollHasHung(s)).toBe(false);
    // A Falta chega por último ao servidor (ignorada) e responde: antes, a linha voltava para a
    // Falta ("Substituída") com o Presente no banco.
    for (const result of [
      { ok: true as const, saved: 0, at: T + 40_000 },
      fail(NETWORK_ERROR),
      refused("correction_window_expired", "Prazo encerrado."),
    ]) {
      const late = run(s, { type: "late", entries: [entry(ana, "absent", 1)], result });
      expect(row(late, ana)).toMatchObject({
        saved: "present",
        shown: "present",
        sync: "saved",
        failure: null,
        hung: 0,
        hungMax: 0,
        unsureAfter: null,
        confirmed: 2,
        confirmedAt: T + 30_000,
      });
      expect(isUnsure(row(late, ana))).toBe(false);
      expect(retryEntries(late)).toEqual([]);
    }
  });

  it("resposta antiga sem resposta depois de uma confirmação mais nova não deixa a linha em dúvida; a resposta da mais nova sem resposta deixa", () => {
    const base = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "excused" }] },
    );
    const newerFirst = run(
      base,
      { type: "resolve", entries: [entry(ana, "excused", 2)], result: { ok: true, saved: 1 } },
      { type: "resolve", entries: [entry(ana, "absent", 1)], result: fail(NETWORK_ERROR) },
    );
    expect(row(newerFirst, ana)).toMatchObject({
      shown: "excused",
      saved: "excused",
      sync: "saved",
    });
    expect(isUnsure(row(newerFirst, ana))).toBe(false);
    // Ao contrário: a mais velha sem resposta, e depois a mais nova confirmada, encerra a dúvida.
    const olderFirst = run(base, {
      type: "resolve",
      entries: [entry(ana, "absent", 1)],
      result: fail(NETWORK_ERROR),
    });
    expect(isUnsure(row(olderFirst, ana))).toBe(true);
    const confirmed = run(olderFirst, {
      type: "resolve",
      entries: [entry(ana, "excused", 2)],
      result: { ok: true, saved: 1 },
    });
    expect(row(confirmed, ana)).toMatchObject({ unsureAfter: null, unsureReq: 0, sync: "saved" });
  });

  it("escolha mais nova recusada com a mais velha ainda no ar, que depois grava: a linha mostra o que o banco tem, e a falha continua oferecendo a escolha mais nova", () => {
    const s = run(
      hungAbsent(),
      { type: "request", request: 2, entries: [{ studentId: ana.studentId, status: "excused" }] },
      {
        type: "resolve",
        entries: [entry(ana, "excused", 2)],
        result: refused("correction_window_expired", "Prazo encerrado."),
      },
    );
    // A Falta ainda pode gravar: a recusa da Justificada aparece, sem desistência nem "Tentar de novo".
    expect(row(s, ana)).toMatchObject({
      sync: "failed",
      shown: "present",
      failure: { status: "excused" },
    });
    expect(markTapAction(row(s, ana), "present")).toBe("send");
    expect(retryEntries(s)).toEqual([]);
    const late = run(s, {
      type: "late",
      entries: [entry(ana, "absent", 1)],
      result: { ok: true, saved: 1, at: T + 40_000 },
    });
    expect(row(late, ana)).toMatchObject({
      saved: "absent",
      shown: "absent",
      sync: "failed",
      failure: { status: "excused" },
      hung: 0,
    });
    expect(retryEntries(late)).toEqual([{ studentId: ana.studentId, status: "excused" }]);
  });

  it("o mesmo pela resposta no tempo (parte de um envio isolado): a recusa da escolha nova chega antes, e a linha mostra o que o banco ficou tendo", () => {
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
      { type: "hang", entries: [{ ...entry(bia, "excused", 2), seq: 42 }] },
      {
        type: "late",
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

  it("recusa tardia (nada gravado): a falha diz o motivo, e a desistência volta a valer", () => {
    const s = run(hungAbsent(), {
      type: "late",
      entries: [entry(ana, "absent", 1)],
      result: refused("correction_window_expired", "Prazo encerrado."),
    });
    const r = row(s, ana);
    expect(r).toMatchObject({
      sync: "failed",
      hung: 0,
      failure: { status: "absent", message: "Prazo encerrado.", unsure: false },
    });
    expect(isUnsure(r)).toBe(false);
    expect(failureTitle(r.failure!)).toBe("Não salvo: Falta.");
    expect(markTapAction(r, "present")).toBe("dismiss");
  });

  it("sem resposta de novo (a conexão caiu de vez): continua em dúvida até um retrato feito depois", () => {
    const s = run(hungAbsent(), {
      type: "late",
      entries: [entry(ana, "absent", 1)],
      result: fail(NETWORK_ERROR),
    });
    expect(row(s, ana)).toMatchObject({ sync: "failed", hung: 0, unsureAfter: T });
    expect(isUnsure(row(s, ana))).toBe(true);
    const settled = run(s, { type: "rebase", groups: withMark("absent"), renderedAt: T + 1 });
    expect(row(settled, ana)).toMatchObject({ sync: "idle", shown: "absent", unsureAfter: null });
  });

  it("recusa tardia de UM aluno num envio de vários: a fila reenvia em partes, e a linha espera o resultado da parte", () => {
    const s = run(
      initRollState(groups, { renderedAt: T }),
      {
        type: "request",
        request: 1,
        entries: [
          { studentId: ana.studentId, status: "absent" },
          { studentId: bia.studentId, status: "present" },
        ],
      },
      { type: "hang", entries: [entry(ana, "absent", 1), entry(bia, "present", 1)] },
      {
        type: "late",
        entries: [entry(ana, "absent", 1), entry(bia, "present", 1)],
        result: refused("student_not_eligible", "Este aluno não pode."),
      },
    );
    // A recusa do envio inteiro não é de nenhuma linha: a fila reenvia em partes, e cada linha
    // volta a "a caminho" com a própria escolha até a resposta da parte dela (roll-ROLL3-01).
    // Antes: a linha ficava "falhou, sem dúvida" (hung 0, NETWORK_ERROR) com a parte a caminho.
    for (const [s0, status] of [
      [ana, "absent"],
      [bia, "present"],
    ] as const) {
      expect(row(s, s0)).toMatchObject({ hung: 0, sync: "pending", shown: status, failure: null });
      expect(isUnsure(row(s, s0))).toBe(false);
      // Tocar na marcação mostrada não desiste de nada (e não manda de novo): a parte está a caminho.
      expect(markTapAction(row(s, s0), status)).toBe("none");
    }
    // Bia não tinha marcação antes: a parte dela gravou, e a tela mostra o que o banco tem.
    const parts = run(
      s,
      {
        type: "resolve",
        entries: [entry(bia, "present", 1)],
        result: { ok: true, saved: 1, at: T + 25_000 },
      },
      {
        type: "resolve",
        entries: [entry(ana, "absent", 1)],
        result: refused("student_not_eligible", "Este aluno não pode."),
      },
    );
    expect(row(parts, bia)).toMatchObject({ saved: "present", shown: "present", sync: "saved" });
    // "Inativo" é a recusa de quem não tem marcação na aula: a presença que Ana tinha já saiu.
    expect(row(parts, ana)).toMatchObject({
      sync: "failed",
      shown: null,
      failure: { status: "absent", message: "Este aluno não pode.", unsure: false },
    });
  });

  it("aula cancelada: o banco vai recusar, e nada fica sem salvar", () => {
    const s = run(
      initRollState(groups, { renderedAt: T, cancelled: true }),
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status: "present" }] },
      { type: "hang", entries: [entry(bia, "present", 1)] },
    );
    expect(row(s, bia)).toMatchObject({ sync: "idle", failure: null, hung: 0 });
    const late = run(s, {
      type: "late",
      entries: [entry(bia, "present", 1)],
      result: refused("session_cancelled"),
    });
    expect(failedRows(late)).toEqual([]);
  });
});

describe("terceira revisão: requisição presa, retrato velho e avulso incluído de novo (roll-ROLL3-01, 02, 04)", () => {
  const T = Date.parse("2026-12-18T22:30:00Z");
  const ana = student("Ana", "present");
  const gil = student("Gil", null, { mark: { status: "present", dropIn: true } });
  const groups = { main: [ana], onLeave: [], dropIns: [gil], others: [] };
  const anaWith = (status: AttendanceStatus) => ({
    ...groups,
    main: [{ ...ana, mark: { status, dropIn: false } }],
  });

  it("a última escolha gravada aparece na tela, mesmo depois de o tempo-limite ter voltado a linha ao banco (ROLL3-01 a)", () => {
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "absent" }] },
      { type: "hang", entries: [entry(ana, "absent", 1)] },
      // A resposta da mesma requisição (por exemplo, a parte de um envio isolado).
      {
        type: "resolve",
        entries: [entry(ana, "absent", 1)],
        result: { ok: true, saved: 1, at: T + 30_000 },
      },
    );
    // Antes: "Salvo" com a tela no Presente antigo e o banco na Falta.
    expect(row(s, ana)).toMatchObject({ saved: "absent", shown: "absent", sync: "saved" });
  });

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

  it("o retrato não tira a falha de uma requisição ainda no ar, mesmo mostrando a marcação pedida", () => {
    const s = run(
      initRollState(anaWith("absent"), { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: ana.studentId, status: "present" }] },
      { type: "hang", entries: [entry(ana, "present", 1)] },
      // Outro aparelho gravou o Presente; o retrato o mostra, com a requisição ainda no ar.
      { type: "restore", groups: anaWith("present"), renderedAt: T + 40_000 },
    );
    // Antes: a falha saía, e uma recusa tardia (ou um retrato velho) deixava a linha mentindo.
    expect(row(s, ana)).toMatchObject({ sync: "failed", hung: 1, failure: { status: "present" } });
    const late = run(s, {
      type: "late",
      entries: [entry(ana, "present", 1)],
      result: { ok: true, saved: 1, at: T + 50_000 },
    });
    expect(row(late, ana)).toMatchObject({
      sync: "saved",
      shown: "present",
      failure: null,
      hung: 0,
    });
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
      { type: "hang", entries: [entry(gil, "present", 2)] },
      // Voltar do navegador: o retrato do cache é de antes da remoção (Gil presente).
      { type: "restore", groups, renderedAt: T },
    );
    // Antes: a falha sumia e a tela mostrava Presente, sem nada no banco.
    expect(row(s, gil)).toMatchObject({ sync: "failed", shown: null, saved: null, hung: 1 });
    const refusedLate = run(s, {
      type: "late",
      entries: [entry(gil, "present", 2)],
      result: refused("student_not_eligible", "Este aluno não pode."),
    });
    expect(row(refusedLate, gil)).toMatchObject({
      sync: "failed",
      shown: null,
      failure: { status: "present", unsure: false },
    });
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

  it("remoção confirmada pelo resultado tardio também fica guardada", () => {
    const s = run(
      initRollState(groups, { renderedAt: T }),
      { type: "request", request: 1, entries: [{ studentId: gil.studentId, status: null }] },
      { type: "hang", entries: [entry(gil, null, 1)] },
      {
        type: "late",
        entries: [entry(gil, null, 1)],
        result: { ok: true, saved: 1, at: T + 30_000 },
      },
    );
    expect(s.rows[gil.studentId]).toBeUndefined();
    expect(
      run(s, { type: "restore", groups, renderedAt: T + 1 }).rows[gil.studentId],
    ).toBeUndefined();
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

  it("confirmado só pelo resultado tardio, também sai da lista e conta como desfeita", () => {
    const s = run(
      base,
      undo(base, 1),
      { type: "hang", entries: marked.map((student) => entry(student, null, 1)) },
      {
        type: "late",
        entries: marked.map((student) => entry(student, null, 1)),
        result: { ok: true, saved: 5, at: T + 30_000 },
      },
    );
    expect(hasAnyMark(s)).toBe(false);
    expect(s.rows[hugo.studentId]).toBeUndefined();
    expect(s.unannounced).toMatchObject({ saved: 0, cleared: 5 });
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

  it("requisição presa mais velha que o desfazer não segura 'Cancelar aula', nem traz a marcação de volta", () => {
    const alone = initRollState({ main: [bia], onLeave: [], dropIns: [], others: [] });
    const stuck = run(
      alone,
      { type: "request", request: 1, entries: [{ studentId: bia.studentId, status: "absent" }] },
      { type: "hang", entries: [entry(bia, "absent", 1)] },
    );
    // Presa e sem marcação na tela: ela ainda pode ser gravada, então também se desfaz.
    expect(row(stuck, bia)).toMatchObject({ shown: null, hung: 1 });
    expect(hasAnyMark(stuck)).toBe(true);
    expect(clearableRows(stuck).map((r) => r.fullName)).toEqual(["Bia"]);

    const undone = run(stuck, undo(stuck, 2), cleared([bia], 2));
    expect(row(undone, bia)).toMatchObject({ shown: null, saved: null, hung: 1 });
    expect(hasAnyMark(undone)).toBe(false);
    expect(clearStatus(undone)?.kind).toBe("done");

    const late = run(undone, { type: "late", entries: [entry(bia, "absent", 1)], result: ok });
    expect(row(late, bia)).toMatchObject({ shown: null, saved: null, hung: 0 });
    expect(hasAnyMark(late)).toBe(false);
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
