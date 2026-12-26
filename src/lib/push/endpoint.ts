/**
 * Os serviços de aviso dos navegadores: Chrome e Android (Google), iPhone e Mac (Apple), Firefox (Mozilla) e Edge
 * (Microsoft). O servidor só chama estes: sem a lista, quem registra um aparelho escolheria um endereço qualquer para o
 * servidor chamar (SSRF). A mesma lista está na trava da tabela push_devices; um teste compara as duas.
 */
const PUSH_HOST =
  /^(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;

/** O endereço conferido, ou null. */
export function pushEndpoint(value: string): URL | null {
  if (value.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const plain = url.protocol === "https:" && url.port === "" && !url.username && !url.password;
  return plain && url.href === value && PUSH_HOST.test(url.hostname) ? url : null;
}
