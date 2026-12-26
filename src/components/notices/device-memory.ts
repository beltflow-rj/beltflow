// O que este navegador guarda dos avisos (Sprint 20b; docs/legal/DATA_INVENTORY.md, 4.13). Separado do resto porque o "Sair" o
// usa em todas as telas.

/** O endereço deste aparelho, para desligar no Sair e para perceber que o navegador o trocou. Não identifica a pessoa. */
const ENDPOINT_KEY = "beltflow.push-endpoint";

function storage<T>(work: (store: Storage) => T): T | null {
  try {
    return work(window.localStorage);
  } catch {
    // Armazenamento bloqueado: sem ele, o aparelho vale até a sessão acabar.
    return null;
  }
}
export const rememberedEndpoint = () => storage((s) => s.getItem(ENDPOINT_KEY));
export const remember = (endpoint: string) => storage((s) => s.setItem(ENDPOINT_KEY, endpoint));

/** A primeira vez nesta abertura do app, para esta conta? A marca é da aba, e some com ela. */
export function settledFor(userId: string): boolean {
  try {
    if (window.sessionStorage.getItem("beltflow.push-owner") === userId) return false;
    window.sessionStorage.setItem("beltflow.push-owner", userId);
  } catch {
    // Sem armazenamento, pergunta de novo: repetir não faz mal.
  }
  return true;
}

/** Antes do Sair: devolve o endereço, para o servidor desligar, e desfaz o registro neste navegador. */
export function forgetDevice(): string | null {
  const endpoint = rememberedEndpoint();
  if (!endpoint) return null;
  storage((s) => s.removeItem(ENDPOINT_KEY));
  // Sem esperar: se a página sair antes, o aparelho cai do mesmo jeito, com a sessão que o ligou.
  void navigator.serviceWorker
    ?.getRegistration("/")
    .then((registration) => registration?.pushManager?.getSubscription())
    .then((subscription) => subscription?.unsubscribe())
    .catch(() => {});
  return endpoint;
}

// ---------------------------------------------------------------- o convite do Início

const inviteKey = (slug: string) => `beltflow.notice-invite.${slug}`;
/** Quem disse "Agora não", ou desligou, não é convidado de novo neste aparelho. */
export const inviteRefused = (slug: string) => storage((s) => s.getItem(inviteKey(slug))) !== null;
export const refuseInvite = (slug: string) => storage((s) => s.setItem(inviteKey(slug), "1"));
export const allowInvite = (slug: string) => storage((s) => s.removeItem(inviteKey(slug)));
