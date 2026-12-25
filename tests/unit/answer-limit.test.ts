import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ANSWER_LIMIT_MS, answerWithin, NoAnswerError, noteNavigation } from "@/lib/answer-limit";
import { NETWORK_ERROR, UNANSWERED_ERROR } from "@/lib/errors";
import { type ActionState, readAction, settledAction, settleFormAction } from "@/lib/forms";

// Tela que não prende (Sprint 18a): sem resposta no limite, o formulário volta e a fila de ações do Next anda. O Next de
// verdade, com o menu e um envio novo: tests/e2e/long-forms.spec.ts.

const PAGE = "https://app.test/app/a/settings";
const release = vi.fn();
/** Uma ação que só responde quando o teste manda. */
function slow<T = string>() {
  let answer!: (value: T) => void;
  let fail!: (error: unknown) => void;
  const run = vi.fn(
    () => new Promise<T>((resolve, reject) => ((answer = resolve), (fail = reject))),
  );
  return { run, answer: (value: T) => answer(value), fail: (error: unknown) => fail(error) };
}
/** O que a promessa deu até agora. */
function watch<T>(promise: Promise<T>) {
  const seen: { value?: T; error?: unknown; done: boolean } = { done: false };
  promise.then(
    (value) => Object.assign(seen, { value, done: true }),
    (error) => Object.assign(seen, { error, done: true }),
  );
  return seen;
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  release.mockClear();
  vi.stubGlobal("window", { location: { href: PAGE }, history: { replaceState: release } });
});
afterEach(async () => {
  // Ninguém fica na fila para o teste seguinte.
  await pass(10 * ANSWER_LIMIT_MS);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sem resposta no limite", () => {
  it("quem esperava recebe a falta de resposta aos 30 segundos, e a fila do Next anda", async () => {
    const stuck = slow();
    const seen = watch(answerWithin(stuck.run, ANSWER_LIMIT_MS));
    await pass(29_999);
    expect(seen.done).toBe(false);
    await pass(1);
    expect(seen.error).toBeInstanceOf(NoAnswerError);
    // Mudar o endereço para ele mesmo: é o que faz o Next descartar a ação presa.
    expect(release.mock.calls).toEqual([[null, "", PAGE]]);
    // A resposta que chega tarde não muda mais nada.
    stuck.answer("tarde");
    await pass(0);
    expect(seen.value).toBeUndefined();
  });

  it("com resposta, ou recusa, a tempo, nada muda", async () => {
    const [good, bad] = [slow(), slow()];
    const first = watch(answerWithin(good.run, ANSWER_LIMIT_MS));
    good.answer("salvo");
    await pass(0);
    const second = watch(answerWithin(bad.run, ANSWER_LIMIT_MS));
    bad.fail(new Error("fora"));
    await pass(0);
    expect(first.value).toBe("salvo");
    expect(second.error).toEqual(new Error("fora"));
    await pass(ANSWER_LIMIT_MS);
    expect(release).not.toHaveBeenCalled();
  });

  it("no formulário: a frase de sem resposta, com o digitado; na leitura, a de conexão", async () => {
    const save = watch(settleFormAction(slow<ActionState>().run, { city: "Niterói" }));
    await pass(ANSWER_LIMIT_MS);
    expect(save.value).toEqual({
      ...{ status: "error", message: UNANSWERED_ERROR, unanswered: true },
      values: { city: "Niterói" },
    });
    const read = watch(settleFormAction(slow<ActionState>().run, undefined, { saves: false }));
    const search = watch(readAction(slow().run));
    await pass(2 * ANSWER_LIMIT_MS);
    expect(read.value).toEqual({ status: "error", message: NETWORK_ERROR });
    expect(search.error).toBeInstanceOf(NoAnswerError);
  });
});

describe("dois envios ao mesmo tempo: o Next manda um por vez", () => {
  it("o de trás conta o tempo de quando sai, e não de quando a pessoa tocou", async () => {
    // Contado do toque, ele diria "sem resposta" e sairia logo depois: a repetição gravaria duas vezes.
    const [a, b] = [slow(), slow()];
    const first = watch(answerWithin(a.run, ANSWER_LIMIT_MS));
    await pass(20_000);
    const second = watch(answerWithin(b.run, ANSWER_LIMIT_MS));
    await pass(10_000);
    expect(first.done).toBe(true);
    await pass(20_000);
    expect(second.done).toBe(false);
    b.answer("salvo");
    await pass(0);
    expect(second.value).toBe("salvo");
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("a pessoa já tocou no menu", () => {
  it("o corte não desfaz a ida: a página pedida já passou na frente da ação", async () => {
    const seen = watch(answerWithin(slow().run, ANSWER_LIMIT_MS));
    await pass(5_000);
    noteNavigation("/app/a/students");
    await pass(25_000);
    expect(seen.error).toBeInstanceOf(NoAnswerError);
    expect(release).not.toHaveBeenCalled();
  });

  it("a página não chegou, e a pessoa enviou de novo daqui: a ida presa não segura o envio", async () => {
    noteNavigation("/app/a/students");
    const again = slow();
    const seen = watch(answerWithin(again.run, ANSWER_LIMIT_MS));
    expect(release).toHaveBeenCalledOnce();
    expect(release.mock.invocationCallOrder[0]).toBeLessThan(
      again.run.mock.invocationCallOrder[0]!,
    );
    again.answer("salvo");
    await pass(0);
    expect(seen.value).toBe("salvo");
  });

  it("a página chegou: o endereço mudou, e o envio seguinte não solta nada", async () => {
    noteNavigation("/app/a/students");
    window.location.href = "https://app.test/app/a/students";
    void answerWithin(slow().run, ANSWER_LIMIT_MS).catch(() => {});
    expect(release).not.toHaveBeenCalled();
  });
});

describe("a página pedida também tem prazo", () => {
  const STUDENTS = "https://app.test/app/a/students";

  it("ela não chega: 30 segundos depois de pedida, a ida é desfeita, e a tela volta", async () => {
    void answerWithin(slow().run, ANSWER_LIMIT_MS).catch(() => {});
    await pass(20_000);
    noteNavigation("/app/a/students");
    await pass(29_999);
    expect(release).not.toHaveBeenCalled();
    await pass(1);
    expect(release.mock.calls).toEqual([[null, "", PAGE]]);
  });

  it("o envio teve resposta, e a página não chega: a tela também não fica presa", async () => {
    const save = slow();
    void answerWithin(save.run, ANSWER_LIMIT_MS);
    noteNavigation("/app/a/students");
    save.answer("salvo");
    await pass(29_999);
    expect(release).not.toHaveBeenCalled();
    await pass(1);
    expect(release).toHaveBeenCalledOnce();
  });

  it("ela já tinha chegado, e só esperava o envio terminar: a ida vale", async () => {
    void answerWithin(slow().run, 2 * ANSWER_LIMIT_MS).catch(() => {});
    noteNavigation("/app/a/students");
    // O prazo dela vence no meio da espera: até o envio terminar, o endereço não diz se ela chegou.
    await pass(2 * ANSWER_LIMIT_MS);
    expect(release).not.toHaveBeenCalled();
    await pass(4_000);
    window.location.href = STUDENTS;
    await pass(5 * ANSWER_LIMIT_MS);
    expect(release).not.toHaveBeenCalled();
  });

  it("sem envio nenhum, uma ida demorada não é desfeita", async () => {
    noteNavigation("/app/a/students");
    await pass(5 * ANSWER_LIMIT_MS);
    expect(release).not.toHaveBeenCalled();
  });

  it("vale também para quem corta sozinho, como fechar a chamada", async () => {
    const roll = slow();
    void answerWithin(roll.run, null);
    noteNavigation("/app/a/students");
    await pass(40_000);
    expect(release).not.toHaveBeenCalled();
    roll.answer("sem resposta");
    await pass(5_000);
    expect(release).toHaveBeenCalledOnce();
  });

  it("a página pedida é a mesma em que a pessoa está: também não prende", async () => {
    void answerWithin(slow().run, ANSWER_LIMIT_MS).catch(() => {});
    noteNavigation("/app/a/settings");
    await pass(ANSWER_LIMIT_MS + 5_000);
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("o envio de uma página deixada para trás", () => {
  /** A foto fica presa, e a pessoa vai para Interessados. */
  async function leaveBehind() {
    const old = watch(answerWithin(slow().run, 2 * ANSWER_LIMIT_MS));
    await pass(1_000);
    noteNavigation("/app/a/leads");
    window.location.href = "https://app.test/app/a/leads";
    return old;
  }

  it("o prazo dele não solta a fila: o da página nova está no ar, e a pessoa vê a resposta", async () => {
    const old = await leaveBehind();
    await pass(44_000);
    const lead = slow();
    const seen = watch(answerWithin(lead.run, ANSWER_LIMIT_MS));
    await pass(20_000);
    expect(old.error).toBeInstanceOf(NoAnswerError);
    expect(release).not.toHaveBeenCalled();
    lead.answer("salvo");
    await pass(0);
    expect(seen.value).toBe("salvo");
  });

  it("o da página nova espera só o próprio prazo, e solta a fila", async () => {
    const old = await leaveBehind();
    const seen = watch(answerWithin(slow().run, ANSWER_LIMIT_MS));
    await pass(29_999);
    expect(seen.done).toBe(false);
    await pass(1);
    expect(seen.error).toBeInstanceOf(NoAnswerError);
    expect(old.done).toBe(false);
    expect(release).toHaveBeenCalledOnce();
  });

  it("voltar pelo navegador também o deixa para trás, e nada desfaz a volta", async () => {
    const old = watch(answerWithin(slow().run, ANSWER_LIMIT_MS));
    window.location.href = "https://app.test/app/a/students";
    noteNavigation(window.location.href, "traverse");
    await pass(2 * ANSWER_LIMIT_MS);
    expect(old.error).toBeInstanceOf(NoAnswerError);
    expect(release).not.toHaveBeenCalled();
  });

  it("o segundo toque no menu descarta a ida anterior, e não o envio que espera atrás dela", async () => {
    void answerWithin(slow().run, ANSWER_LIMIT_MS).catch(() => {});
    const next = watch(answerWithin(slow().run, ANSWER_LIMIT_MS));
    noteNavigation("/app/a/students");
    noteNavigation("/app/a/leads");
    window.location.href = "https://app.test/app/a/leads";
    // Ele saiu com a página: é ele que está no ar, e o prazo dele solta quem vier depois.
    await pass(ANSWER_LIMIT_MS);
    expect(next.error).toBeInstanceOf(NoAnswerError);
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("quem demora de verdade", () => {
  it("o que sobe ganha tempo: 3 MB são mais 98 segundos, e as linhas da planilha contam", async () => {
    const form = new FormData();
    form.set("rows", "a".repeat(32_000));
    form.set("file", new File([new Uint8Array(3 * 1024 * 1024)], "alunos.csv"));
    const seen = watch(settledAction(slow<ActionState>().run)({ status: "idle" }, form));
    await pass(ANSWER_LIMIT_MS + 1_000 + 98_303);
    expect(seen.done).toBe(false);
    await pass(1);
    expect(seen.value).toMatchObject({ unanswered: true });
  });

  it("limite próprio, e nenhum para quem já corta sozinho", async () => {
    const own = watch(settleFormAction(slow<ActionState>().run, undefined, { limitMs: 60_000 }));
    await pass(59_999);
    expect(own.done).toBe(false);
    await pass(1);
    expect(own.done).toBe(true);
    const roll = slow<ActionState>();
    const none = watch(settleFormAction(roll.run, undefined, { limitMs: null }));
    await pass(5 * ANSWER_LIMIT_MS);
    expect(none.done).toBe(false);
    roll.answer({ status: "success" });
    await pass(0);
    expect(none.done).toBe(true);
  });

  it.each([
    ["src/components/import/student-import-flow.tsx", 2],
    ["src/components/import/undo-import-form.tsx", 1],
    ["src/components/finance/invoices/generate-invoices.tsx", 1],
    ["src/components/finance/payments/batch-payments.tsx", 1],
    ["src/components/certificates/issue-for-date.tsx", 1],
    ["src/components/students/photo-batch.tsx", 1],
    ["src/app/app/[academySlug]/graduation/confirm/starting-belt-list.tsx", 1],
    ["src/app/app/[academySlug]/students/[studentId]/student-photo.tsx", 1],
  ])("%s espera pelo limite de quem mexe com muito", (file, times) => {
    expect(readFileSync(file, "utf8").match(/limitMs: BATCH_LIMIT_MS/g)).toHaveLength(times);
  });

  it.each([
    ["src/components/classes/enroll-search.tsx", "searchEnrollmentCandidatesAction"],
    ["src/components/audit/audit-timeline.tsx", "loadMore"],
    ["src/app/account/theme-picker.tsx", "setThemeAction"],
    ["src/app/app/[academySlug]/graduation/[studentId]/approve/approve-form.tsx", "checkDate"],
  ])("%s: fora de formulário, também não segura os envios da tela", (file, action) => {
    const source = readFileSync(file, "utf8");
    const calls = source.match(new RegExp(`(?<!function )\\b${action}\\(`, "g")) ?? [];
    const limited = source.match(new RegExp(`readAction\\(\\(\\) =>\\s*${action}\\(`, "g")) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    expect(limited).toHaveLength(calls.length);
  });

  it("o que vai por fetch, e não pela fila do Next, corta o próprio pedido", () => {
    for (const [file, limit] of [
      ["src/app/app/[academySlug]/settings/export/export-download.tsx", "EXPORT_LIMIT_MS"],
      ["src/components/site/lead-form.tsx", "ANSWER_LIMIT_MS"],
    ] as const)
      expect(readFileSync(file, "utf8")).toContain(`signal: AbortSignal.timeout(${limit})`);
  });
});
