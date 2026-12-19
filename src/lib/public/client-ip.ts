import "server-only";

import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

// Sprint 07b, seção 4.3 (item 3) — o IP de quem envia o formulário do site, só para o limite de
// tentativas no banco. O IP nunca é guardado nem registrado em log: sai daqui como HMAC-SHA256 com
// o segredo do servidor (LEAD_IP_HMAC_SECRET), e o IPv6 conta pelo prefixo /64 (um aparelho troca
// os 64 bits finais à vontade).
//
// Qual cabeçalho (documentação da Vercel, "Request headers", conferida em 19/12/2026): a Vercel
// sobrescreve o `x-forwarded-for` para impedir IP forjado, e o `x-vercel-forwarded-for` é igual a
// ele mas não é sobrescrito por um proxy posto na frente da Vercel; o `x-real-ip` também é igual.
// Por isso, na Vercel (VERCEL=1): `x-vercel-forwarded-for`, depois `x-real-ip`, depois o primeiro
// valor do `x-forwarded-for`. Fora da Vercel (local, testes, E2E) os cabeçalhos podem ser
// forjados por quem envia, então vale um IP fixo (todos os envios contam juntos).

/** O IP usado fora da Vercel. */
export const FIXED_LOCAL_IP = "127.0.0.1";
/** Chave do grupo quando o cabeçalho não traz um IP válido (todos esses contam juntos). */
export const UNKNOWN_IP = "unknown";
/** Tamanho mínimo do segredo do HMAC. */
export const LEAD_IP_SECRET_MIN_LENGTH = 32;

type HeaderReader = { get(name: string): string | null };

function onVercel(env: NodeJS.ProcessEnv): boolean {
  return env.VERCEL === "1";
}

function firstValue(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first ? first : null;
}

/** O IP do cliente, conforme o ambiente (veja o comentário do arquivo). */
export function clientIp(headers: HeaderReader, env: NodeJS.ProcessEnv = process.env): string {
  if (!onVercel(env)) return FIXED_LOCAL_IP;
  return (
    firstValue(headers.get("x-vercel-forwarded-for")) ??
    firstValue(headers.get("x-real-ip")) ??
    firstValue(headers.get("x-forwarded-for")) ??
    UNKNOWN_IP
  );
}

/** Os 8 grupos de 16 bits de um IPv6 válido (com `::` expandido e IPv4 no fim convertido). */
function ipv6Groups(ip: string): number[] | null {
  let address = ip;
  const tail = address.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail?.[1] && tail[2]) {
    const octets = tail[2].split(".").map(Number);
    const [a = 0, b = 0, c = 0, d = 0] = octets;
    address = `${tail[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const parse = (part: string | undefined) =>
    part ? part.split(":").map((group) => Number.parseInt(group, 16)) : [];
  const head = parse(halves[0]);
  const rest = parse(halves[1]);
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<number>(halves.length === 1 ? 0 : missing).fill(0), ...rest];
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff)
    ? groups
    : null;
}

/**
 * A chave do limite: o IPv4 inteiro; o IPv6 reduzido ao /64 (`2001:db8:1:2::/64`); o IPv4 dentro
 * de um IPv6 (`::ffff:1.2.3.4`) volta a ser o IPv4. Qualquer outra coisa vira UNKNOWN_IP.
 */
export function rateLimitKey(ip: string): string {
  const raw =
    ip
      .trim()
      .replace(/^\[|\]$/g, "")
      .split("%")[0] ?? "";
  if (isIPv4(raw)) return raw;
  if (!isIPv6(raw)) return raw === FIXED_LOCAL_IP ? raw : UNKNOWN_IP;
  const groups = ipv6Groups(raw.toLowerCase());
  if (!groups) return UNKNOWN_IP;
  const mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (mapped) {
    const [hi = 0, lo = 0] = groups.slice(6);
    return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join(".");
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(":")}::/64`;
}

/** O segredo do HMAC, ou null se faltar ou for curto demais (a rota então não grava). */
export function leadIpSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env.LEAD_IP_HMAC_SECRET;
  return typeof secret === "string" && secret.length >= LEAD_IP_SECRET_MIN_LENGTH ? secret : null;
}

/** HMAC-SHA256 (hex) da chave do limite. É só isto que vai ao banco. */
export function hashIpKey(key: string, secret: string): string {
  return createHmac("sha256", secret).update(key, "utf8").digest("hex");
}
