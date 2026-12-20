import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

// Sprint 07b, seção 4.3 (item 2), correção da revisão — o instante em que o formulário do site foi
// montado (`started_at`) vai ASSINADO (`started_sig`): HMAC-SHA256 com o mesmo segredo do servidor
// do IP (LEAD_IP_HMAC_SECRET), mas com um prefixo de domínio próprio ("started:"), para uma
// assinatura nunca servir no lugar da outra. Sem a assinatura certa, o robô não fabrica um
// `started_at` antigo para pular o tempo mínimo de 3 s. A assinatura vale por 24 horas.

/** Prefixo de domínio do HMAC do instante (o do IP não tem prefixo e assina outra coisa). */
export const STARTED_SIG_DOMAIN = "started:";
/** Envio antes disto, depois da montagem, é tratado como robô. */
export const LEAD_MIN_FILL_MS = 3000;
/** Validade do instante assinado (uma página aberta há mais tempo precisa ser recarregada). */
export const LEAD_STAMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** A assinatura (hex) do instante da montagem. */
export function signStartedAt(startedAt: number, secret: string): string {
  return createHmac("sha256", secret).update(`${STARTED_SIG_DOMAIN}${startedAt}`, "utf8").digest("hex");
}

/**
 * O envio passa no filtro do tempo: instante em ms com a assinatura certa, pelo menos 3 s e no
 * máximo 24 h antes de `now`. Qualquer outra coisa (sem instante, sem assinatura, assinatura
 * errada, no futuro, velho demais) é tratada como robô.
 */
export function stampIsHuman(
  startedAt: string | undefined,
  startedSig: string | undefined,
  now: number,
  secret: string,
): boolean {
  const raw = (startedAt ?? "").trim();
  const sig = (startedSig ?? "").trim().toLowerCase();
  if (!/^\d{1,16}$/.test(raw) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const expected = Buffer.from(signStartedAt(Number(raw), secret), "hex");
  if (!timingSafeEqual(expected, Buffer.from(sig, "hex"))) return false;
  const elapsed = now - Number(raw);
  return elapsed >= LEAD_MIN_FILL_MS && elapsed <= LEAD_STAMP_MAX_AGE_MS;
}
