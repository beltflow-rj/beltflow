import "server-only";

/** O tempo mínimo da resposta: o cadastro que manda e-mail leva uns 90 ms no banco local, e mais com o correio da nuvem. */
export const EVEN_TIME_MS = 2_000;
/** A variação somada a cada resposta: sem ela, um atraso sempre igual ainda se compara. */
export const EVEN_TIME_SPREAD_MS = 250;

/**
 * Faz `run` responder no mesmo tempo para qualquer e-mail. A frase já era igual, mas quem não tem conta recebia a
 * resposta depois, porque só aí sai um e-mail, e medir o tempo dizia quem tem. Passado o mínimo (o correio demorou), a
 * resposta sai no múltiplo seguinte dele. É só uma espera deste pedido: os outros seguem.
 */
export async function evenTime<T>(run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await run();
  } finally {
    const spent = performance.now() - start;
    const until = Math.max(1, Math.ceil(spent / EVEN_TIME_MS)) * EVEN_TIME_MS;
    const wait = until - spent + Math.random() * EVEN_TIME_SPREAD_MS;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}
