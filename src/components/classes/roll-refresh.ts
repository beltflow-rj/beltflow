import { marksPath } from "@/components/classes/roll-send";
import { type RollGroupsInput, type RollState, rollSync } from "@/components/classes/roll-state";
import type { SessionStatus } from "@/lib/classes/domain";

// A mesma chamada em dois aparelhos: a tela busca de tempos em tempos o que o banco tem e mostra a
// marcação que outra pessoa mudou. É uma leitura à parte (GET no caminho próprio das marcações), e
// não router.refresh(): com a conexão ruim do tatame, o refresh que falha recarrega a aba, e uma
// leitura presa seguraria "Fechar chamada" na fila do Next. Aqui, a leitura que falha não muda
// nada, e a próxima tenta de novo. A que dá certo prova que há internet e sessão, e é ela que manda
// de novo o que ficou parado: o "online" do navegador só a adianta, porque um Wi-Fi sem internet
// também é "online". Sem React (testado em tests/unit/attendance-roll-refresh.test.ts).

/** Com a chamada aberta e à vista, de quanto em quanto tempo a tela confere o banco. */
export const ROLL_REFRESH_MS = 45_000;
/** Quanto tempo a leitura espera a resposta antes de desistir. */
export const ROLL_REFRESH_TIMEOUT_MS = 10_000;
/**
 * O envio sozinho espera este tempo sem toque na lista: quando as falhas somem, as linhas sobem, e o
 * toque seguinte cairia no aluno errado.
 */
export const ROLL_CALM_MS = 3_000;

/** O que o banco tem da chamada, lido no instante `renderedAt` do servidor. */
export type RollSnapshot = {
  userId: string;
  renderedAt: number;
  status: SessionStatus;
  groups: RollGroupsInput;
  /** Com `tabId` no pedido: o maior seq dessa aba que o banco já tinha aplicado em cada aluno. */
  clock?: Record<string, number>;
};

/** Nada a caminho do banco (na fila ou no ar): só assim a tela busca um retrato novo. */
export function rollIsQuiet(state: RollState): boolean {
  return rollSync(state).pending === 0;
}

/**
 * Lê a chamada. `tabId`: pede também o relógio dessa aba (needsTabClock). null: o servidor respondeu,
 * mas a leitura não vale (a sessão acabou ou é de outro usuário, ou não vê esta chamada). Falha de
 * rede, erro do servidor ou resposta estranha: rejeita.
 */
export async function fetchRollSnapshot(
  slug: string,
  sessionId: string,
  userId: string,
  signal: AbortSignal,
  tabId: string | null = null,
): Promise<RollSnapshot | null> {
  const path = marksPath(slug, sessionId);
  const response = await fetch(tabId ? `${path}?tab=${tabId}` : path, {
    credentials: "same-origin",
    cache: "no-store",
    // Sem sessão, a resposta manda para o login: não segue, e conta como resposta.
    redirect: "manual",
    signal,
  });
  if (response.type === "opaqueredirect" || [401, 403, 404].includes(response.status)) return null;
  if (!response.ok) throw new Error("Sem leitura.");
  const body = (await response.json()) as RollSnapshot | null;
  const lists = body?.groups;
  if (
    typeof body?.renderedAt !== "number" ||
    !lists ||
    ![lists.main, lists.onLeave, lists.dropIns, lists.others].every(Array.isArray)
  ) {
    throw new Error("Resposta inválida.");
  }
  return body.userId === userId ? body : null;
}

/** O que ficou parado na tela e pode sair sem ninguém tocar. */
export type ParkedMarks = {
  /** Há o que mandar agora? */
  waiting: () => boolean;
  /** Quanto falta (ms) para a lista ficar ROLL_CALM_MS sem toque. Zero ou menos: já está parada. */
  calmIn: () => number;
  send: () => void;
};

/**
 * Como terminou uma leitura:
 * - "shown": está na tela;
 * - "crossed": cruzou com um envio ou com uma página mais nova, e não vale;
 * - "refreshing": a aula foi fechada, cancelada ou reaberta, e a página inteira se atualiza;
 * - "denied": o servidor não deixa esta sessão ler a chamada;
 * - "unreachable": não houve resposta.
 */
export type ReadResult = "shown" | "crossed" | "refreshing" | "denied" | "unreachable";

export type RollWatch = {
  stop: () => void;
  /** Lê já, como as leituras de sempre: depois dela, sai o que ficou parado. */
  check: () => void;
  /** Lê já, para quem vai decidir com o resultado. Com uma leitura no ar, é ela. */
  read: () => Promise<ReadResult>;
};

/** Quantas leituras um botão faz, no máximo, quando elas cruzam com toques na lista. */
const READ_ATTEMPTS = 3;

/**
 * Lê o banco com a fila vazia (`idle`), para um botão decidir com o que ele tem agora. A leitura que
 * cruzou com um toque não vale: lê de novo.
 */
export async function readWhenIdle(
  read: () => Promise<ReadResult>,
  idle: () => Promise<void>,
): Promise<ReadResult> {
  let result: ReadResult = "crossed";
  for (let i = 0; i < READ_ATTEMPTS && result === "crossed"; i += 1) {
    await idle();
    result = await read();
  }
  return result;
}

/**
 * Chama `read` quando a pessoa volta para a aba, quando a conexão volta e, com `everyMs`, de tempos
 * em tempos. Só com a aba à vista e conexão, uma leitura por vez. A que falha não avisa ninguém.
 * Depois da que vale, manda o que ficou parado (`parked`) uma vez, com a lista parada; com toque há
 * pouco, espera a pausa e lê de novo, porque a de antes já ficou velha para dizer que ninguém mudou
 * os alunos.
 */
export function watchRoll(
  read: (signal: AbortSignal) => Promise<ReadResult>,
  { everyMs, parked }: { everyMs: number | null; parked?: ParkedMarks },
): RollWatch {
  let current: { controller: AbortController; done: Promise<ReadResult> } | null = null;
  let calm: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  async function attempt(controller: AbortController): Promise<ReadResult> {
    const timeout = setTimeout(() => controller.abort(), ROLL_REFRESH_TIMEOUT_MS);
    try {
      return await read(controller.signal);
    } catch {
      // Sem conexão ou sem resposta: a tela fica como está, e a próxima leitura tenta de novo.
      return "unreachable";
    } finally {
      clearTimeout(timeout);
      current = null;
    }
  }

  function run(): Promise<ReadResult> {
    if (current) return current.done;
    if (stopped || document.visibilityState !== "visible" || navigator.onLine === false) {
      return Promise.resolve("unreachable");
    }
    const controller = new AbortController();
    const done = attempt(controller);
    current = { controller, done };
    return done;
  }

  async function check() {
    if ((await run()) === "shown" && !stopped) sendParked();
  }

  function sendParked() {
    clearTimeout(calm);
    if (!parked?.waiting()) return;
    const wait = parked.calmIn();
    if (wait <= 0) parked.send();
    else calm = setTimeout(() => (parked.calmIn() > 0 ? sendParked() : void check()), wait);
  }

  const onEvent = () => void check();
  document.addEventListener("visibilitychange", onEvent);
  window.addEventListener("online", onEvent);
  const timer = everyMs === null ? null : setInterval(onEvent, everyMs);
  return {
    check: onEvent,
    read: run,
    stop: () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onEvent);
      window.removeEventListener("online", onEvent);
      if (timer !== null) clearInterval(timer);
      clearTimeout(calm);
      current?.controller.abort();
    },
  };
}
