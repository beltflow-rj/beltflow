import {
  isAcademyPath,
  leaveWarningCounts,
  unsavedLeaveMessage,
  unsavedText,
} from "@/components/classes/roll-state";
import type { UnsavedRoll } from "@/components/classes/roll-store";

// Pergunta antes de seguir um link do app com marcação de chamada que falhou ou ainda está a
// caminho (unsaved-rolls-notice.tsx registra o clique nas páginas da academia). Uma regra só para
// a chamada na tela e para as que já saíram dela: dentro da academia, só a falha da chamada na
// tela pergunta (as outras já estão no aviso do topo); para fora da academia, onde o aviso não
// aparece, pergunta também o que está a caminho. Ir para a própria chamada nunca pergunta. Sem internet,
// qualquer link da chamada pergunta, também sem nada parado: ele leva à tela de erro do navegador.

/**
 * Clique que leva a outra página do app sem abrir aba nova (link do topo, menu, card, aviso).
 * Devolve o endereço de destino; null quando o clique não sai da página. Outro site fica com o
 * beforeunload do navegador.
 */
export function leavingTo(event: MouseEvent): URL | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return null;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  // Link que a própria chamada oferece para resolver a falha ("Entrar de novo"): navegação suave,
  // a memória da aba fica, e a pessoa volta à chamada depois. Perguntar "Sair da chamada?" aí
  // seria contra o que ela acabou de pedir.
  if (link.dataset.leaveGuard === "skip") return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  return url.pathname !== window.location.pathname || url.search !== window.location.search
    ? url
    : null;
}

/**
 * A pergunta de um link com a chamada na tela e o aparelho sem internet. A de sempre prometeria um aviso no
 * topo da página seguinte, que não abre.
 */
export const OFFLINE_LEAVE_QUESTION =
  "Você está sem internet. A chamada só abre de novo quando ela voltar. Sair mesmo assim?";

/**
 * A pergunta antes de seguir um link para `pathname`, pelas chamadas da aba que são da academia
 * `slug` e do usuário `userId` (as de outro usuário nunca contam). Vazio: não pergunta.
 */
export function leaveQuestion(
  pathname: string,
  scope: { slug: string; userId: string },
  rolls: readonly UnsavedRoll[],
): string {
  const counts = { refused: 0, unconfirmed: 0 };
  for (const roll of rolls) {
    const { label } = roll;
    if (label.slug !== scope.slug || label.userId !== scope.userId) continue;
    if (pathname === label.href) continue;
    const add = leaveWarningCounts(pathname, scope.slug, roll, roll.onScreen);
    counts.refused += add.refused;
    counts.unconfirmed += add.unconfirmed;
  }
  return unsavedLeaveMessage(counts, isAcademyPath(pathname, scope.slug) ? "academy" : "outside");
}

/**
 * A pergunta do "Sair", por todas as chamadas da aba: a saída apaga a fila guardada, e nada do que
 * falta é enviado depois. Vazio: não pergunta.
 */
export function signOutQuestion(rolls: readonly UnsavedRoll[]): string {
  const refused = rolls.reduce((sum, roll) => sum + roll.failed - roll.unsure, 0);
  const unconfirmed = rolls.reduce((sum, roll) => sum + roll.unsure + roll.pending, 0);
  const total = refused + unconfirmed;
  if (total <= 0) return "";
  return `${unsavedText(refused, unconfirmed)} Se você sair, ${total === 1 ? "ela não será enviada" : "elas não serão enviadas"} de novo. Sair mesmo assim?`;
}

let signOutConfirmedAt = Number.NEGATIVE_INFINITY;

/** A pessoa respondeu que quer sair: o navegador não repete a pergunta dele nesta saída. */
export function confirmSignOut() {
  signOutConfirmedAt = performance.now();
}

/** Vale por instantes: se a saída não acontecer, recarregar depois volta a perguntar. */
export function signOutConfirmed(): boolean {
  return performance.now() - signOutConfirmedAt < 5_000;
}
