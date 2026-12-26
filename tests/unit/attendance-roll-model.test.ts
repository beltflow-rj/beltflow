import { afterEach, describe, expect, it, vi } from "vitest";

// Teste de modelo da chamada (roll-state.ts, roll-store.ts): sequências geradas com sementes fixas
// (determinístico) contra o código REAL, num mundo falso que imita o banco, a rede, a fila de
// Server Actions do Next, as páginas e a pessoa tocando na tela (tests/unit/support/roll-world.ts).
// A cada passo e no fim, confere as invariantes abaixo. Uma violação mostra a semente, a sequência
// mínima de passos que a reproduz e o que aconteceu em cada um.
//
// Invariantes (o que a pessoa no tatame precisa poder confiar):
// - S (estrutura): a linha tem falha só quando está "failed".
// - I1 (a tela parada diz a verdade): a linha sem nada a caminho, sem falha e sem dúvida mostra o
//   que o banco tem, e a última escolha da pessoa (se ninguém mais mexeu no aluno). O banco não tem
//   marcação desta aba de quem não aparece na chamada.
// - I2 (nenhuma escolha some em silêncio): a falha só sai da tela quando a marcação foi salva,
//   quando a pessoa mexeu na linha (tocar, "Tentar de novo", desistir de uma recusa), com a aula
//   cancelada ou com o banco mudado por outro aparelho. Se o aluno saiu da lista com a marcação sem
//   resposta, a tela diz que ela não entrou (I2-lista).
// - I3 (a dúvida acaba): com nada mais vivo que possa gravar o aluno, uma gravação confirmada ou um
//   retrato feito depois da última gravação encerra a dúvida; no fim, com tudo parado e um retrato
//   novo, nenhuma linha fica em dúvida e a tela é o banco.
// - I4 (ordem): nenhuma marcação mais velha da aba vence uma mais nova no banco, com as marcações
//   saindo ao mesmo tempo e chegando em qualquer ordem (o seq da aba; S-seq confere que o seq
//   segue a ordem dos toques, e que "Tentar de novo" e o reenvio levam o mesmo seq).
// - I5 (a fila nunca trava): quando toda requisição termina, a fila esvazia: nenhuma linha fica
//   "Salvando…".
// - L (a trava do envio sozinho, D-S16-3): a marcação que sai sem ninguém tocar nunca troca o que
//   outro aparelho gravou e a leitura já mostrava, nunca vai para uma chamada que a tela já sabe
//   fechada ou cancelada, nem para a aula que foi cancelada e reaberta depois do toque, nunca é desfazer
//   nem remover, e sai no máximo 5 vezes por toque. A que esperou na fila atrás de uma requisição presa ou
//   lenta obedece à mesma trava, também no primeiro envio dela (L-fila). "Tentar de novo", "Tentar todas" e "Fechar chamada"
//   leem antes e também não trocam o que outro aparelho marcou (L-botao), nem a falta que ele deu antes
//   de fechar a chamada: quem troca é o toque que responde à pergunta da linha. "Marcar todos presentes" passa
//   pela leitura da fila, e não mexe em quem outro aparelho marcou (L-todos). Com a leitura perdida, ou a página
//   recarregada logo depois, também não pergunta de quem já estava marcado (T-todos): só o toque num aluno pergunta.
// - P (a lista não anda debaixo do dedo): o aviso de falha só libera o lugar dele na linha com um toque
//   nela ou com a lista parada. As linhas também: o aluno que entra, sai ou troca de grupo em outro
//   aparelho só muda a lista com ela parada, e a marcação dele aparece já.
// - R (o envio sozinho acontece): no fim, com a rede boa, uma leitura basta para sair tudo o que a
//   trava deixa.
//
// A exploração também confere a cobertura (MIN_COVERAGE): requisições cortadas (antes e depois de
// chegar ao servidor), o banco ignorando a mais velha da aba, páginas recarregadas com marcações a
// caminho, voltas com o retrato do cache, aula cancelada, reaberta e fechada, marcações desfeitas,
// marcações que saem sozinhas e as que a trava segura. Se o gerador deixar de visitar essas
// situações, o teste falha em vez de passar sem provar nada.
//
// Fora do modelo, de propósito: (ROLL3-02) resposta perdida de uma marcação gravada com uma página
// da chamada em trânsito (o retrato não traz o relógio da aba); e a requisição cortada, ou de uma
// página que recarregou, chegando ao servidor DEPOIS de pedidos mais novos (no navegador, ela já tinha
// saído inteira e é processada antes, ou se perdeu). Ver canLoseResponse, cut e reloadPage em
// roll-world.ts.

const tap = vi.hoisted(() => ({
  seq: 0,
  onCreate: (_id: number) => {},
  onSend: (_id: number) => {},
  onResult: (_id: number, _batch: unknown, _result: unknown) => {},
}));

// O createRollSender REAL, embrulhado só para saber qual envio é de qual fila (números de
// requisição de cada marcação) e o que aconteceu com ele. O resto do módulo fica como está.
vi.mock("@/components/classes/roll-state", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/components/classes/roll-state")>();
  const createRollSender: typeof mod.createRollSender = (send, onResult, ...rest) => {
    const id = ++tap.seq;
    tap.onCreate(id);
    return mod.createRollSender(
      (entries, signal) => {
        tap.onSend(id);
        return send(entries, signal);
      },
      (batch, result) => {
        // O estado recebe o evento antes; o mundo lê o estado já com ele.
        onResult(batch, result);
        tap.onResult(id, batch, result);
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

const ALL_PRESENT = "marcar todos, sinal ruim";
const CONFIGS: ModelConfig[] = [
  // Rede limpa (a conexão cai antes de a requisição chegar ou depois de o servidor processar),
  // servidor na ordem de chegada, navegação, voltar do navegador, aula cancelada, avulsos.
  { name: "núcleo", external: false, steps: 60, firstSeed: 1, seeds: 600 },
  // O mesmo com outro aparelho (marca, arquiva, fecha a chamada) e o prazo de 72 h do professor.
  { name: "outro aparelho", external: true, steps: 60, firstSeed: 10_001, seeds: 350 },
  // Os dois na mesma chamada com o sinal ruim: toques que se perdem, páginas que recarregam e o outro
  // aparelho marcando os mesmos alunos. É onde o envio sozinho poderia passar por cima (a trava).
  {
    name: "dois aparelhos, sinal ruim",
    external: true,
    steps: 60,
    firstSeed: 20_001,
    seeds: 350,
    weights: { netFail: 6, other: 10, reload: 2, read: 12, fast: 0.3, leave: 0.3, expire: 0.1 },
  },
  // "Marcar todos presentes" com o outro aparelho já marcando, a leitura que se perde e a página que recarrega.
  {
    name: ALL_PRESENT,
    external: true,
    steps: 40,
    firstSeed: 30_001,
    seeds: 350,
    weights: { markAll: 12, other: 10, reload: 3, time: 6, read: 12, leave: 0.3, expire: 0.1 },
  },
];

async function run(cfg: ModelConfig, seed: number, trace?: Act[], logging = false) {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: 0 });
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
  "leitura:aplicada": 500,
  "sozinha:saiu": 40,
  "sozinha:depois-da-leitura": 10,
  "sozinha:a-trava-segurou": 100,
  "sozinha:a-aula-mudou": 10,
  "antes-de-fechar:saiu": 10,
  "outro-aparelho:cancela-e-reabre": 30,
  "tentar:uma": 50,
  "tentar:todas": 20,
  "tentar:deixou-para-a-pessoa": 5,
  "lista:espera-parar": 100,
  "lista:entrou": 30,
  "fila:leu": 150,
  "fila:leitura-perdida": 50,
  "fila:esperou-demais": 20,
  "marcar-todos": 100,
  "marcar-todos:deixou-como-estava": 20,
  "marcar-todos:deu-lugar": 5,
  "lista:saiu-com-marcacao": 1,
};

/** A exploração feita para "Marcar todos presentes". */
const MIN_COVERAGE_ALL_PRESENT: Record<string, number> = {
  "marcar-todos": 300,
  "marcar-todos:deixou-como-estava": 50,
  "marcar-todos:deu-lugar": 40,
  "fila:leitura-perdida": 100,
  recarregar: 200,
};

/** Situações que a exploração precisa visitar (senão ela não prova nada sobre elas). */
const MIN_COVERAGE: Record<string, number> = {
  "fila:recusa": 50,
  "fila:sem-resposta": 200,
  "cortada:none": 100,
  "cortada:arrived": 20,
  "cortada:processed": 10,
  // O caminho próprio das marcações: o banco ignora a mais velha da aba, e a página recarrega com
  // marcações a caminho. A tela lê o banco antes de mandar de novo, então a repetida é rara: a primeira
  // precisa chegar entre a leitura e o envio.
  "banco-ignora-pelo-seq": 5,
  // A leitura que a fila pede para a que esperou e para "Marcar todos presentes".
  "fila:leu": 400,
  "fila:leitura-perdida": 100,
  recarregar: 100,
  "recarregar-com-fila": 30,
  "servidor-processa-orfa:record": 20,
  "troca-de-conta": 20,
  "monta:voltar do navegador, retrato do cache": 50,
  "monta:link, retrato novo": 200,
  "servidor-processa-acao-descartada": 50,
  "servidor:cancel:ok": 3,
  "servidor:close:ok": 20,
  // "Fechar chamada" fora da fila do Next: a página nova vem depois da resposta, também com a pessoa já fora
  // da chamada, e a cortada ainda pode fechar.
  "fechou:na-chamada": 20,
  "fechou:fora-dela": 5,
  "servidor-processa-orfa:close": 5,
  rebase: 100,
  // Revisão antes do piloto: "Desfazer marcações" e "Reabrir aula".
  "desfazer-marcacoes": 100,
  "servidor:reopen:ok": 20,
  "leitura:aplicada": 200,
  "sozinha:saiu": 200,
  "sozinha:depois-da-leitura": 100,
  "antes-de-fechar:saiu": 50,
  "tentar:uma": 100,
  "tentar:todas": 50,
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
      const needed =
        cfg.name === ALL_PRESENT
          ? MIN_COVERAGE_ALL_PRESENT
          : cfg.external
            ? MIN_COVERAGE_EXTERNAL
            : MIN_COVERAGE;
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
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: 0 });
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

/**
 * A requisição cortada (#callId) chega ao servidor só agora, depois de pedidos mais novos: o caso que
 * o modelo não sorteia, para provar que o seq decide mesmo assim.
 */
function arriveAfterCut(w: World, callId: number) {
  const call = w.calls.find((c) => c.id === callId)!;
  expect(call).toMatchObject({ answered: true, server: "lost" });
  call.client = "orphan";
  call.server = "none";
  w.arrive(call);
  w.processOrphans();
}

/** A requisição de uma página que recarregou, dada como perdida, chega ao servidor só agora. */
function arriveAfterReload(w: World, callId: number) {
  const call = w.calls.find((c) => c.id === callId)!;
  expect(call.server).toBe("lost");
  call.client = "orphan";
  call.server = "none";
  w.arrive(call);
  w.processOrphans();
}

describe("modelo da chamada: requisição presa, cortada em 20 s (rodada 2)", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("ROLL2-01 / O1: Falta cortada, Presente tocado e um link; o Presente sai na hora, e a Falta que chega depois é ignorada pelo banco", async () => {
    const w = await scenario({ A: "present" });
    await tapRow(w, "A", "absent"); // #1 fica preso
    await w.apply({ t: "time", ms: 21_000 }); // o corte: falha em dúvida
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { unsure: true } });
    expect(failureTitle(rowOf(w, "A")!.failure!)).toBe("Sem confirmação: Falta.");
    await tapRow(w, "A", "present");
    await w.apply({ t: "leave" });
    expect(w.calls.filter((c) => c.kind === "record")).toHaveLength(2);
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // o Presente grava primeiro
    expect(dbOf(w, "A")).toBe("present");
    arriveAfterCut(w, 1); // a Falta chega por último: ignorada (seq menor)
    expect(dbOf(w, "A")).toBe("present");
    expect(w.stats["banco-ignora-pelo-seq"]).toBe(1);
    await finish(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", saved: "present", failure: null });
  });

  it("ROLL2-03 / O2: no corte, a presa volta à linha, com Tentar de novo, e a que esperava atrás dela só sai depois de a fila ler o banco", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent");
    await tapRow(w, "B", "present");
    const records = () => w.calls.filter((c) => c.kind === "record");
    expect(records()).toHaveLength(1);
    await w.apply({ t: "time", ms: 21_000 });
    // A do B esperou 20 segundos sem sair, e continua em "Salvando…" enquanto a fila lê o banco.
    expect(records()).toHaveLength(1);
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { unsure: true } });
    expect(rowOf(w, "B")).toMatchObject({ sync: "pending", shown: "present" });
    await w.apply({ t: "checkBack" });
    expect(records()).toHaveLength(2);
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    // Nada mais no ar: a tela já pode ler o banco e mandar de novo a presa.
    expect(w.canRead()).toBe(true);
    await w.apply({ t: "read" });
    await w.apply({ t: "readBack" });
    expect(records()).toHaveLength(3);
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    expect([dbOf(w, "A"), dbOf(w, "B")]).toEqual(["absent", "present"]);
    await finish(w);
  });

  it("cortada depois de chegar ao servidor: ela é gravada, e a leitura seguinte tira a falha", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent");
    await w.apply({ t: "arrive", k: 0 });
    await w.apply({ t: "time", ms: 21_000 });
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { unsure: true } });
    await w.apply({ t: "read" });
    await w.apply({ t: "readBack" });
    expect(dbOf(w, "A")).toBe("absent");
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", sync: "idle", failure: null });
    await finish(w);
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

  it("aula cancelada: não fica falha nem dúvida", async () => {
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

  it("a Falta cortada que chega depois de desfazer, cancelar e reabrir não volta para a chamada", async () => {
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
    arriveAfterCut(w, 1);
    expect(dbOf(w, "A")).toBeNull();
    await finish(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: null, saved: null, failure: null });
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
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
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

  it("ROLL3-01 (a): envio de vários alunos recusado por UM: as partes salvas aparecem na tela", async () => {
    const w = await scenario({}, true);
    await w.apply({ t: "markAll" });
    await w.apply({ t: "checkBack" }); // #1 [A B C]
    await w.apply({ t: "archive", i: 2 }); // Caio arquivado em outro aparelho
    await w.apply({ t: "fast", k: k(w, 1) }); // recusado por Caio; a fila reenvia em partes
    for (const key of ["A", "B"]) {
      expect(rowOf(w, key)).toMatchObject({ sync: "pending", shown: "present", failure: null });
    }
    for (let i = 0; i < 6 && w.inflight().length > 0; i += 1) await w.apply({ t: "fast", k: 0 });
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
    w.cutArrives = () => false;
    await w.apply({ t: "leave" });
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "back" }); // retrato do cache, de antes da remoção
    // Antes: a falha sumia e a linha mostrava Presente, com nada no banco.
    expect(rowOf(w, "G")).toMatchObject({ sync: "failed", shown: null });
    w.students.find((s) => s.key === "G")!.archived = true; // a nova tentativa é recusada
    await w.apply({ t: "retry", k: 0 });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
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
    await w.apply({ t: "settleSaved" }); // a lista para, e a linha vai para "Saíram da lista"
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
});

describe("modelo da chamada: defesa contra a inversão (id de aba e seq; docs/sprints/ATTENDANCE_ORDERING_PLAN.md)", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("O1: a cortada e a nova, nas duas ordens de chegada ao servidor: banco e tela ficam com a nova", async () => {
    for (const oldArrivesFirst of [true, false]) {
      const w = await scenario({ A: "excused" });
      w.cutArrives = () => oldArrivesFirst;
      await tapRow(w, "A", "absent"); // #1
      await w.apply({ t: "time", ms: 21_000 }); // cortada
      await tapRow(w, "A", "present"); // #2 sai na hora
      if (oldArrivesFirst) {
        await w.apply({ t: "process" }); // a Falta grava, sem resposta para ninguém
        expect(dbOf(w, "A")).toBe("absent");
        await w.apply({ t: "fast", k: 0 }); // o Presente grava por cima
      } else {
        await w.apply({ t: "fast", k: 0 }); // o Presente grava
        arriveAfterCut(w, 1); // a Falta é ignorada (seq menor)
      }
      expect(dbOf(w, "A")).toBe("present");
      expect(rowOf(w, "A")).toMatchObject({ shown: "present", saved: "present", sync: "saved" });
      expect(isUnsure(rowOf(w, "A")!)).toBe(false);
      await finish(w);
      expect(dbOf(w, "A")).toBe("present");
    }
  });

  it("O3: recarregar com marcações a caminho: elas voltam às linhas e saem depois da primeira leitura com o mesmo seq; a da página anterior que chegou não muda nada", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent"); // #1 no ar
    await tapRow(w, "B", "excused"); // na fila da chamada
    const seqA = w.calls[0]!.marks[0]!.seq;
    await w.apply({ t: "reload", s: 1 }); // #1 ainda não chegou ao servidor
    expect(w.stats["recarregar-com-fila"]).toBe(1);
    // A página nova mostra as duas sem confirmação, e só as manda com o banco lido.
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { status: "absent" } });
    expect(rowOf(w, "B")).toMatchObject({ sync: "failed", failure: { status: "excused" } });
    expect(w.calls).toHaveLength(1);
    await w.apply({ t: "readBack" });
    const resent = w.calls[w.calls.length - 1]!;
    expect(resent.marks).toEqual(
      expect.arrayContaining([expect.objectContaining({ studentId: id(w, "A"), seq: seqA })]),
    );
    // A da página anterior chega agora, entre a leitura e a de agora: a mesma marcação, uma vez só.
    arriveAfterReload(w, 1);
    await w.apply({ t: "fast", k: k(w, resent.id) }); // a Falta ignorada, a Justificada grava
    expect(w.stats["banco-ignora-pelo-seq"]).toBe(1);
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
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: { status: "absent" } });
    await w.apply({ t: "readBack" });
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

  it("achado do modelo: avulso removido com a inclusão cortada e incluído de novo; a inclusão antiga não muda a linha nova", async () => {
    const w = await scenario();
    w.cutArrives = () => false;
    await w.apply({ t: "addDropIn", i: 0 }); // Gil, #1
    await w.apply({ t: "time", ms: 21_000 }); // cortada
    await w.apply({ t: "removeDropIn", k: 0 }); // sai na hora
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // remoção confirmada: a linha sai
    expect(rowOf(w, "G")).toBeUndefined();
    await w.apply({ t: "addDropIn", i: 0 }); // incluído de novo
    expect(isUnsure(rowOf(w, "G")!)).toBe(false); // a antiga é mais velha que a remoção confirmada
    arriveAfterCut(w, 1);
    expect(dbOf(w, "G")).toBeNull();
    await finish(w);
    expect(dbOf(w, "G")).toBe("present");
  });

  it("a marcação chegou, a página recarregou, e outro aparelho a apagou: a linha pergunta, e a chamada não diz que está salva", async () => {
    const w = await scenario({}, true);
    await tapRow(w, "B", "excused"); // #1
    await w.apply({ t: "arrive", k: k(w, 1) });
    await w.apply({ t: "process" }); // gravou; a resposta ainda não voltou
    await w.apply({ t: "other", i: 1, s: 3 }); // outro aparelho apaga a marcação de Bia
    await w.apply({ t: "reload", s: 0 }); // a resposta se perde com a página
    await w.apply({ t: "readBack" });
    // Antes: ela saía de novo com o retrato da página, o banco a ignorava, e a linha dizia "Salvo" com
    // ele vazio. O relógio da aba, que só a leitura traz, mostra que ela já tinha chegado.
    expect(w.calls).toHaveLength(1);
    expect(rowOf(w, "B")).toMatchObject({
      shown: null,
      failure: { status: "excused", system: "changed" },
    });
    await finish(w);
    expect(dbOf(w, "B")).toBeNull();
  });

  it("achado do modelo: a repetida que o banco ignorou, com outro aparelho mexendo no aluno no meio; a chamada não afirma o que o banco não tem", async () => {
    const w = await scenario({}, true);
    w.cutArrives = () => false;
    await tapRow(w, "B", "excused"); // #1
    await w.apply({ t: "time", ms: 21_000 }); // cortada, e ainda a caminho do servidor
    await w.apply({ t: "read" });
    await w.apply({ t: "readBack" }); // a tela manda de novo
    arriveAfterCut(w, 1); // a primeira chega antes
    await w.apply({ t: "other", i: 1, s: 3 }); // e outro aparelho a apaga
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // a de agora (mesmo seq): ignorada
    expect(dbOf(w, "B")).toBeNull();
    // A linha fica em dúvida, e não "Salvo" com certeza, até um retrato novo.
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

  it("a marcação de antes desta mesma aba que acabou chegando não conta como mudança de outra pessoa: a correção sai sozinha", async () => {
    const w = await scenario({}, true);
    await unheardTap(w, "A", "present");
    await lostTap(w, "A", "absent"); // a pessoa corrige, sem sinal
    await readNow(w);
    expect(rowOf(w, "A")).toMatchObject({ saved: "present", shown: "absent", sync: "pending" });
    await answered(w);
    expect(dbOf(w, "A")).toBe("absent");
    await finish(w);
  });

  it("a tela volta a ler o banco: o que ficou sem resposta sai sozinho, num envio só, uma vez cada", async () => {
    const w = await scenario({ B: "absent" });
    await lostTap(w, "A", "present");
    await lostTap(w, "B", "excused"); // a correção de uma marcação já salva
    await lostTap(w, "C", "absent");
    await w.apply({ t: "addDropIn", i: 0 });
    await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    const before = records(w);
    // A leitura que se perde não manda nada.
    await w.apply({ t: "read" });
    await w.apply({ t: "readLost" });
    expect(records(w)).toBe(before);
    await readNow(w);
    expect(records(w)).toBe(before + 1);
    expect(w.calls.at(-1)!.marks).toHaveLength(4);
    await answered(w);
    expect(["A", "B", "C", "G"].map((key) => dbOf(w, key))).toEqual([
      "present",
      "excused",
      "absent",
      "present",
    ]);
    await readNow(w);
    expect(records(w)).toBe(before + 1);
    await finish(w);
  });

  it("ler bem e falhar ao gravar 5 vezes: daí em diante, só no toque, e o toque recomeça a conta", async () => {
    const w = await scenario();
    await lostTap(w, "A", "present");
    for (let i = 1; i <= 7; i += 1) {
      const before = records(w);
      await readNow(w);
      if (i > 5) expect(records(w)).toBe(before);
      else await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    }
    expect(rowOf(w, "A")).toMatchObject({ failure: { system: "same", tap: { sends: 5 } } });
    await w.apply({ t: "retry", k: 0 });
    await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    const before = records(w);
    await readNow(w);
    expect(records(w)).toBe(before + 1);
    await answered(w);
    expect(dbOf(w, "A")).toBe("present");
    await finish(w);
  });

  it("outra pessoa corrige de volta a Falta que chegou sem resposta: a escolha nova, feita ainda sem sinal, não passa por cima", async () => {
    const w = await scenario({ A: "present" }, true);
    await unheardTap(w, "A", "absent");
    await other(w, "A", "present"); // o mesmo que havia no toque
    await lostTap(w, "A", "excused");
    const before = records(w);
    await readNow(w);
    // Só o relógio da aba mostra que a Falta tinha chegado, e que o Presente veio depois dela.
    expect(records(w)).toBe(before);
    expect(dbOf(w, "A")).toBe("present");
    expect(rowOf(w, "A")).toMatchObject({
      shown: "present",
      failure: { status: "excused", system: "changed" },
    });
    await finish(w);
  });

  it("o mesmo com a própria marcação parada: ela chegou, e outra pessoa voltou ao de antes", async () => {
    const w = await scenario({ A: "present" }, true);
    await unheardTap(w, "A", "absent");
    await other(w, "A", "present");
    const before = records(w);
    await readNow(w);
    // Antes: ela saía de novo, o banco a ignorava, e a tela mostrava Falta até a leitura seguinte.
    expect(records(w)).toBe(before);
    expect(rowOf(w, "A")).toMatchObject({
      shown: "present",
      failure: { status: "absent", system: "changed" },
    });
    await finish(w);
  });

  it("Fechar chamada manda antes o que falta, também depois dos 5 envios, menos o aluno que outra pessoa mudou", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "present");
    await lostTap(w, "B", "present");
    for (let i = 1; i <= 5; i += 1) {
      await readNow(w);
      await w.apply({ t: "netFail", k: k(w, lastCall(w)) });
    }
    await other(w, "B", "absent");
    const before = records(w);
    await readNow(w);
    expect(records(w)).toBe(before); // sozinha, nenhuma sai mais
    await w.apply({ t: "beforeClose" });
    await answered(w);
    expect(records(w)).toBe(before + 1);
    expect(dbOf(w, "A")).toBe("present");
    expect(dbOf(w, "B")).toBe("absent");
    expect(rowOf(w, "B")).toMatchObject({ failure: { status: "present", system: "changed" } });
    await finish(w);
  });

  it("a marcação que esperou atrás de uma presa nunca saiu, e não passa por cima de quem marcou o aluno nesse tempo", async () => {
    const w = await scenario({}, true);
    await tapRow(w, "A", "present"); // presa
    await tapRow(w, "B", "absent"); // na fila
    await other(w, "B", "present"); // ela chegou, e outra pessoa a marcou
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "checkBack" });
    // Antes: a Falta saía direto aqui, apagava o Presente, e a linha dizia "Salvo".
    expect(records(w)).toBe(1);
    expect(dbOf(w, "B")).toBe("present");
    expect(rowOf(w, "B")).toMatchObject({ sync: "failed", failure: { unsent: true } });
    await readNow(w);
    await answered(w);
    expect(dbOf(w, "A")).toBe("present");
    expect(dbOf(w, "B")).toBe("present");
    expect(rowOf(w, "B")).toMatchObject({
      shown: "present",
      failure: { status: "absent", system: "changed" },
    });
    await finish(w);
  });

  it("nem muda a chamada que outra pessoa fechou nesse tempo", async () => {
    const w = await scenario({}, true);
    await tapRow(w, "A", "present");
    await tapRow(w, "B", "present");
    await w.apply({ t: "extClose" });
    await w.apply({ t: "time", ms: 21_000 });
    await w.apply({ t: "checkBack" }); // outro status: a página se atualiza
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(records(w)).toBe(1);
    expect([dbOf(w, "A"), dbOf(w, "B")]).toEqual(["absent", "absent"]);
    expect(rowOf(w, "B")).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    await finish(w);
  });

  it("também com a internet só lenta, sem corte: mais de 2 segundos na fila, e a tela lê antes; menos que isso, sai direto", async () => {
    for (const [ms, sent] of [
      [1_000, 2],
      [3_000, 1],
    ] as const) {
      const w = await scenario({}, true);
      await tapRow(w, "A", "present");
      await tapRow(w, "B", "absent");
      await w.apply({ t: "time", ms });
      await other(w, "B", "present");
      await w.apply({ t: "fast", k: 0 }); // a resposta da primeira
      expect(records(w)).toBe(sent);
      await finish(w);
      expect(dbOf(w, "B")).toBe(sent === 1 ? "present" : "absent");
    }
  });

  it("a aula mudou, a tela viu, e a pessoa tocou de novo sem sinal: a marcação é da aula de agora, e sai sozinha", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "B", "present"); // da aula de antes
    await w.apply({ t: "extRedo" });
    await readNow(w);
    await lostTap(w, "A", "present"); // da aula de agora
    const before = records(w);
    await readNow(w);
    expect(records(w)).toBe(before + 1);
    expect(w.calls.at(-1)!.marks.map((m) => m.studentId)).toEqual([id(w, "A")]);
    await answered(w);
    expect(dbOf(w, "A")).toBe("present");
    expect(rowOf(w, "B")).toMatchObject({ failure: { system: "reopened" } });
    // Na linha que ficou parada da aula de antes, o toque de agora também é da aula de agora.
    await lostTap(w, "B", "present");
    await readNow(w);
    expect(w.calls.at(-1)!.marks.map((m) => m.studentId)).toEqual([id(w, "B")]);
    await answered(w);
    expect(dbOf(w, "B")).toBe("present");
    await finish(w);
  });

  it("Marcar todos presentes lê o banco antes: quem outra pessoa marcou desde a última leitura fica como está", async () => {
    const w = await scenario({}, true);
    await other(w, "B", "excused");
    await w.apply({ t: "markAll" });
    // A tela marca já, e nada sai antes da leitura.
    expect(["A", "B", "C"].map((key) => rowOf(w, key)!.shown)).toEqual(Array(3).fill("present"));
    expect(records(w)).toBe(0);
    await w.apply({ t: "checkBack" });
    expect(rowOf(w, "B")).toMatchObject({ shown: "excused", sync: "idle", failure: null });
    // Antes: a Justificada da Bia virava Presente, e ninguém ficava sabendo.
    expect(w.calls.at(-1)!.marks.map((m) => m.studentId)).toEqual([id(w, "A"), id(w, "C")]);
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B"), dbOf(w, "C")]).toEqual(["present", "excused", "present"]);
    await finish(w);
  });

  it("Marcar todos presentes numa chamada que outra pessoa acabou de fechar não muda nada sozinho: a página se atualiza, e a lista pergunta", async () => {
    const w = await scenario({}, true);
    await w.apply({ t: "extClose" });
    await w.apply({ t: "markAll" });
    await w.apply({ t: "checkBack" });
    expect(records(w)).toBe(0);
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(dbOf(w, "A")).toBe("absent");
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    await w.apply({ t: "retryAll" });
    await answered(w);
    expect(dbOf(w, "A")).toBe("present");
    await finish(w);
  });

  it("Marcar todos presentes sem resposta da leitura: nada sai às cegas, e as marcações esperam o sinal, como as outras", async () => {
    const w = await scenario({}, true);
    await other(w, "B", "excused");
    await w.apply({ t: "markAll" });
    await w.apply({ t: "time", ms: 10_000 }); // o corte da leitura
    // Antes: aos 3 segundos, todos viravam Presente, também a Bia.
    expect(records(w)).toBe(0);
    expect(failureTitle(rowOf(w, "A")!.failure!)).toBe("Sem confirmação: Presente.");
    await readNow(w);
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B"), dbOf(w, "C")]).toEqual(["present", "excused", "present"]);
    // A Bia já estava marcada: o mestre não escolheu nada para ela, e a linha não pergunta.
    expect(rowOf(w, "B")).toMatchObject({ shown: "excused", sync: "idle", failure: null });
    await finish(w);
  });

  it("Marcar todos presentes, e a página recarregou antes de sair: quem outra pessoa já tinha marcado fica como está, sem pergunta", async () => {
    const w = await scenario({}, true);
    await other(w, "B", "excused");
    await w.apply({ t: "markAll" });
    await w.apply({ t: "reload", s: 0 });
    // Antes: cada aluno já marcado virava uma pergunta, e ela falava em falta de sinal.
    expect(rowOf(w, "B")!.failure?.system).toBeUndefined();
    await readNow(w);
    expect(rowOf(w, "B")).toMatchObject({ shown: "excused", sync: "idle", failure: null });
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B"), dbOf(w, "C")]).toEqual(["present", "excused", "present"]);
    await finish(w);
  });

  it("Marcar todos presentes, e a página recarregou com ele a caminho: quem decide é a leitura, e não a página de antes de ele chegar", async () => {
    const w = await scenario({}, true);
    await w.apply({ t: "markAll" });
    await other(w, "A", "absent");
    // A leitura da fila é de antes da Falta: as três saem, e chegam ao banco depois de a página nova ser feita.
    await w.apply({ t: "checkBack" });
    await w.apply({ t: "reload", s: 6 });
    // A página ainda mostra a Falta: a linha não pode dizer que é isso que ficou.
    expect(dbOf(w, "A")).toBe("present");
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", sync: "failed" });
    await finish(w);
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: null });
  });

  it("Marcar todos presentes sem resposta, e depois um toque num aluno: para ele, a pergunta continua", async () => {
    const w = await scenario({}, true);
    await w.apply({ t: "markAll" });
    await w.apply({ t: "time", ms: 10_000 });
    await tapRow(w, "B", "absent");
    await w.apply({ t: "time", ms: 30_000 });
    await other(w, "B", "excused");
    await readNow(w);
    expect(rowOf(w, "B")).toMatchObject({
      shown: "excused",
      failure: { status: "absent", system: "changed" },
    });
    await finish(w);
  });

  it("Marcar todos presentes com outra conta conectada: o servidor recusa, e a tela diz por quê", async () => {
    const w = await scenario();
    await w.apply({ t: "markAll" });
    w.sessionUser = OTHER_USER;
    await w.apply({ t: "checkBack" });
    await answered(w);
    expect(dbOf(w, "A")).toBeNull();
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", failure: { code: "session_changed" } });
  });

  it("desfez uma marcação e tocou em Marcar todos presentes, com as duas na fila: vale a última escolha", async () => {
    const w = await scenario({ A: "excused" });
    await tapRow(w, "C", "present");
    await w.apply({ t: "clearAll" });
    await w.apply({ t: "markAll" });
    await answered(w);
    await w.apply({ t: "checkBack" });
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B"), dbOf(w, "C")]).toEqual(["present", "present", "present"]);
    await finish(w);
  });

  it("saiu da chamada com a internet lenta e uma marcação na fila: a fila lê o banco e a manda de lá mesmo", async () => {
    const w = await scenario({}, true);
    await tapRow(w, "A", "present");
    await tapRow(w, "B", "absent");
    await tapRow(w, "C", "present");
    await w.apply({ t: "time", ms: 3_000 });
    await w.apply({ t: "leave" });
    await other(w, "C", "excused");
    await w.apply({ t: "fast", k: 0 });
    await w.apply({ t: "checkBack" });
    // Antes: a do B ficava no aparelho até a pessoa voltar à chamada.
    expect(w.calls.at(-1)!.marks.map((m) => m.studentId)).toEqual([id(w, "B")]);
    await answered(w);
    expect([dbOf(w, "B"), dbOf(w, "C")]).toEqual(["absent", "excused"]);
    expect(rowOf(w, "C")).toMatchObject({ failure: { status: "present", unsent: true } });
    await finish(w);
  });

  it("Remover avulso que esperou na fila também sai depois da leitura, se ninguém mexeu no aluno", async () => {
    const w = await scenario({ G: "present" });
    await tapRow(w, "A", "present");
    await w.apply({ t: "removeDropIn", k: 0 });
    await w.apply({ t: "time", ms: 4_000 });
    await w.apply({ t: "fast", k: 0 });
    await w.apply({ t: "checkBack" });
    await answered(w);
    // Antes: ela voltava à linha, e a tela dizia que não tinha conseguido falar com o servidor.
    expect(dbOf(w, "G")).toBeNull();
    expect(rowOf(w, "G")).toBeUndefined();
    await finish(w);
  });

  it("fechou com uma marcação parada, e a página nova ainda não veio: nada sai sozinho para a chamada fechada, e o toque da pessoa troca a falta", async () => {
    const w = await scenario();
    await lostTap(w, "B", "present");
    await w.apply({ t: "close" });
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B")]).toEqual(["absent", "absent"]);
    // A tela ainda é a da chamada aberta: a leitura vê que ela fechou, e não libera nada.
    const before = records(w);
    await readNow(w);
    expect(records(w)).toBe(before);
    await tapRow(w, "A", "present");
    await answered(w);
    expect(dbOf(w, "A")).toBe("present");
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: null });
    expect(rowOf(w, "B")).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    await finish(w);
    expect(dbOf(w, "B")).toBe("absent");
  });

  it("Fechar chamada preso é cortado em 20 segundos, e a tela destrava; se ele chegou, a leitura seguinte mostra a chamada fechada", async () => {
    const w = await scenario();
    w.cutArrives = () => true;
    await w.apply({ t: "close" });
    expect(w.canUi()).toBe(false);
    await w.apply({ t: "time", ms: 21_000 });
    // Antes: "Fechando…" enquanto o navegador segurasse o pedido, com a lista parada.
    expect(w.canUi()).toBe(true);
    await w.apply({ t: "process" });
    expect(dbOf(w, "A")).toBe("absent");
    await readNow(w);
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(w.state()!.closed).toBe(true);
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", fromClosing: true });
    await finish(w);
  });

  it("Fechar chamada com outra conta conectada: o servidor recusa, ninguém leva falta, e na volta ela fecha", async () => {
    const w = await scenario();
    w.sessionUser = OTHER_USER;
    await w.apply({ t: "close" });
    await answered(w);
    // Antes: a chamada fechava, e as faltas ficavam em nome de quem entrou depois.
    expect(w.sessionStatus).toBe("open");
    expect(dbOf(w, "A")).toBeNull();
    expect(w.canUi()).toBe(true);
    w.sessionUser = w.user;
    await w.apply({ t: "close" });
    await answered(w);
    expect(w.sessionStatus).toBe("closed");
    expect(dbOf(w, "A")).toBe("absent");
    await finish(w);
  });

  it("Falta por engano e Presente de novo, sem resposta: a tela manda o Presente mesmo com ele no banco, e a Falta que chega depois é ignorada", async () => {
    const w = await scenario({ A: "present" });
    await lostTap(w, "A", "absent"); // #1: vai chegar só no fim
    await lostTap(w, "A", "present");
    await readNow(w); // o banco ainda mostra Presente
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", sync: "pending" });
    await answered(w);
    // Antes: a falha saía aqui, sem envio, e a Falta que chegasse depois vencia em silêncio.
    arriveAfterCut(w, 1);
    expect(dbOf(w, "A")).toBe("present");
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
    await w.apply({ t: "netFail", k: k(w, lastCall(w)) }); // as outras saem, e o sinal cai de novo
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

  it("a falta que outra pessoa marcou, e só depois fechou a chamada, sem esta tela ver nada: Tentar todas também não a troca", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "present");
    await lostTap(w, "B", "present");
    await lostTap(w, "C", "present");
    await other(w, "A", "absent"); // de propósito
    await w.apply({ t: "extClose" });
    await w.apply({ t: "rerender" });
    await w.apply({ t: "render" });
    await w.apply({ t: "deliver" });
    expect(rowOf(w, "A")).toMatchObject({ shown: "absent", failure: { system: "changed" } });
    for (const key of ["B", "C"])
      expect(rowOf(w, key)).toMatchObject({ shown: "absent", failure: { system: "closed" } });
    await w.apply({ t: "retryAll" });
    await answered(w);
    // Antes: as três faltas eram iguais para a tela, e a de Ana virava Presente sem ninguém perguntar.
    expect([dbOf(w, "A"), dbOf(w, "B"), dbOf(w, "C")]).toEqual(["absent", "present", "present"]);
    await finish(w);
  });

  it("Tentar de novo na linha lê o banco antes: com o aluno mudado, pergunta em vez de mandar, e o segundo toque troca", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "absent");
    await other(w, "A", "present");
    const before = records(w);
    // Nenhuma leitura desde a queda: a linha ainda não pergunta.
    expect(rowOf(w, "A")!.failure!.system).toBeUndefined();
    await w.apply({ t: "retry", k: 0 });
    // Antes: a Falta saía aqui e apagava o Presente, sem aviso.
    expect(records(w)).toBe(before);
    expect(dbOf(w, "A")).toBe("present");
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: { system: "changed" } });
    await w.apply({ t: "retry", k: 0 });
    await answered(w);
    expect(dbOf(w, "A")).toBe("absent");
    await finish(w);
  });

  it("Tentar de novo depois de a primeira ter chegado e outra pessoa ter trocado: a tela não diz que salvou o que o banco ignoraria", async () => {
    const w = await scenario({}, true);
    await unheardTap(w, "A", "absent");
    await other(w, "A", "present");
    const before = records(w);
    await w.apply({ t: "retry", k: 0 });
    // Antes: saía com o mesmo seq, o banco a ignorava, e a linha dizia "Salvo" com Falta.
    expect(records(w)).toBe(before);
    expect(rowOf(w, "A")).toMatchObject({ shown: "present", failure: { system: "changed" } });
    await finish(w);
  });

  it("a aula foi cancelada e reaberta em outro aparelho sem esta tela ver: a marcação de antes não entra sozinha, e um toque a manda", async () => {
    const w = await scenario({}, true);
    await lostTap(w, "A", "present");
    await lostTap(w, "B", "absent");
    await w.apply({ t: "extRedo" });
    const before = records(w);
    await readNow(w);
    // Antes: as duas eram gravadas na aula reaberta.
    expect(records(w)).toBe(before);
    expect(rowOf(w, "A")).toMatchObject({ shown: null, failure: { system: "reopened" } });
    // Recarregar também não as solta.
    await w.apply({ t: "reload", s: 1 });
    await w.apply({ t: "readBack" });
    expect(records(w)).toBe(before);
    expect(w.db.size).toBe(0);
    await w.apply({ t: "retryAll" });
    await answered(w);
    expect([dbOf(w, "A"), dbOf(w, "B")]).toEqual(["present", "absent"]);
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
      what: "avulso desfeito, incluído de novo e recusado sai da tela, com a inclusão antiga cortada",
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
      what: "recarregar com Remover avulso a caminho e a inclusão perdida: a inclusão antiga não reaparece como salva",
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
      what: "marcação mais nova recusada com a mais velha cortada: a linha mostra a falha, sem desistir nem parecer salva",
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
  ];

  for (const c of cases) {
    it(`semente ${c.seed} (${c.cfg.name}): ${c.what}`, async () => {
      const { world } = await run(c.cfg, c.seed, c.trace, true);
      expect(world.violation, world.log.join("\n")).toBeNull();
    });
  }
});
