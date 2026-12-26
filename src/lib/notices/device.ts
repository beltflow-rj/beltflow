// Os avisos neste aparelho (Sprint 20b). Puro: o que a tela mostra, a partir do que o navegador diz. Quem fala com o
// navegador é src/components/notices/device-client.ts.

/**
 * not_installed: a página está no navegador, e não no aplicativo. old_iphone: o sistema é anterior ao 16.4. unsupported: o
 * navegador não tem avisos. denied: a pessoa recusou antes, e só ela desfaz, nos ajustes do aparelho.
 */
export type DeviceState =
  | "not_installed"
  | "old_iphone"
  | "unsupported"
  | "denied"
  | "off"
  | "on"
  /** O servidor não respondeu: a tela não afirma nada. */
  | "unknown";

export type DeviceFacts = {
  userAgent: string;
  installed: boolean;
  /** O navegador tem service worker, avisos e registro de envio. */
  supported: boolean;
  permission: "default" | "granted" | "denied";
  /** O servidor disse que este aparelho está ligado para esta pessoa. null: não respondeu. */
  registered: boolean | null;
};

/** A versão do sistema do iPhone ou do iPad, quando o navegador a diz. */
function appleVersion(userAgent: string): [number, number] | null {
  const found = /(?:iPhone|iPad|iPod).*? OS (\d+)_(\d+)/.exec(userAgent);
  return found ? [Number(found[1]), Number(found[2])] : null;
}

/** Os avisos em aplicativo da tela inicial existem desde o iOS 16.4. */
export function isOldIphone(userAgent: string): boolean {
  const version = appleVersion(userAgent);
  return version !== null && (version[0] < 16 || (version[0] === 16 && version[1] < 4));
}

export function deviceState(facts: DeviceFacts): DeviceState {
  // Antes de mandar instalar: num iPhone velho, instalar não resolve.
  if (!facts.supported && isOldIphone(facts.userAgent)) return "old_iphone";
  if (!facts.installed) return "not_installed";
  if (!facts.supported) return "unsupported";
  if (facts.permission === "denied") return "denied";
  if (facts.permission !== "granted") return "off";
  return facts.registered === null ? "unknown" : facts.registered ? "on" : "off";
}

/** Como desfazer o "Não permitir", no aparelho de quem lê. O nome é o do ícone na tela inicial. */
export function undoDenied(userAgent: string, appName: string): string[] {
  if (/iPhone|iPad|iPod/.test(userAgent))
    return [
      "Abra os Ajustes do iPhone.",
      `Toque em Notificações e procure ${appName}.`,
      "Ligue Permitir Notificações e volte aqui.",
    ];
  if (/Android/.test(userAgent))
    return [
      `Na tela inicial, segure o dedo no ícone ${appName}.`,
      "Toque em Informações do app, ou no “i”, e em Notificações.",
      "Ligue as notificações e volte aqui.",
    ];
  return [
    "Clique no ícone ao lado do endereço, ou no menu de três pontinhos do aplicativo.",
    "Abra as permissões do site e, em Notificações, escolha Permitir.",
    "Recarregue esta página.",
  ];
}

/** A chave pública do servidor, como o navegador a pede. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return bytes;
}
