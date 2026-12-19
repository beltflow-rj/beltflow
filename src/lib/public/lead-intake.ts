import "server-only";

import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import type { PublicLeadPayload } from "@/lib/public/lead-form";
import type { Database, Json } from "@/types/database";

// Sprint 07b (D-S7-8) — o ÚNICO arquivo do app que usa a chave de serviço.
//
// O formulário do site público posta para a rota /a/<slug>/interesse (Node), que aplica as
// proteções (origem, tamanho, Zod, honeypot, tempo mínimo, HMAC do IP) e chama submitPublicLead.
// `submit_public_lead` só pode ser executada pelo `service_role`: o visitante anônimo continua sem
// nenhum privilégio de escrita no banco. Regras (teste estático em
// tests/unit/lead-intake-static.test.ts, que falha se mudarem):
// - nenhum outro arquivo de src/ cita a variável da chave nem o papel de serviço;
// - este arquivo só chama `.rpc("submit_public_lead")` (nada de `.from(`, `.storage`, `.auth.`);
// - cliente sem sessão (persistSession e autoRefreshToken desligados) e sem cookies;
// - `server-only`: importar daqui num componente do navegador quebra o build.

/** Resultado para a rota: gravou (ou o banco tratou como gravado), limite, ou falha. */
export type SubmitLeadResult =
  { ok: true } | { ok: false; reason: "rate_limited" | "not_found" | "invalid" | "unavailable" };

function serviceKey(): string | null {
  const key = process.env.SUPABASE_SECRET_KEY;
  return typeof key === "string" && key.length >= 20 ? key : null;
}

/**
 * Chama `submit_public_lead(p_slug, p_payload, p_ip_hash, p_ip_wide_hash)` (o hash do /48 do IPv6;
 * nulo no IPv4). Nunca registra em log o pedido, o
 * IP nem a resposta do banco. Deduplicação, quarentena e limite por IP e por academia são do
 * banco; aqui só se traduz o resultado para a rota.
 */
export async function submitPublicLead(
  slug: string,
  payload: PublicLeadPayload,
  ipHash: string,
  ipWideHash: string | null = null,
): Promise<SubmitLeadResult> {
  const key = serviceKey();
  if (!key) return { ok: false, reason: "unavailable" };

  const client = createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { error } = await client.rpc("submit_public_lead", {
    p_slug: slug,
    p_payload: payload as unknown as Json,
    p_ip_hash: ipHash,
    ...(ipWideHash ? { p_ip_wide_hash: ipWideHash } : {}),
  });
  if (!error) return { ok: true };
  if (error.message === "rate_limited") return { ok: false, reason: "rate_limited" };
  if (error.message === "not_found") return { ok: false, reason: "not_found" };
  if (error.message.startsWith("lead_") || error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unavailable" };
}
