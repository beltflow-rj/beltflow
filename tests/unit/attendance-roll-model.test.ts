import { afterEach, describe, expect, it, vi } from "vitest";

// Teste de modelo da chamada (roll-state.ts, roll-store.ts): sequências geradas com sementes fixas
// (determinístico) contra o código REAL, num mundo falso que imita o banco, a rede, a fila de
// Server Actions do Next, as páginas e a pessoa tocando na tela (tests/unit/support/roll-world.ts).
// A cada passo e no fim, confere as invariantes abaixo. Uma violação mostra a semente, a sequência
// mínima de passos que a reproduz e o que aconteceu em cada um.
//
// Invariantes (o que a pessoa no tatame precisa poder confiar):
// - S (estrutura): a linha tem falha só quando está "failed"; `hung` conta exatamente as requisições
//   desta chamada que passaram do tempo-limite e ainda estão no ar; com uma delas no ar, a linha
//   está "a caminho" ou mostra a falha sem confirmação, nunca parada e salva.
// - I1 (a tela parada diz a verdade): a linha sem nada a caminho, sem falha e sem dúvida mostra o
//   que o banco tem, e a última escolha da pessoa (se ninguém mais mexeu no aluno). O banco não tem
//   marcação desta aba de quem não aparece na chamada.
// - I2 (nenhuma escolha some em silêncio): a falha só sai da tela quando a marcação foi salva,
//   quando a pessoa mexeu na linha (tocar, "Tentar de novo", desistir de uma recusa), com a aula
//   cancelada ou com o banco mudado por outro aparelho.
// - I3 (a dúvida acaba): com nada mais vivo que possa gravar o aluno, uma gravação confirmada ou um
//   retrato feito depois da última gravação encerra a dúvida; no fim, com tudo parado e um retrato
//   novo, nenhuma linha fica em dúvida e a tela é o banco.
// - I4 (ordem): nenhuma marcação mais velha da aba vence uma mais nova no banco, com as marcações
//   saindo ao mesmo tempo e chegando em qualquer ordem (o seq da aba; S-seq confere que o seq
//   segue a ordem dos toques, e que "Tentar de novo" e o reenvio levam o mesmo seq).
// - I5 (a fila nunca trava): quando toda requisição termina, a fila esvazia: nenhuma linha fica
//   "Salvando…" nem com requisição contada como no ar.
// - L (a trava do envio sozinho, D-S16-3): a marcação que sai sem ninguém tocar nunca troca o que
//   outro aparelho gravou e a leitura já mostrava, nunca vai para uma chamada que a tela já sabe
//   fechada ou cancelada, e nunca é desfazer nem remover.
//
// A exploração também confere a cobertura (MIN_COVERAGE): requisições presas, resultados tardios
// (gravados, recusados e sem resposta), isolamento depois do tempo-limite, marcações que saem com
// uma presa no ar, o banco ignorando a mais velha da aba, páginas recarregadas com marcações a
// caminho, voltas com o retrato do cache, aula cancelada, reaberta e fechada, marcações desfeitas,
// marcações que saem sozinhas e as que a trava segura. Se o gerador deixar de visitar essas
// situações, o teste falha em vez de passar sem provar nada.
//
// Fora do modelo, de propósito: (ROLL3-02) resposta perdida de uma marcação gravada com uma página
// da chamada em trânsito (o retrato não traz o relógio da aba); e a requisição de uma página que
// recarregou chegando ao servidor DEPOIS das requisições da página nova (no navegador, ela já tinha
// saído inteira e é processada antes, ou se perdeu). Ver canLoseResponse e reloadPage em
// roll-world.ts.

const tap = vi.hoisted(() => ({
  seq: 0,
  onCreate: (_id: number) => {},
  onSend: (_id: number) => {},
  onResult: (_id: number, _batch: unknown, _result: unknown, _timing: string) => {},
}));

// O createRollSender REAL, embrulhado só para saber qual envio é de qual fila (números de
// requisição de cada marcação) e o que aconteceu com ele. O resto do módulo fica como está.
vi.mock("@/components/classes/roll-state", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/components/classes/roll-state")>();
  const createRollSender: typeof mod.createRollSender = (send, onResult, ...rest) => {
    const id = ++tap.seq;
    tap.onCreate(id);
    return mod.createRollSender(
      (entries) => {
        tap.onSend(id);
        return send(entries);
      },
      (batch, result, timing) => {
        // O estado recebe o evento antes; o mundo lê o estado já com ele.
        onResult(batch, result, timing);
        tap.onResult(id, batch, result, timing);
      },
      ...rest,
    );
  };
  return { ...mod, createRollSender };
});

import {
  failureTitle,
  isUnsure,
  markTapAction,
  removeDropInAction,
  rollHasHung,
  rollSync,
} from "@/components/classes/roll-state";
import type { AttendanceStatus } from "@/lib/classes/domain";

import {
  type Act,
  type Call,
  type ModelConfig,
  OTHER_USER,
  rng,
  type SenderTap,
  settle,
  STATUSES,
  USER,
  World,
} from "./support/roll-world";

// ---------------------------------------------------------------- exploração por sementes

const CONFIGS: ModelConfig[] = [
  // Rede limpa (a conexão cai antes de a requisição chegar ou depois de o servidor processar),
  // servidor na ordem de chegada, navegação, voltar do navegador, aula cancelada, avulsos.
  { name: "núcleo", external: false, steps: 60, firstSeed: 1, seeds: 600 },
  // O mesmo com outro aparelho (marca, arquiva, fecha a chamada) e o prazo de 48 h do professor.
  { name: "outro aparelho", external: true, steps: 60, firstSeed: 10_001, seeds: 350 },
  // Os dois na mesma chamada com o sinal ruim: toques que se perdem, páginas que recarregam e o outro
  // aparelho marcando os mesmos alunos. É onde o envio sozinho poderia passar por cima (a trava).
  {
    name: "dois aparelhos, sinal ruim",
    external: true,
    steps: 60,
    firstSeed: 20_001,
    seeds: 350,
    weights: { netFail: 6, other: 10, reload: 4, read: 4, fast: 0.3, leave: 0.4, expire: 0.1 },
  },
];

async function run(cfg: ModelConfig, seed: number, trace?: Act[], logging = false) {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const world = new World(cfg, tap as unknown as SenderTap, {
    logging,
    preset: rng(seed * 7919 + 13),
  });
  if (logging) world.log.push(`semente ${seed} (${cfg.name})`);
  world.doMount(world.takeSnapshot(), "primeira visita", true);
  const rand = rng(seed);
  const played: Act[] = [];
  const total = trace ? trace.length : cfg.steps;
  for (let i = 0; i < total && !world.violation; i += 1) {
    const act = trace ? trace[i]! : world.pick(rand);
    played.push(act);
    await world.apply(act);
  }
  if (!world.violation) await world.drain();
  vi.clearAllTimers();
  vi.useRealTimers();
  return { world, trace: played };
}

/** Encurta a sequência que viola (ddmin), mantendo a mesma invariante violada. */
async function minimize(cfg: ModelConfig, seed: number, trace: Act[], cat: string): Promise<Act[]> {
  const fails = async (cand: Act[]) => (await run(cfg, seed, cand)).world.violation?.cat === cat;
  let cur = trace;
  let n = 2;
  while (cur.length >= 2) {
    const chunk = Math.ceil(cur.length / n);
    let reduced = false;
    for (let i = 0; i < cur.length; i += chunk) {
      const cand = [...cur.slice(0, i), ...cur.slice(i + chunk)];
      if (await fails(cand)) {
        cur = cand;
        n = Math.max(n - 1, 2);
        reduced = true;
        break;
      }
    }
    if (!reduced) {
      if (n >= cur.length) break;
      n = Math.min(cur.length, n * 2);
    }
  }
  return cur;
}

/** Com outro aparelho na chamada: marcações que saem sozinhas e as que a trava segura. */
const MIN_COVERAGE_EXTERNAL: Record<string, number> = {
  "leitura:aplicada": 200,
  "sozinha:saiu": 100,
  "sozinha:a-trava-segurou": 20,
};

/** Situações que a exploração precisa visitar (senão ela não prova nada sobre elas). */
const MIN_COVERAGE: Record<string, number> = {
  "fila:hang:sem-resposta": 200,
  "fila:late:ok": 80,
  "fila:late:recusa": 10,
  "fila:late:sem-resposta": 20,
  "isolamento-depois-do-tempo-limite": 5,
  "fila:answer:recusa": 50,
  "fila:answer:sem-resposta": 100,
  // O caminho próprio das marcações: saem com uma presa no ar, chegam fora de ordem, o banco
  // ignora a mais velha da aba, e a página recarrega com marcações a caminho.
  "envio-com-presa-no-ar": 100,
  "banco-ignora-pelo-seq": 50,
  recarregar: 100,
  "recarregar-com-fila": 30,
  "servidor-processa-orfa:record": 20,
  "troca-de-conta": 20,
  "monta:voltar do navegador, retrato do cache": 50,
  "monta:link, retrato novo": 200,
  "servidor-processa-acao-descartada": 50,
  "servidor:cancel:ok": 3,
  "servidor:close:ok": 20,
  rebase: 100,
  // Revisão antes do piloto: "Desfazer marcações" e "Reabrir aula".
  "desfazer-marcacoes": 100,
  "servidor:reopen:ok": 20,
  "leitura:aplicada": 200,
  "sozinha:saiu": 200,
};

// A busca é trabalho, não prazo: numa máquina ocupada ela passa dos 5 s do padrão do Vitest.
vi.setConfig({ testTimeout: 60_000 });

describe("modelo da chamada: sequências com sementes fixas contra o código real", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const cfg of CONFIGS) {
    it(`${cfg.name}: ${cfg.seeds} sequências de ${cfg.steps} passos, sem violar nenhuma invariante`, async () => {
      const stats: Record<string, number> = {};
      let found: { seed: number; trace: Act[]; cat: string } | null = null;
      for (let seed = cfg.firstSeed; seed < cfg.firstSeed + cfg.seeds && !found; seed += 1) {
        const { world, trace } = await run(cfg, seed);
        for (const [k, v] of Object.entries(world.stats)) stats[k] = (stats[k] ?? 0) + v;
        if (world.violation) found = { seed, trace, cat: world.violation.cat };
      }
      if (found) {
        const min = await minimize(cfg, found.seed, found.trace, found.cat);
        const { world } = await run(cfg, found.seed, min, true);
        expect.fail(
          [
            `semente ${found.seed} (${cfg.name}): ${world.violation?.cat}: ${world.violation?.msg}`,
            `sequência mínima (${min.length} passos): ${JSON.stringify(min)}`,
            ...world.log,
          ].join("\n"),
        );
      }
      const needed = cfg.external ? MIN_COVERAGE_EXTERNAL : MIN_COVERAGE;
      for (const [key, min] of Object.entries(needed)) {
        expect(stats[key] ?? 0, `cobertura: ${key}`).toBeGreaterThanOrEqual(min);
      }
    });
  }
});

// ---------------------------------------------------------------- cenários fixos

const core: ModelConfig = { name: "cenário", external: false, steps: 0, firstSeed: 0, seeds: 0 };

/**
 * Mundo sem marcações sorteadas: o banco começa como o cenário pede. `external`: outro aparelho
 * pode mexer (arquivar um aluno no meio, por exemplo).
 */
async function scenario(db: Partial<Record<string, AttendanceStatus>> = {}, external = false) {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const world = new World({ ...core, external }, tap as unknown as SenderTap, { logging: true });
  for (const [key, status] of Object.entries(db)) {
    const s = world.students.find((x) => x.key === key)!;
    if (status) world.db.set(s.id, { status, dropIn: !s.enrolled });
  }
  world.doMount(world.takeSnapshot(), "primeira visita", true);
  return world;
}

const id = (w: World, key: string) => w.students.find((s) => s.key === key)!.id;
const rowOf = (w: World, key: string) => w.state()!.rows[id(w, key)];
const dbOf = (w: World, key: string) => w.dbStatus(id(w, key));
/** Posição da requisição #callId entre as que estão no ar (a ação de rede escolhe por ela). */
function k(w: World, callId: number): number {
  const i = w
    .inflight()
    .sort((a, b) => a.id - b.id)
    .findIndex((c) => c.id === callId);
  if (i < 0) throw new Error(`#${callId} não está no ar`);
  return i;
}
const lastCall = (w: World) => w.calls[w.calls.length - 1]!.id;
async function tapRow(w: World, key: string, status: AttendanceStatus) {
  const ids = w.editableIds(w.state()!);
  await w.apply({ t: "tap", i: ids.indexOf(id(w, key)), s: STATUSES.indexOf(status) });
}
async function finish(w: World) {
  if (!w.violation) await w.drain();
  expect(w.violation, w.log.join("\n")).toBeNull();
}
/**
 * Força o caso que o modelo não sorteia (limitação conhecida, ROLL3-02): a requisição chega ao
 * servidor e grava com a página da volta já renderizada (em trânsito), e a resposta se perde.
 */
async function commitAndLoseResponse(w: World, call: Call) {
  w.arrive(call);
  w.doProcess(call);
  call.client = "settled";
  call.respLost = true;
  call.reject(new TypeError("Failed to fetch"));
  w.finishQueue(call);
  await settle(); // a fila recebe a falha antes de a página chegar
}

describe("modelo da chamada: cenários da rodada 2 (requisição presa, tardia, lápide)", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("ROLL2-01 / O1: Falta presa, Presente tocado e um link; o Presente sai na hora, e a Falta que chega depois é ignorada pelo banco", async () => {
    const w = await scenario({ A: "present" });
    await tapRow(w, "A", "absent"); // #1 fica preso
    await w.apply({ t: "time", ms: 21_000 }); // tempo-limite: falha em dúvida, requisição no ar
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", hung: 1, failure: { unsure: true } });
    expect(failureTitle(rowOf(w, "A")!.failure!)).toBe("Sem confirmação: Falta.");
    await tapRow(w, "A", "present");
    await w.apply({ t: "leave" });
    // Antes: a fila da chamada esperava a presa. Agora o Presente sai na hora (caminho próprio).
    expect(w.calls.filter((c) => c.kind === "record")).toHaveLength(2);
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // o Presente grava primeiro
    expect(dbOf(w, "A")).toBe("present");
    await w.apply({ t: "fast", k: k(w, 1) }); // a Falta chega por último: ignorada (seq menor)
    expect(dbOf(w, "A")).toBe("present");
    expect(w.stats["banco-ignora-pelo-seq"]).toBe(1);
    await finish(w);
    expect(rowOf(w, "A")).toMatchObject({
      shown: "present",
      saved: "present",
      failure: null,
      hung: 0,
    });
  });

  it("ROLL2-03 / O2: com uma requisição presa, a marcação seguinte sai na hora e é salva; a presa continua Sem confirmação até a resposta dela", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent");
    await w.apply({ t: "time", ms: 21_000 });
    await tapRow(w, "B", "present");
    // Antes: B esperava "na fila" (uma requisição só no ar).
    expect(w.calls.filter((c) => c.kind === "record")).toHaveLength(2);
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    const st = w.state()!;
    expect(rowOf(w, "B")).toMatchObject({ sync: "saved", saved: "present", failure: null });
    expect(dbOf(w, "B")).toBe("present");
    // A presa continua mostrando a falha sem confirmação, sem "Tentar de novo" (o resultado dela
    // decide), e fechar ou incluir avulso esperam por ela.
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", hung: 1, failure: { unsure: true } });
    expect(rollHasHung(st)).toBe(true);
    expect(rollSync(st)).toMatchObject({ pending: 0, failed: 1, unsure: 1 });
    await w.apply({ t: "fast", k: k(w, 1) });
    await finish(w);
    expect(dbOf(w, "A")).toBe("absent");
    expect(rowOf(w, "A")).toMatchObject({
      shown: "absent",
      saved: "absent",
      failure: null,
      hung: 0,
    });
  });

  it("ROLL2-02: avulso removido não volta com o retrato do cache de voltar, feito antes da remoção", async () => {
    const w = await scenario({ G: "present" });
    await w.apply({ t: "removeDropIn", k: 0 });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    expect(rowOf(w, "G")).toBeUndefined();
    await w.apply({ t: "leave" });
    await w.apply({ t: "back" }); // retrato do cache, com Gil
    expect(rowOf(w, "G")).toBeUndefined();
    await finish(w);
    expect(dbOf(w, "G")).toBeNull();
  });

  it("sem resposta × recusa: a falha sem resposta não vira desistência só na tela; a recusa vira", async () => {
    const w = await scenario({ A: "present" });
    await tapRow(w, "A", "absent");
    await w.apply({ t: "netFail", k: k(w, 1) }); // não chegou ao servidor
    expect(markTapAction(rowOf(w, "A")!, "present")).toBe("send");
    // Recusa: aluna arquivada em outro aparelho não recebe marcação nova (Hugo, inativo).
    await w.apply({ t: "addDropIn", i: 1 });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    expect(rowOf(w, "H")).toMatchObject({ sync: "failed", failure: { unsure: false } });
    expect(removeDropInAction(rowOf(w, "H")!)).toBe("discard");
    await finish(w);
  });

  it("aula cancelada: a requisição presa numa aula cancelada não deixa falha nem dúvida", async () => {
    const w = await scenario();
    await w.apply({ t: "cancel" });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // cancelada
    expect(w.state()!.cancelled).toBe(true);
    await finish(w);
    expect(Object.values(w.state()!.rows).every((r) => r.sync === "idle" && !isUnsure(r))).toBe(
      true,
    );
  });
});

describe("modelo da chamada: desfazer as marcações, cancelar e reabrir a aula", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  /** O pedido mais novo chega, grava e responde. */
  const answered = (w: World) => w.apply({ t: "fast", k: k(w, lastCall(w)) });

  it("chamada feita na aula errada: desfaz tudo, cancela, reabre e marca de novo", async () => {
    const w = await scenario();
    await tapRow(w, "A", "present");
    await answered(w);
    await tapRow(w, "B", "absent");
    await answered(w);
    // Com marcação, a tela não oferece cancelar.
    await w.apply({ t: "cancel" });
    expect(w.calls.filter((c) => c.kind === "cancel")).toHaveLength(0);

    await w.apply({ t: "clearAll" });
    expect(rowOf(w, "A")).toMatchObject({ shown: null, sync: "pending" });
    await answered(w);
    expect(w.db.size).toBe(0);
    // Sem recarregar a página, cancelar volta a valer.
    await w.apply({ t: "cancel" });
    await answered(w);
    expect(w.sessionStatus).toBe("cancelled");
    expect(w.state()!.cancelled).toBe(true);

    await w.apply({ t: "reopen" });
    await answered(w);
    expect(w.sessionStatus).toBe("open");
    expect(w.state()!.cancelled).toBe(false);
    await tapRow(w, "A", "absent");
    await answered(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", saved: "absent", failure: null });
    await finish(w);
    expect(dbOf(w, "A")).toBe("absent");
    expect(dbOf(w, "B")).toBeNull();
  });

  it("a Falta presa que chega depois de desfazer, cancelar e reabrir não volta para a chamada", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent"); // #1 fica preso
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "clearAll" });
    await answered(w); // a marcação desfeita grava primeiro
    await w.apply({ t: "cancel" });
    await answered(w);
    await w.apply({ t: "reopen" });
    await answered(w);
    expect(w.sessionStatus).toBe("open");
    await w.apply({ t: "fast", k: k(w, 1) }); // a Falta chega por último
    expect(dbOf(w, "A")).toBeNull();
    await finish(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: null, saved: null, failure: null, hung: 0 });
  });

  it("marcação guardada na aba quando a aula apareceu cancelada: reabrir e recarregar não a grava", async () => {
    const w = await scenario();
    await w.apply({ t: "cancel" });
    const cancel = w.calls.find((c) => c.id === lastCall(w))!;
    w.arrive(cancel);
    await w.apply({ t: "netFail", k: k(w, cancel.id) }); // cancelou, e a resposta se perdeu
    expect(w.sessionStatus).toBe("cancelled");
    await tapRow(w, "A", "present"); // a tela ainda mostra a aula aberta
    const mark = lastCall(w);
    await w.apply({ t: "netFail", k: k(w, mark) });
    await w.apply({ t: "reload", s: 1 }); // a página mostra a aula cancelada
    expect(w.state()!.cancelled).toBe(true);
    // Antes: a marcação saía da aba de novo aqui e continuava guardada.
    expect(w.calls.filter((c) => c.kind === "record" && c.id > mark)).toHaveLength(0);
    await w.apply({ t: "reopen" });
    await answered(w);
    await w.apply({ t: "reload", s: 1 });
    await finish(w);
    expect(dbOf(w, "A")).toBeNull();
    expect(rowOf(w, "A")).toMatchObject({ shown: null, saved: null, failure: null });
  });

  it("desfeita sem resposta e chamada fechada depois: Tentar de novo tira a falta do fechamento", async () => {
    const w = await scenario({ A: "present" });
    await w.apply({ t: "clearAll" });
    const undo = w.calls.find((c) => c.id === lastCall(w))!;
    w.arrive(undo);
    await w.apply({ t: "netFail", k: k(w, undo.id) }); // gravou, e a resposta se perdeu
    expect(dbOf(w, "A")).toBeNull();
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { status: null } });
    await w.apply({ t: "close" });
    await answered(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", failure: { status: null } });
    await w.apply({ t: "retry", k: 0 });
    await answered(w);
    // Com o seq antigo, o banco ignorava o pedido, e a tela dizia que a falta tinha saído.
    expect(dbOf(w, "A")).toBeNull();
    expect(rowOf(w, "A")).toMatchObject({ shown: null, saved: null, failure: null });
    expect(isUnsure(rowOf(w, "A")!)).toBe(false);
    await finish(w);
  });
});

describe("modelo da chamada: cenários da rodada 3", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("ROLL3-01 (a): envio de vários alunos preso e recusado por UM: as partes salvas aparecem na tela", async () => {
    const w = await scenario({}, true);
    await w.apply({ t: "markAll" }); // #1 [A B C]
    await w.apply({ t: "archive", i: 2 }); // Caio arquivado em outro aparelho
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "fast", k: k(w, 1) }); // recusado por Caio; a fila reenvia em partes
    for (const key of ["A", "B"]) {
      // Antes: "falhou, sem dúvida", com a parte a caminho (tocar na marcação mostrada desistia).
      expect(rowOf(w, key)).toMatchObject({ sync: "pending", shown: "present", failure: null });
    }
    for (let i = 0; i < 6 && w.inflight().length > 0; i += 1) await w.apply({ t: "fast", k: 0 });
    // Antes: "Salvo" sem marcação na tela, com Presente no banco.
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", saved: "present" });
    expect(rowOf(w, "B")).toMatchObject({ shown: "present", saved: "present" });
    expect(rowOf(w, "C")).toMatchObject({
      sync: "failed",
      failure: { status: "present", unsure: false },
    });
    await finish(w);
  });

  it("ROLL3-01 (b) e (c): durante o isolamento, Remover avulso e o toque na marcação mostrada vão ao banco", async () => {
    const w = await scenario({ C: "absent" });
    await tapRow(w, "A", "present"); // #1 no ar
    await tapRow(w, "C", "excused"); // fila
    await w.apply({ t: "addDropIn", i: 0 }); // Gil, fila
    await w.apply({ t: "addDropIn", i: 1 }); // Hugo (inativo), fila
    await w.apply({ t: "fast", k: k(w, 1) }); // #2 [C=J G=P H=P]
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "fast", k: k(w, 2) }); // recusado por Hugo: partes a caminho
    expect(removeDropInAction(rowOf(w, "G")!)).not.toBe("discard");
    expect(markTapAction(rowOf(w, "C")!, "absent")).toBe("send");
    await w.apply({ t: "removeDropIn", k: w.state()!.order.dropIns.indexOf(id(w, "G")) });
    await tapRow(w, "C", "absent");
    await finish(w);
    // Antes: Gil presente no banco e fora da tela; Caio Justificada no banco e Falta "Salvo" na tela.
    expect(dbOf(w, "G")).toBeNull();
    expect(dbOf(w, "C")).toBe("absent");
  });

  it("ROLL3-04: avulso incluído de novo depois de uma remoção confirmada, com o voltar do navegador", async () => {
    const w = await scenario();
    await w.apply({ t: "addDropIn", i: 0 }); // Gil
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    await w.apply({ t: "leave" });
    await w.apply({ t: "go" });
    await w.apply({ t: "render" }); // retrato com Gil (vira o cache de voltar)
    await w.apply({ t: "deliver" });
    await w.apply({ t: "removeDropIn", k: 0 });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // remoção confirmada
    await w.apply({ t: "addDropIn", i: 0 }); // incluído de novo
    const add = lastCall(w);
    await w.apply({ t: "leave" });
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "back" }); // retrato do cache, de antes da remoção
    // Antes: a falha sumia e a linha mostrava Presente, com nada no banco.
    expect(rowOf(w, "G")).toMatchObject({ sync: "failed", shown: null, hung: 1 });
    w.students.find((s) => s.key === "G")!.archived = true; // a inclusão tardia é recusada
    await w.apply({ t: "fast", k: k(w, add) });
    expect(rowOf(w, "G")).toMatchObject({
      sync: "failed",
      shown: null,
      failure: { unsure: false },
    });
    await finish(w);
  });

  it("ROLL3-02 (mitigação): retrato feito antes da gravação encerra a dúvida, mas tocar na marcação mostrada ainda vai ao banco", async () => {
    // A requisição grava DEPOIS do retrato da volta e a resposta se perde: o caso que o modelo
    // não sorteia (limitação conhecida). Aqui o passo é forçado, para provar a mitigação.
    const w = await scenario({ A: "excused" });
    await tapRow(w, "A", "absent"); // #1 Falta no ar
    await w.apply({ t: "leave" });
    await w.apply({ t: "go" });
    await w.apply({ t: "render" }); // retrato com Justificada (antes da gravação)
    await commitAndLoseResponse(
      w,
      w.calls.find((c) => c.id === 1)!,
    ); // grava a Falta, sem resposta
    expect(dbOf(w, "A")).toBe("absent");
    await w.apply({ t: "deliver" }); // a página da volta (retrato velho) monta
    const row = rowOf(w, "A")!;
    // O retrato (feito depois do instante que a aba conhecia) parece resolver a dúvida...
    expect(isUnsure(row)).toBe(false);
    expect(row).toMatchObject({ shown: "excused", sync: "failed", failure: { unsure: true } });
    // Antes: o toque desistia só na tela (dismiss), com a Falta no banco.
    expect(markTapAction(row, "excused")).toBe("send");
    await tapRow(w, "A", "excused");
    await finish(w);
    expect(dbOf(w, "A")).toBe("excused");
  });

  it("linha que o retrato mais novo não traz não guarda a marcação velha (achado do modelo, mesma causa da ROLL3-05)", async () => {
    // Bia tinha Justificada e foi arquivada em outro aparelho (fica em "Saíram da lista"); lá, a
    // marcação dela é apagada. A pessoa toca em Falta e em Justificada; o retrato novo já não a traz.
    const w = await scenario({ B: "excused" }, true);
    await w.apply({ t: "archive", i: 1 });
    await w.apply({ t: "rerender" });
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(rowOf(w, "B")).toMatchObject({ group: "others", saved: "excused" });
    await w.apply({ t: "other", i: 1, s: 3 }); // outro aparelho apaga a marcação
    await w.apply({ t: "rerender" });
    await tapRow(w, "B", "absent"); // #1, na fila do Next atrás do refresh
    await tapRow(w, "B", "excused"); // na fila da chamada
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" }); // retrato sem Bia: o banco não tem marcação dela
    await w.apply({ t: "fast", k: 0 }); // Falta recusada (aluna arquivada, marcação nova)
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // Justificada recusada
    // Antes: "o banco já tem esta marcação" (o saved velho), e a linha ficava "Justificada" salva,
    // sem falha, com nada no banco.
    expect(dbOf(w, "B")).toBeNull();
    expect(rowOf(w, "B")).toMatchObject({
      saved: null,
      sync: "failed",
      failure: { status: "excused", unsure: false },
    });
    await finish(w);
  });

  it("a falha de uma requisição presa não sai com um retrato que mostra a marcação pedida", async () => {
    // Ana tinha Presente; Falta e, logo, Presente de novo. A Falta grava com a página da volta em
    // trânsito e perde a resposta (forçado, como acima); o Presente fica preso depois.
    const w = await scenario({ A: "present" });
    await tapRow(w, "A", "absent"); // #1
    await tapRow(w, "A", "present"); // r2, na fila da chamada
    await w.apply({ t: "leave" });
    await w.apply({ t: "go" });
    await w.apply({ t: "render" }); // retrato com Presente
    await commitAndLoseResponse(
      w,
      w.calls.find((c) => c.id === 1)!,
    ); // grava a Falta
    expect(dbOf(w, "A")).toBe("absent");
    await w.apply({ t: "time", ms: 21_000 }); // o Presente (#2) fica preso
    await w.apply({ t: "deliver" }); // a página da volta: o retrato mostra o Presente pedido
    // Antes: a falha saía (o retrato tem a marcação pedida), com o Presente ainda no ar e a Falta
    // no banco; se o Presente não chegasse, a escolha sumia em silêncio.
    expect(rowOf(w, "A")).toMatchObject({
      sync: "failed",
      hung: 1,
      failure: { status: "present" },
    });
    const presa = w.calls.find((c) => c.kind === "record" && c.id !== 1)!;
    await w.apply({ t: "netFail", k: k(w, presa.id) }); // não chega ao servidor
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { status: "present" } });
    expect(markTapAction(rowOf(w, "A")!, "present")).toBe("send");
    await finish(w);
  });
});

describe("modelo da chamada: defesa contra a inversão (id de aba e seq; docs/sprints/ATTENDANCE_ORDERING_PLAN.md)", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("O1: resposta antiga que chega depois da nova, nas duas ordens de chegada ao servidor: banco e tela ficam com a nova", async () => {
    for (const oldArrivesFirst of [true, false]) {
      const w = await scenario({ A: "excused" });
      await tapRow(w, "A", "absent"); // #1
      await w.apply({ t: "time", ms: 21_000 }); // presa
      await tapRow(w, "A", "present"); // #2 sai na hora
      const old = 1;
      const fresh = lastCall(w);
      if (oldArrivesFirst) {
        await w.apply({ t: "arrive", k: k(w, old) });
        await w.apply({ t: "arrive", k: k(w, fresh) });
        await w.apply({ t: "process" }); // a Falta grava
        await w.apply({ t: "process" }); // o Presente grava por cima
      } else {
        await w.apply({ t: "arrive", k: k(w, fresh) });
        await w.apply({ t: "arrive", k: k(w, old) });
        await w.apply({ t: "process" }); // o Presente grava
        await w.apply({ t: "process" }); // a Falta é ignorada (seq menor)
      }
      expect(dbOf(w, "A")).toBe("present");
      // A resposta da nova chega antes, a da antiga depois: a tela não volta para a Falta.
      await w.apply({ t: "respond", k: k(w, fresh) });
      expect(rowOf(w, "A")).toMatchObject({ shown: "present", saved: "present", sync: "saved" });
      await w.apply({ t: "respond", k: k(w, old) });
      expect(rowOf(w, "A")).toMatchObject({
        shown: "present",
        saved: "present",
        failure: null,
        hung: 0,
      });
      expect(isUnsure(rowOf(w, "A")!)).toBe(false);
      await finish(w);
      expect(dbOf(w, "A")).toBe("present");
    }
  });

  it("O3: recarregar com marcações a caminho: elas voltam às linhas e saem de novo com o mesmo seq; a da página anterior que chegou não muda nada", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent"); // #1 no ar
    await tapRow(w, "B", "excused"); // na fila da chamada
    const seqA = w.calls[0]!.marks[0]!.seq;
    await w.apply({ t: "reload", s: 0 }); // #1 já tinha saído inteira: chega ao servidor
    expect(w.stats["recarregar-com-fila"]).toBe(1);
    // A página nova mostra as duas a caminho e manda de novo.
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", sync: "pending" });
    expect(rowOf(w, "B")).toMatchObject({ shown: "excused", sync: "pending" });
    const resent = w.calls[w.calls.length - 1]!;
    expect(resent.marks).toEqual(
      expect.arrayContaining([expect.objectContaining({ studentId: id(w, "A"), seq: seqA })]),
    );
    await w.apply({ t: "process" }); // a órfã grava a Falta
    await w.apply({ t: "fast", k: k(w, resent.id) }); // a de agora: a Falta ignorada, a Justificada grava
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", saved: "absent", sync: "saved" });
    expect(rowOf(w, "B")).toMatchObject({ shown: "excused", saved: "excused", sync: "saved" });
    await finish(w);
    expect(dbOf(w, "A")).toBe("absent");
    expect(dbOf(w, "B")).toBe("excused");
  });

  it("O3: recarregar com a marcação perdida no caminho (não chegou ao servidor): ela sai de novo e é salva", async () => {
    const w = await scenario({ A: "present" });
    await tapRow(w, "A", "absent");
    await w.apply({ t: "reload", s: 1 }); // a requisição no ar se perde
    expect(dbOf(w, "A")).toBe("present");
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", sync: "pending" });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    expect(dbOf(w, "A")).toBe("absent");
    await finish(w);
  });

  it("O4: outra conta na mesma aba: a fila de quem saiu nunca sai com a conta nova, e cada conta tem o próprio id de aba", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent"); // #1 no ar (com a sessão de A)
    await tapRow(w, "B", "excused"); // na fila da chamada de A
    const tabA = w.calls[0]!.marks[0]!.tabId;
    // "Sair" recarrega a página, e outra pessoa entra; a requisição de A já tinha saído inteira.
    w.reloadPage(OTHER_USER, true);
    await settle();
    // Nada da fila de A sai com a conta nova (nem a Justificada de Bia, que esperava na fila).
    expect(w.calls.filter((c) => c.kind === "record" && c.userId === OTHER_USER)).toHaveLength(0);
    expect(rowOf(w, "B")).toMatchObject({ shown: null, sync: "idle" });
    expect([...w.storage.map.keys()].some((key) => key.includes(USER))).toBe(false);
    // A requisição que A já tinha mandado (com a sessão de A) é dela: chega e grava.
    await w.apply({ t: "process" });
    expect(dbOf(w, "A")).toBe("absent");
    // A conta nova marca com outro id de aba.
    await tapRow(w, "C", "present");
    const mine = w.calls[w.calls.length - 1]!;
    expect(mine.userId).toBe(OTHER_USER);
    expect(mine.marks[0]!.tabId).not.toBe(tabA);
    await finish(w);
    expect(dbOf(w, "B")).toBeNull();
    expect(dbOf(w, "C")).toBe("present");
  });

  it("achado do modelo: avulso removido com a inclusão ainda presa e incluído de novo; a resposta antiga não muda a linha nova", async () => {
    const w = await scenario();
    await w.apply({ t: "addDropIn", i: 0 }); // Gil, #1
    await w.apply({ t: "time", ms: 21_000 }); // presa
    await w.apply({ t: "removeDropIn", k: 0 }); // sai na hora
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // remoção confirmada: a linha sai
    expect(rowOf(w, "G")).toBeUndefined();
    expect(w.state()!.removedHung[id(w, "G")]).toEqual({ hung: 1, hungMax: expect.any(Number) });
    await w.apply({ t: "addDropIn", i: 0 }); // incluído de novo
    expect(rowOf(w, "G")).toMatchObject({ hung: 1, sync: "pending" });
    expect(isUnsure(rowOf(w, "G")!)).toBe(false); // a presa é mais velha que a remoção confirmada
    await w.apply({ t: "fast", k: k(w, 1) }); // a inclusão antiga: ignorada
    expect(rowOf(w, "G")).toMatchObject({ hung: 0, sync: "pending" });
    await finish(w);
    expect(dbOf(w, "G")).toBe("present");
  });

  it("achado do modelo: reenvio depois de recarregar, com outro aparelho mexendo no aluno no meio; a chamada não afirma o que o banco não tem", async () => {
    const w = await scenario({}, true);
    await tapRow(w, "B", "excused"); // #1
    await w.apply({ t: "arrive", k: k(w, 1) });
    await w.apply({ t: "process" }); // gravou; a resposta ainda não voltou
    await w.apply({ t: "reload", s: 0 }); // a resposta se perde com a página
    await w.apply({ t: "other", i: 1, s: 3 }); // outro aparelho apaga a marcação de Bia
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // o reenvio (mesmo seq): ignorado
    expect(dbOf(w, "B")).toBeNull();
    // O banco ignorou o reenvio (a primeira já tinha chegado): a linha fica em dúvida, e não
    // "Salvo" com certeza, até um retrato novo.
    expect(isUnsure(rowOf(w, "B")!)).toBe(true);
    await w.apply({ t: "rerender" });
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(rowOf(w, "B")).toMatchObject({ shown: null, saved: null });
    expect(isUnsure(rowOf(w, "B")!)).toBe(false);
    await finish(w);
  });

  it("achado do modelo: resposta atrasada, mais velha que o retrato que a chamada já aplicou; vale o retrato", async () => {
    const w = await scenario({}, true);
    await tapRow(w, "B", "excused"); // #1
    await w.apply({ t: "leave" });
    await w.apply({ t: "arrive", k: k(w, 1) });
    await w.apply({ t: "process" }); // gravou
    await w.apply({ t: "other", i: 1, s: 3 }); // outro aparelho apaga a marcação de Bia
    await w.apply({ t: "go" });
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" }); // retrato sem a marcação
    await w.apply({ t: "fast", k: k(w, 1) }); // a resposta atrasada chega
    expect(rowOf(w, "B")).toMatchObject({ shown: null, saved: null, failure: null });
    await finish(w);
    expect(dbOf(w, "B")).toBeNull();
  });
});

describe("modelo da chamada: a trava do envio sozinho (D-S16-3)", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  const OTHER = { present: 0, absent: 1, excused: 2, clear: 3 };
  const other = (w: World, key: string, what: keyof typeof OTHER) =>
    w.apply({ t: "other", i: w.students.findIndex((s) => s.key === key), s: OTHER[what] });
  /** Um toque que não chega ao servidor. */
  async function lostTap(w: World, key: string, status: AttendanceStatus) {
    await tapRow(w, key, status);
    await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    expect(rowOf(w, key)).toMatchObject({ sync: "failed", failure: { status, unsure: true } });
  }
  /** Um toque que grava, com a resposta perdida. */
  async function unheardTap(w: World, key: string, status: AttendanceStatus) {
    await tapRow(w, key, status);
    await w.apply({ t: "arrive", k: k(w, lastCall(w)) });
    await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    expect(dbOf(w, key)).toBe(status);
  }
  async function readNow(w: World) {
    await w.apply({ t: "read" });
    await w.apply({ t: "readBack" });
  }
  const records = (w: World) => w.calls.filter((c) => c.kind === "record").length;
  const answered = (w: World) => w.apply({ t: "fast", k: k(w, lastCall(w)) });

  it("Falta sem sinal, outra pessoa marca Presente e a página recarrega: continua Presente, a linha pergunta, e um toque troca", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "absent");
    await other(w, "A", "present");
    const before = records(w);
    await w.apply({ t: "reload", s: 1 });
    // Antes: a Falta guardada saía de novo aqui, e apagava o Presente sem aviso.
    expect(records(w)).toBe(before);
    expect(rowOf(w, "A")).toMatchObject({
      shown: "present",
      sync: "failed",
      failure: { status: "absent", system: "changed" },
    });
    // A segunda leitura (e outra recarga) não toma o Presente pelo que havia no toque.
    await w.apply({ t: "readBack" });
    await w.apply({ t: "reload", s: 1 });
    await w.apply({ t: "readBack" });
    expect(records(w)).toBe(before);
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: { system: "changed" } });
    expect(dbOf(w, "A")).toBe("present");

    await w.apply({ t: "retry", k: 0 });
    await answered(w);
    expect(dbOf(w, "A")).toBe("absent");
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", sync: "saved", failure: null });
    await finish(w);
  });

  it("a Falta chegou, só a resposta se perdeu, e outra pessoa trocou depois: Tentar de novo troca de verdade", async () => {
    const w = await scenario({}, true);
    await unheardTap(w, "A", "absent");
    await other(w, "A", "present");
    await readNow(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: { system: "changed" } });
    await w.apply({ t: "retry", k: 0 });
    await answered(w);
    // Com o seq de antes, o banco ignorava o pedido, e a tela dizia "Salvo" com Presente no banco.
    expect(dbOf(w, "A")).toBe("absent");
    await finish(w);
    expect(dbOf(w, "A")).toBe("absent");
  });

  it("a marcação de antes desta mesma aba que acabou chegando não conta como mudança de outra pessoa", async () => {
    const w = await scenario({}, true);
    await unheardTap(w, "A", "present");
    await lostTap(w, "A", "absent"); // a pessoa corrige, sem sinal
    await readNow(w);
    expect(rowOf(w, "A")).toMatchObject({
      shown: "present",
      failure: { status: "absent", system: "same" },
    });
    await finish(w);
  });

  it("a igual que outra pessoa fez conta: só o relógio da aba separa as duas", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "present"); // esta não chegou
    await lostTap(w, "A", "absent");
    await other(w, "A", "present"); // o Presente que está no banco é de outra pessoa
    const before = records(w);
    await w.apply({ t: "reload", s: 1 });
    // A página não traz o relógio da aba: ainda não dá para dizer de quem é.
    expect(rowOf(w, "A")!.failure!.system).toBeUndefined();
    await w.apply({ t: "readBack" });
    expect(rowOf(w, "A")).toMatchObject({ failure: { system: "changed" } });
    expect(records(w)).toBe(before);
    expect(dbOf(w, "A")).toBe("present");
    await finish(w);
  });

  it("chamada fechada por outra pessoa: nada sai sozinho, e Tentar todas troca as faltas do fechamento com um toque", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "present");
    await lostTap(w, "B", "excused");
    await lostTap(w, "D", "present"); // afastada: não leva falta ao fechar
    await w.apply({ t: "extClose" });
    const before = records(w);
    await w.apply({ t: "reload", s: 1 });
    expect(records(w)).toBe(before);
    for (const key of ["A", "B"])
      expect(rowOf(w, key)).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    expect(rowOf(w, "D")).toMatchObject({ shown: null, failure: { system: "same" } });

    await w.apply({ t: "retryAll" });
    await answered(w);
    expect(dbOf(w, "A")).toBe("present");
    expect(dbOf(w, "B")).toBe("excused");
    expect(dbOf(w, "D")).toBe("present");
    await finish(w);
  });

  it("a falta que a tela já via com a chamada aberta é de outra pessoa: Tentar todas não a troca", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "present");
    await lostTap(w, "B", "present");
    await lostTap(w, "C", "present");
    await other(w, "A", "absent");
    await readNow(w);
    expect(rowOf(w, "A")).toMatchObject({ failure: { system: "changed" } });
    await w.apply({ t: "extClose" });
    await w.apply({ t: "rerender" });
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", failure: { system: "changed" } });
    expect(rowOf(w, "B")).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    await w.apply({ t: "retryAll" });
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B"), dbOf(w, "C")]).toEqual(["absent", "present", "present"]);
    await finish(w);
  });

  it("Remover avulso guardado na aba volta à linha e espera a pessoa", async () => {
    const w = await scenario({ G: "present" });
    await w.apply({ t: "removeDropIn", k: 0 });
    await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    const before = records(w);
    await w.apply({ t: "reload", s: 1 });
    expect(records(w)).toBe(before);
    expect(rowOf(w, "G")).toMatchObject({ shown: "present", failure: { status: null } });
    await w.apply({ t: "retry", k: 0 });
    await answered(w);
    expect(dbOf(w, "G")).toBeNull();
    await finish(w);
  });
});

describe("modelo da chamada: sequências mínimas que a exploração achou nesta etapa (regressões)", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  const nucleo = CONFIGS[0]!;
  const outro = CONFIGS[1]!;
  const cases: { what: string; cfg: ModelConfig; seed: number; trace: Act[] }[] = [
    {
      what: "avulso desfeito, incluído de novo e recusado sai da tela com a inclusão antiga ainda no ar: a contagem dela fica guardada",
      cfg: nucleo,
      seed: 5_015_908,
      trace: [
        { t: "addDropIn", i: 1 },
        { t: "clearAll" },
        { t: "time", ms: 21_000 },
        { t: "fast", k: 3 },
        { t: "addDropIn", i: 1 },
        { t: "fast", k: 3 },
        { t: "removeDropIn", k: 0 },
      ],
    },
    {
      what: "aluno arquivado com a remoção no servidor quando a página recarrega: a marcação recusada não aparece como salva",
      cfg: outro,
      seed: 7_005_241,
      trace: [
        { t: "archive", i: 0 },
        { t: "archive", i: 2 },
        { t: "reload", s: 5 },
        { t: "clearAll" },
        { t: "tap", i: 2, s: 2 },
        { t: "reload", s: 0 },
      ],
    },
    {
      what: "avulso removido, incluído de novo, recusado e tirado da tela: voltar com o retrato de antes não o traz como salvo",
      cfg: outro,
      seed: 7_019_828,
      trace: [
        { t: "other", i: 4, s: 0 },
        { t: "archive", i: 4 },
        { t: "tap", i: 6, s: 1 },
        { t: "rerender" },
        { t: "time", ms: 300_000 },
        { t: "clearAll" },
        { t: "netFail", k: 1 },
        { t: "render" },
        { t: "deliver" },
        { t: "removeDropIn", k: 2 },
        { t: "tap", i: 5, s: 2 },
        { t: "fast", k: 1 },
        { t: "fast", k: 0 },
        { t: "addDropIn", i: 0 },
        { t: "serverError", k: 0 },
        { t: "fast", k: 2 },
        { t: "removeDropIn", k: 2 },
        { t: "leave" },
        { t: "back" },
      ],
    },
    {
      what: "marcação desfeita de quem estava arquivado e já voltou para a turma: a página de antes não a traz como salva",
      cfg: outro,
      seed: 7_034_426,
      trace: [
        { t: "tap", i: 1, s: 2 },
        { t: "fast", k: 1 },
        { t: "archive", i: 1 },
        { t: "reload", s: 0 },
        { t: "rerender" },
        { t: "render" },
        { t: "archive", i: 1 },
        { t: "clearAll" },
        { t: "leave" },
        { t: "back" },
        { t: "render" },
        { t: "arrive", k: 1 },
        { t: "process" },
        { t: "respond", k: 1 },
      ],
    },
    {
      what: "a resposta ignorada (mais velha) chega antes da resposta da nova, com um retrato no meio: a tela fica com a nova",
      cfg: nucleo,
      seed: 555,
      trace: [
        { t: "tap", i: 7, s: 2 },
        { t: "tap", i: 3, s: 0 },
        { t: "time", ms: 21_000 },
        { t: "arrive", k: 3 },
        { t: "process" },
        { t: "leave" },
        { t: "go" },
      ],
    },
    {
      what: "recarregar com Remover avulso a caminho e a inclusão ainda no servidor: a linha volta com a remoção à vista",
      cfg: nucleo,
      seed: 1431,
      trace: [
        { t: "addDropIn", i: 0 },
        { t: "removeDropIn", k: 1 },
        { t: "arrive", k: 0 },
        { t: "reload", s: 3 },
        { t: "leave" },
        { t: "time", ms: 21_000 },
        { t: "go" },
        { t: "process" },
      ],
    },
    {
      what: "avulso removido e incluído de novo, e a página recarrega: a inclusão nova volta como linha a caminho",
      cfg: nucleo,
      seed: 51653,
      trace: [
        { t: "addDropIn", i: 0 },
        { t: "fast", k: 0 },
        { t: "removeDropIn", k: 2 },
        { t: "addDropIn", i: 0 },
        { t: "fast", k: 3 },
        { t: "reload", s: 2 },
      ],
    },
    {
      what: "inclusão confirmada tarde, mais nova que o retrato, com a remoção sem resposta: a linha e a falha ficam",
      cfg: nucleo,
      seed: 55201,
      trace: [
        { t: "addDropIn", i: 0 },
        { t: "search" },
        { t: "removeDropIn", k: 0 },
        { t: "time", ms: 21_000 },
        { t: "netFail", k: 2 },
        { t: "leave" },
        { t: "go" },
        { t: "render" },
        { t: "fast", k: 2 },
      ],
    },
    {
      what: "recarregar com uma marcação sem resposta: ela sai de novo (pode estar no banco, e o mesmo seq não muda nada)",
      cfg: nucleo,
      seed: 196,
      trace: [
        { t: "tap", i: 6, s: 0 },
        { t: "reload", s: 0 },
        { t: "netFail", k: 2 },
        { t: "reload", s: 0 },
      ],
    },
    {
      what: "recarregar com Remover avulso a caminho e a inclusão perdida: a remoção sai de novo sem que a inclusão antiga reapareça",
      cfg: nucleo,
      seed: 26,
      trace: [
        { t: "tap", i: 3, s: 1 },
        { t: "addDropIn", i: 0 },
        { t: "fast", k: 0 },
        { t: "removeDropIn", k: 2 },
        { t: "reload", s: 0 },
      ],
    },
    {
      what: "marcação mais nova recusada com a mais velha ainda presa: a linha mostra a falha, sem desistir nem parecer salva",
      cfg: outro,
      seed: 10013,
      trace: [
        { t: "expire" },
        { t: "tap", i: 1, s: 1 },
        { t: "tap", i: 5, s: 0 },
        { t: "time", ms: 21_000 },
        { t: "fast", k: 1 },
      ],
    },
    {
      what: "parte do isolamento já superada por uma marcação mais nova do aluno: não sai de novo ao lado dela",
      cfg: outro,
      seed: 93011,
      trace: [
        { t: "addDropIn", i: 1 },
        { t: "fast", k: 1 },
        { t: "tap", i: 1, s: 1 },
        { t: "retry", k: 7 },
        { t: "tap", i: 2, s: 2 },
        { t: "netFail", k: 2 },
        { t: "time", ms: 21_000 },
        { t: "fast", k: 0 },
        { t: "expire" },
        { t: "fast", k: 2 },
        { t: "tap", i: 6, s: 1 },
        { t: "fast", k: 3 },
        { t: "time", ms: 21_000 },
      ],
    },
  ];

  cases.push({
    what: "parte do isolamento enfileirada depois de uma marcação mais nova do aluno já ter saído: não sai de novo",
    cfg: nucleo,
    seed: 54354,
    trace: [
      { t: "markAll" },
      { t: "tap", i: 1, s: 1 },
      { t: "fast", k: 0 },
      { t: "fast", k: 0 },
      { t: "tap", i: 6, s: 1 },
      { t: "rerender" },
      { t: "search" },
      { t: "addDropIn", i: 1 },
      { t: "tap", i: 7, s: 2 },
      { t: "tap", i: 2, s: 0 },
      { t: "time", ms: 300_000 },
      { t: "tap", i: 1, s: 0 },
      { t: "tap", i: 6, s: 0 },
      { t: "fast", k: 2 },
      { t: "leave" },
      { t: "fast", k: 2 },
      { t: "serverError", k: 2 },
      { t: "netFail", k: 1 },
      { t: "fast", k: 0 },
      { t: "fast", k: 3 },
      { t: "go" },
      { t: "fast", k: 1 },
      { t: "fast", k: 2 },
      { t: "render" },
      { t: "deliver" },
      { t: "time", ms: 21_000 },
    ],
  });

  for (const c of cases) {
    it(`semente ${c.seed} (${c.cfg.name}): ${c.what}`, async () => {
      const { world } = await run(c.cfg, c.seed, c.trace, true);
      expect(world.violation, world.log.join("\n")).toBeNull();
    });
  }
});
