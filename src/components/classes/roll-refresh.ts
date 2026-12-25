import { marksPath } from "@/components/classes/roll-send";
import {
  type RollGroupsInput,
  rollHasHung,
  type RollState,
  rollSync,
} from "@/components/classes/roll-state";
import type { SessionStatus } from "@/lib/classes/domain";

// A mesma chamada em dois aparelhos: a tela busca de tempos em tempos o que o banco tem e mostra a
// marcação que outra pessoa mudou. É uma leitura à parte (GET no caminho próprio das marcações), e
// não router.refresh(): com a conexão ruim do tatame, o refresh que falha recarrega a aba, e uma
// leitura presa seguraria "Fechar chamada" na fila do Next. Aqui, a leitura que falha não muda
// nada, e a próxima tenta de novo. Sem React (testado em tests/unit/attendance-roll-refresh.test.ts).

/** Com a chamada aberta e à vista, de quanto em quanto tempo a tela confere o banco. */
export const ROLL_REFRESH_MS = 45_000;
/** Quanto tempo a leitura espera a resposta antes de desistir. */
export const ROLL_REFRESH_TIMEOUT_MS = 10_000;

/** O que o banco tem da chamada, lido no instante `renderedAt` do servidor. */
export type RollSnapshot = {
  userId: string;
  renderedAt: number;
  status: SessionStatus;
  groups: RollGroupsInput;
  /** Com `tabId` no pedido: o maior seq dessa aba que o banco já tinha aplicado em cada aluno. */
  clock?: Record<string, number>;
};

/** Nada a caminho do banco (na fila, no ar ou preso): só assim a tela busca um retrato novo. */
export function rollIsQuiet(state: RollState): boolean {
  return rollSync(state).pending === 0 && !rollHasHung(state);
}

/**
 * Lê a chamada. `tabId`: pede também o relógio dessa aba (needsTabClock). null: a leitura não vale
 * (sem acesso, ou a sessão da aba é de outro usuário). Falha de rede, redirecionamento para o login
 * ou resposta estranha: rejeita.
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
    redirect: "error",
    signal,
  });
  if (!response.ok) return null;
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

/**
 * Chama `check` quando a pessoa volta para a aba, quando a conexão volta e, com `everyMs`, de tempos
 * em tempos. Só com a aba à vista e conexão, uma leitura por vez. `now`: confere também ao começar.
 * A leitura que falha não avisa ninguém. Devolve como parar tudo e como conferir já (`check`).
 */
export function watchRoll(
  check: (signal: AbortSignal) => Promise<void>,
  { everyMs, now = false }: { everyMs: number | null; now?: boolean },
): { stop: () => void; check: () => void } {
  let current: AbortController | null = null;

  async function run() {
    if (current || document.visibilityState !== "visible" || navigator.onLine === false) return;
    const controller = new AbortController();
    current = controller;
    const timeout = setTimeout(() => controller.abort(), ROLL_REFRESH_TIMEOUT_MS);
    try {
      await check(controller.signal);
    } catch {
      // Sem conexão ou sem resposta: a tela fica como está, e a próxima leitura tenta de novo.
    } finally {
      clearTimeout(timeout);
      current = null;
    }
  }

  const onEvent = () => void run();
  document.addEventListener("visibilitychange", onEvent);
  window.addEventListener("online", onEvent);
  const timer = everyMs === null ? null : setInterval(onEvent, everyMs);
  if (now) onEvent();
  return {
    check: onEvent,
    stop: () => {
      document.removeEventListener("visibilitychange", onEvent);
      window.removeEventListener("online", onEvent);
      if (timer !== null) clearInterval(timer);
      current?.abort();
    },
  };
}
