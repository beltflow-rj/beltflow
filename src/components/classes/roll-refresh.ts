import { marksPath } from "@/components/classes/roll-send";
import {
  type Denial,
  ROLL_FRESH_MS,
  type RollGroupsInput,
  type RollState,
  rollSync,
} from "@/components/classes/roll-state";
import type { SessionStatus } from "@/lib/classes/domain";
import { ROLL_USER_HEADER } from "@/lib/classes/paths";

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
 * Com marcação parada, a leitura e o envio sozinhos esperam este tempo sem toque na lista: quando uma
 * falha some, as linhas sobem, e o toque seguinte cairia no aluno errado.
 */
export const ROLL_CALM_MS = 3_000;
/**
 * O dedo sem dar sinal por este tempo não está mais na lista. O botão tocado pode sair da tela antes de o
 * dedo subir, e aí o navegador não avisa: sem o limite, a lista nunca mais ficaria parada.
 */
const FINGER_MAX_MS = 30_000;
/**
 * Quanto tempo (ms) depois de as linhas andarem um toque ainda é o que já vinha a caminho da linha de antes: o
 * mesmo que a pergunta de uma linha precisa na tela para o toque seguinte ser a resposta dela (RollCall).
 */
export const ROLL_JUMP_MS = 1_000;

/**
 * Os botões que um toque perdido estragaria. Os que gravam na hora: as marcações, "Remover avulso", "Incluir",
 * "Marcar todos presentes" e o "Tentar de novo" da linha que pergunta. E "Entendi", que tira da tela a marcação que
 * não entrou.
 */
export const MARK_BUTTONS = 'button[id^="roll-"], [data-marks]';
/** Um lugar na tela (DOMRect). */
type Spot = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
const holds = (spot: Spot | undefined, x: number, y: number) =>
  spot !== undefined && x >= spot.left && x <= spot.right && y >= spot.top && y <= spot.bottom;
/** Onde está agora cada um desses botões. */
export function markSpots(): Map<Element, Spot> {
  const buttons = [...document.querySelectorAll(MARK_BUTTONS)];
  return new Map(buttons.map((button) => [button, button.getBoundingClientRect()]));
}

/**
 * Os toques na lista: o dedo, o mouse e o teclado. `waiting`: o toque é no botão que já está lendo o banco.
 * É de quem espera a resposta com pressa, e não de quem voltou a marcar.
 */
export function listTouches() {
  let touched = Number.NEGATIVE_INFINITY;
  /** O último toque, ou a página rolando: o embalo continua depois de o dedo subir. */
  let moved = Number.NEGATIVE_INFINITY;
  /** Quando o dedo desceu pela última vez. */
  let pressed = Number.NEGATIVE_INFINITY;
  /** As vezes em que as linhas andaram há pouco. A segunda não apaga a primeira: o toque pode ser de antes das duas. */
  let jumps: { at: number; before: ReadonlyMap<Element, Spot> }[] = [];
  let fingers = 0;
  function note(waiting = false) {
    moved = performance.now();
    if (!waiting) touched = moved;
  }
  function calmIn(): number {
    const still = performance.now() - moved;
    return fingers > 0 && still < FINGER_MAX_MS ? ROLL_CALM_MS : ROLL_CALM_MS - still;
  }
  return {
    note,
    /** O dedo, ou o botão do mouse, desceu: o toque é de agora, e não de quando ele subir (strays). */
    press(waiting = false) {
      note(waiting);
      pressed = moved;
    },
    /** Outra chamada entrou na tela: o dedo que a de antes não viu subir não conta nela. */
    reset() {
      touched = moved = pressed = Number.NEGATIVE_INFINITY;
      jumps = [];
      fingers = 0;
    },
    /** Um dedo encostou ou subiu: quantos ficaram na tela. */
    hold(count: number, waiting = false) {
      fingers = count;
      note(waiting);
    },
    /** A página rolou, pela pessoa ou pela própria tela (o foco num botão mais abaixo). */
    scrolled() {
      moved = performance.now();
    },
    /** A pessoa voltou à lista depois deste instante (performance.now)? */
    since: (instant: number) => touched > instant,
    /** Quanto falta (ms) para a lista ficar ROLL_CALM_MS sem toque. Com o dedo nela, falta tudo. */
    calmIn,
    /**
     * Quanto falta (ms) para mexer nas linhas com o que chegou em `arrived` (performance.now): a pausa conta
     * também da chegada. O dedo já pode estar a caminho sem toque nenhum antes, como em quem acabou de
     * desbloquear o celular.
     */
    settlesIn: (arrived: number) => Math.max(calmIn(), arrived + ROLL_CALM_MS - performance.now()),
    /**
     * As linhas vão andar agora sem ninguém ter tocado: um aviso abre ou sai, um aluno entra na lista.
     * `before`: onde está, até este instante, cada botão que um toque perdido estragaria (markSpots).
     */
    jump(before: ReadonlyMap<Element, Spot>) {
      const now = performance.now();
      jumps = [...jumps.filter(({ at }) => now - at < ROLL_JUMP_MS), { at: now, before }];
    },
    /**
     * O toque neste ponto já vinha a caminho de outra coisa quando elas andaram? Não, se o ponto já era deste
     * botão: o toque é dele mesmo. `button` nulo: ele caiu fora dos botões, e vinha para um se o ponto era de um.
     */
    strays(button: Element | null, x: number, y: number): boolean {
      return jumps.some(({ at, before }) => {
        const since = (pressed >= at ? pressed : performance.now()) - at;
        if (since >= ROLL_JUMP_MS) return false;
        if (button) return !holds(before.get(button), x, y);
        return [...before.values()].some((spot) => holds(spot, x, y));
      });
    },
    /** Espera a lista parar. */
    async calm() {
      for (let wait = calmIn(); wait > 0; wait = calmIn()) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    },
  };
}

/**
 * Os toques na chamada que está na tela. Um lugar só, fora dela: o aviso do layout, em cima da lista, também
 * a empurra (unsaved-rolls-notice.tsx).
 */
export const rollTouches = listTouches();

/** O que o banco tem da chamada, lido no instante `renderedAt` do servidor. */
export type RollSnapshot = {
  userId: string;
  renderedAt: number;
  status: SessionStatus;
  /** A última mudança da aula (SessionRoll: changedAt). */
  changedAt: string;
  groups: RollGroupsInput;
  /** Com `tabId` no pedido: o maior seq dessa aba que o banco já tinha aplicado em cada aluno. */
  clock?: Record<string, number>;
};

/** Nada a caminho do banco (na fila ou no ar): só assim a tela busca um retrato novo. */
export function rollIsQuiet(state: RollState): boolean {
  return rollSync(state).pending === 0;
}

/**
 * Lê a chamada. `tabId`: pede também o relógio dessa aba (needsTabClock). O servidor respondeu, mas não
 * deixa ler: devolve por quê. Falha de rede, erro do servidor ou resposta estranha: rejeita.
 */
export async function fetchRollSnapshot(
  slug: string,
  sessionId: string,
  userId: string,
  signal: AbortSignal,
  tabId: string | null = null,
): Promise<RollSnapshot | Denial> {
  const path = marksPath(slug, sessionId);
  const response = await fetch(tabId ? `${path}?tab=${tabId}` : path, {
    headers: { [ROLL_USER_HEADER]: userId },
    credentials: "same-origin",
    cache: "no-store",
    // Sem sessão, a resposta manda para o login: não segue, e conta como resposta.
    redirect: "manual",
    signal,
  });
  if (response.type === "opaqueredirect" || response.status === 401) return "signed_out";
  if (response.status === 409) return "other_account";
  if ([403, 404].includes(response.status)) return "no_access";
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
  return body.userId === userId ? body : "other_account";
}

/** As marcações paradas na tela, e as que ela ainda não sabe se valeram (needsReading). */
export type ParkedMarks = {
  /** Há alguma? */
  waiting: () => boolean;
  /** Quanto falta (ms) para a lista ficar ROLL_CALM_MS sem toque. Zero ou menos: já está parada. */
  calmIn: () => number;
  /** Manda as que podem sair sem ninguém tocar. */
  send: () => void;
};

/**
 * Como terminou uma leitura:
 * - "shown": está na tela;
 * - "crossed": cruzou com um envio, com uma página mais nova ou com um toque na lista, e não vale;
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
  /** A última leitura demorou mais de ROLL_FRESH_MS: enquanto ela voltava, outra pessoa pode ter marcado. */
  wasSlow: () => boolean;
};

/** Quantas leituras um botão faz, no máximo, quando elas cruzam com toques na lista. */
const READ_ATTEMPTS = 3;
/**
 * As de "Tentar de novo" e "Tentar todas", que esperam a pessoa parar de marcar entre uma e outra. Com
 * poucas, numa internet lenta, o botão parava calado, sem ter mandado nada.
 */
export const RETRY_ATTEMPTS = 50;

/**
 * Lê o banco com a fila vazia (`idle`), para um botão decidir com o que ele tem agora. A leitura que
 * cruzou com um toque não vale: espera e lê de novo. A lenta (`wasSlow`) também, uma vez, como em watchRoll.
 */
export async function readWhenIdle(
  read: () => Promise<ReadResult>,
  idle: () => Promise<void>,
  { attempts = READ_ATTEMPTS, wasSlow = () => false }: ReadOptions = {},
): Promise<ReadResult> {
  let result: ReadResult = "crossed";
  let trustSlow = false;
  for (let i = 0; i < attempts; i += 1) {
    await idle();
    result = await read();
    if (result === "shown" && !trustSlow && wasSlow()) trustSlow = true;
    else if (result !== "crossed") return result;
  }
  return result;
}

type ReadOptions = { attempts?: number; wasSlow?: () => boolean };

/**
 * Chama `read` quando a pessoa volta para a aba, quando a conexão volta e, com `everyMs`, de tempos
 * em tempos. Só com a aba à vista e conexão, uma leitura por vez. A que falha não avisa ninguém.
 * Depois da que vale, manda o que ficou parado (`parked`), uma vez. Com marcação parada e toque há
 * pouco na lista, espera a pausa antes de ler; com toque durante a leitura, espera e lê de novo,
 * porque ela já ficou velha para dizer que ninguém mudou os alunos. A que passou de ROLL_FRESH_MS
 * também: mostra o que veio e lê mais uma vez. Se demorar de novo, a internet é lenta assim, nenhuma
 * leitura volta antes, e a segunda libera: senão, o que ficou parado nunca sairia sozinho.
 */
export function watchRoll(
  read: (signal: AbortSignal) => Promise<ReadResult>,
  { everyMs, parked }: { everyMs: number | null; parked?: ParkedMarks },
): RollWatch {
  let current: { controller: AbortController; done: Promise<ReadResult> } | null = null;
  /** Quanto demorou a última leitura (ms). */
  let took = 0;
  let calm: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  async function attempt(controller: AbortController): Promise<ReadResult> {
    const timeout = setTimeout(() => controller.abort(), ROLL_REFRESH_TIMEOUT_MS);
    const started = performance.now();
    try {
      return await read(controller.signal);
    } catch {
      // Sem conexão ou sem resposta: a tela fica como está, e a próxima leitura tenta de novo.
      return "unreachable";
    } finally {
      clearTimeout(timeout);
      took = performance.now() - started;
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
    for (let i = 0; i < 2; i += 1) {
      if (stopped || waitForCalm()) return;
      const result = await run();
      if (stopped || waitForCalm()) return;
      if (result !== "shown" || !parked?.waiting()) return;
      if (took <= ROLL_FRESH_MS || i > 0) {
        parked.send();
        return;
      }
    }
  }

  /** Há marcação parada, e a pessoa ainda toca na lista: confere quando ela parar. */
  function waitForCalm(): boolean {
    clearTimeout(calm);
    const wait = parked?.waiting() ? parked.calmIn() : 0;
    if (wait <= 0) return false;
    calm = setTimeout(onEvent, wait);
    return true;
  }

  const onEvent = () => void check();
  document.addEventListener("visibilitychange", onEvent);
  window.addEventListener("online", onEvent);
  const timer = everyMs === null ? null : setInterval(onEvent, everyMs);
  return {
    check: onEvent,
    read: run,
    wasSlow: () => took > ROLL_FRESH_MS,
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
