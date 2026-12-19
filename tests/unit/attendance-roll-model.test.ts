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
// - I4 (ordem): nenhuma marcação mais velha da aba vence uma mais nova no banco, nem depois de uma
//   navegação que tira a requisição presa da fila do Next (rodada 2, ROLL2-01).
// - I5 (a fila nunca trava): quando toda requisição termina, a fila esvazia: nenhuma linha fica
//   "Salvando…" nem com requisição contada como no ar.
//
// A exploração também confere a cobertura (MIN_COVERAGE): requisições presas, resultados tardios
// (gravados, recusados e sem resposta), isolamento depois do tempo-limite, navegações que tiram uma
// gravação da fila do Next, voltas com o retrato do cache, aula cancelada e fechada. Se o gerador
// deixar de visitar essas situações, o teste falha em vez de passar sem provar nada.
//
// Fora do modelo, de propósito (decisão pendente, ROLL3-02 e ROLL3-03): resposta perdida de uma
// marcação gravada com uma página da chamada em trânsito, e servidor processando fora da ordem de
// chegada. Só um número de requisição por aba, gravado no banco e devolvido no retrato, resolve
// esses dois; sem ele, o modelo os acusaria sempre (ver canLoseResponse em roll-world.ts).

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
  rng,
  type SenderTap,
  settle,
  STATUSES,
  World,
} from "./support/roll-world";

// ---------------------------------------------------------------- exploração por sementes

const CONFIGS: ModelConfig[] = [
  // Rede limpa (a conexão cai antes de a requisição chegar ou depois de o servidor processar),
  // servidor na ordem de chegada, navegação, voltar do navegador, aula cancelada, avulsos.
  { name: "núcleo", external: false, steps: 60, firstSeed: 1, seeds: 600 },
  // O mesmo com outro aparelho (marca, arquiva, fecha a chamada) e o prazo de 48 h do professor.
  { name: "outro aparelho", external: true, steps: 60, firstSeed: 10_001, seeds: 350 },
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

/** Situações que a exploração precisa visitar (senão ela não prova nada sobre elas). */
const MIN_COVERAGE: Record<string, number> = {
  "fila:hang:sem-resposta": 200,
  "fila:late:ok": 80,
  "fila:late:recusa": 10,
  "fila:late:sem-resposta": 20,
  "isolamento-depois-do-tempo-limite": 5,
  "fila:answer:recusa": 50,
  "fila:answer:sem-resposta": 100,
  "navegacao-descarta:record": 100,
  "monta:voltar do navegador, retrato do cache": 50,
  "monta:link, retrato novo": 200,
  "servidor-processa-acao-descartada": 50,
  "servidor:cancel:ok": 3,
  "servidor:close:ok": 20,
  rebase: 100,
};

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
      if (!cfg.external) {
        for (const [key, min] of Object.entries(MIN_COVERAGE)) {
          expect(stats[key] ?? 0, `cobertura: ${key}`).toBeGreaterThanOrEqual(min);
        }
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

  it("ROLL2-01: Falta presa, Presente tocado e um link; a Falta tardia não vence o Presente", async () => {
    const w = await scenario({ A: "present" });
    await tapRow(w, "A", "absent"); // #1 fica preso
    await w.apply({ t: "time", ms: 21_000 }); // tempo-limite: falha em dúvida, requisição no ar
    expect(rowOf(w, "A")).toMatchObject({ sync: "failed", hung: 1, failure: { unsure: true } });
    expect(failureTitle(rowOf(w, "A")!.failure!)).toBe("Sem confirmação: Falta.");
    await tapRow(w, "A", "present");
    await w.apply({ t: "leave" }); // a navegação tira #1 da cabeça da fila do Next
    // A fila da chamada espera a presa: o Presente não sai antes dela.
    expect(w.calls.filter((c) => c.kind === "record")).toHaveLength(1);
    await w.apply({ t: "fast", k: k(w, 1) }); // a Falta grava, tarde
    expect(dbOf(w, "A")).toBe("absent");
    await w.apply({ t: "fast", k: k(w, lastCall(w)) }); // e só então o Presente
    expect(dbOf(w, "A")).toBe("present");
    await finish(w);
    expect(rowOf(w, "A")).toMatchObject({
      shown: "present",
      saved: "present",
      failure: null,
      hung: 0,
    });
  });

  it("ROLL2-03: com uma requisição presa, a marcação seguinte espera na fila, sem virar falha sem ter saído", async () => {
    const w = await scenario();
    await tapRow(w, "A", "absent");
    await w.apply({ t: "time", ms: 21_000 });
    await tapRow(w, "B", "present");
    await w.apply({ t: "time", ms: 300_000 });
    const st = w.state()!;
    expect(rollHasHung(st)).toBe(true);
    expect(rowOf(w, "B")).toMatchObject({ sync: "pending", failure: null });
    expect(w.calls.filter((c) => c.kind === "record")).toHaveLength(1);
    // A linha presa não oferece "Tentar de novo" (só a poria na fila atrás dela).
    expect(rollSync(st)).toMatchObject({ pending: 1, failed: 1 });
    await w.apply({ t: "fast", k: k(w, 1) });
    await w.apply({ t: "fast", k: k(w, lastCall(w)) });
    await finish(w);
    expect(dbOf(w, "A")).toBe("absent");
    expect(dbOf(w, "B")).toBe("present");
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
