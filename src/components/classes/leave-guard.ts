import {
  isAcademyPath,
  leaveWarningCount,
  unsavedLeaveMessage,
} from "@/components/classes/roll-state";
import type { UnsavedRoll } from "@/components/classes/roll-store";

// Pergunta antes de seguir um link do app com marcação de chamada que falhou ou ainda está a
// caminho (unsaved-rolls-notice.tsx registra o clique nas páginas da academia). Uma regra só para
// a chamada na tela e para as que já saíram dela: dentro da academia, só a falha da chamada na
// tela pergunta (as outras já estão no aviso do topo); para fora da academia, onde o aviso não
// aparece, pergunta também o que está a caminho. Ir para a própria chamada nunca pergunta.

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
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  return url.pathname !== window.location.pathname || url.search !== window.location.search
    ? url
    : null;
}

/**
 * A pergunta antes de seguir um link para `pathname`, pelas chamadas da aba que são da academia
 * `slug` e do usuário `userId` (as de outro usuário nunca contam). Vazio: não pergunta.
 */
export function leaveQuestion(
  pathname: string,
  scope: { slug: string; userId: string },
  rolls: readonly UnsavedRoll[],
): string {
  let count = 0;
  for (const roll of rolls) {
    const { label } = roll;
    if (label.slug !== scope.slug || label.userId !== scope.userId) continue;
    if (pathname === label.href) continue;
    count += leaveWarningCount(pathname, scope.slug, roll, roll.onScreen);
  }
  return unsavedLeaveMessage(count, isAcademyPath(pathname, scope.slug) ? "academy" : "outside");
}
