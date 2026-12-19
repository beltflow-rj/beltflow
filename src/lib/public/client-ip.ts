import "server-only";

import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

// Sprint 07b, seção 4.3 (item 3) — o IP de quem envia o formulário do site, só para o limite de
// tentativas no banco. O IP nunca é guardado nem registrado em log: sai daqui como HMAC-SHA256 com
// o segredo do servidor (LEAD_IP_HMAC_SECRET). O IPv6 conta pelo prefixo /64 (um aparelho troca
// os 64 bits finais à vontade) e, num segundo limite, pelo /48 (quem tem um bloco inteiro troca o
// /64); o IPv4 só tem o primeiro.
//
// Qual cabeçalho — documentação da Vercel, "Request headers"
// (https://vercel.com/docs/headers/request-headers, conferida em 19/12/2026): a Vercel
// SOBRESCREVE o `x-forwarded-for` com o IP público do cliente e não repassa IPs externos ("to
// prevent IP spoofing"); o `x-real-ip` é idêntico a ele. O `x-vercel-forwarded-for` NÃO é usado:
// ele existe para quem põe um proxy na frente da Vercel, e o valor que importa aqui é o que a
// própria Vercel escreveu. Por isso, na Vercel (VERCEL=1): `x-real-ip`, depois o primeiro valor do
// `x-forwarded-for`; sem nenhum dos dois, não há IP confiável.
//
// Fora da Vercel os cabeçalhos podem ser forjados por quem envia. Vale um IP fixo (todos os
// envios contam juntos) só em desenvolvimento e testes: `NODE_ENV !== "production"` ou
// `LEAD_ALLOW_FIXED_IP=1` (só no .env.local, para o `next start` do E2E). Num servidor de produção
// fora da Vercel, sem IP confiável, a rota não grava (responde `falha`).

/** O IP usado fora da Vercel, em desenvolvimento e testes. */
export const FIXED_LOCAL_IP = "127.0.0.1";
/** Chave do grupo quando o cabeçalho não traz um IP válido (todos esses contam juntos). */
export const UNKNOWN_IP = "unknown";
/** Tamanho mínimo do segredo do HMAC. */
export const LEAD_IP_SECRET_MIN_LENGTH = 32;

type HeaderReader = { get(name: string): string | null };

function onVercel(env: NodeJS.ProcessEnv): boolean {
  return env.VERCEL === "1";
}

/** Fora da Vercel, o IP fixo só vale em desenvolvimento e testes (ou com a liberação explícita). */
export function fixedIpAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== "production" || env.LEAD_ALLOW_FIXED_IP === "1";
}

function firstValue(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first ? first : null;
}

/**
 * O IP do cliente, conforme o ambiente (veja o comentário do arquivo), ou `null` quando não há IP
 * confiável (a rota então não grava).
 */
export function clientIp(headers: HeaderReader, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!onVercel(env)) return fixedIpAllowed(env) ? FIXED_LOCAL_IP : null;
  return firstValue(headers.get("x-real-ip")) ?? firstValue(headers.get("x-forwarded-for"));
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

type ParsedIp = { kind: "v4"; address: string } | { kind: "v6"; groups: number[] } | null;

function parseIp(ip: string): ParsedIp {
  const raw =
    ip
      .trim()
      .replace(/^\[|\]$/g, "")
      .split("%")[0] ?? "";
  if (isIPv4(raw)) return { kind: "v4", address: raw };
  if (!isIPv6(raw)) return null;
  const groups = ipv6Groups(raw.toLowerCase());
  if (!groups) return null;
  const mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (mapped) {
    const [hi = 0, lo = 0] = groups.slice(6);
    return { kind: "v4", address: [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join(".") };
  }
  return { kind: "v6", groups };
}

const prefix = (groups: number[], count: number) =>
  groups
    .slice(0, count)
    .map((g) => g.toString(16))
    .join(":");

/**
 * A chave do limite: o IPv4 inteiro; o IPv6 reduzido ao /64 (`2001:db8:1:2::/64`); o IPv4 dentro
 * de um IPv6 (`::ffff:1.2.3.4`) volta a ser o IPv4. Qualquer outra coisa vira UNKNOWN_IP.
 */
export function rateLimitKey(ip: string): string {
  const parsed = parseIp(ip);
  if (!parsed) return UNKNOWN_IP;
  return parsed.kind === "v4" ? parsed.address : `${prefix(parsed.groups, 4)}::/64`;
}

/**
 * A chave do limite largo: o /48 do IPv6 (`2001:db8:1::/48`). IPv4 (inclusive o mapeado) e
 * endereço inválido não têm limite largo: `null` (o banco recebe nulo).
 */
export function wideRateLimitKey(ip: string): string | null {
  const parsed = parseIp(ip);
  return parsed?.kind === "v6" ? `${prefix(parsed.groups, 3)}::/48` : null;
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
