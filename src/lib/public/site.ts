import "server-only";

import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

// Sprint 07b — leitura do site público da academia (/a/<slug>, D-S7-7 e D-S7-13).
//
// Regras (testadas em tests/unit/site-public-client.test.ts):
// - cliente Supabase SEM cookies e sem sessão: sempre `anon`, inclusive para quem da equipe está
//   logado e abre o site. Nada de createClient de src/lib/supabase/server (que leria a sessão);
// - só `.rpc("public_site")`: a única função que o `anon` executa, com a lista fechada de campos
//   (o banco escolhe as colunas; aqui nada lê tabela);
// - sem cache: cada visita pergunta ao banco (fetch com `cache: "no-store"`), e despublicar tira
//   a página do ar na próxima visita.
// Academia inexistente, suspensa ou sem site publicado: `null`, e a página responde o mesmo 404.

/** O que `public_site(p_slug)` devolve (lista fechada; o pgTAP confere as chaves exatas). */
export type PublicSite = Database["public"]["Functions"]["public_site"]["Returns"];

/** Bucket público do logo (`<academy_id>/logo-<uuid>.png|jpg`). */
export const SITE_ASSETS_BUCKET = "site-assets";

/** Formato do slug na URL (o mesmo de slugSchema), conferido antes de ir ao banco. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

function noStoreFetch(input: RequestInfo | URL, init?: RequestInit) {
  return fetch(input, { ...init, cache: "no-store" });
}

/** Cliente anônimo, sem sessão e sem cookies (um por pedido; não guarda estado). */
function anonClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: noStoreFetch },
    },
  );
}

/**
 * O site publicado da academia, ou `null` (inexistente, suspensa, não publicado ou slug com
 * formato inválido: o mesmo 404 para todos). Erro do banco vira exceção genérica, sem a mensagem
 * bruta (a página mostra o erro padrão).
 */
export async function getPublicSite(slug: string): Promise<PublicSite | null> {
  const normalized = typeof slug === "string" ? slug.trim().toLowerCase() : "";
  if (!SLUG.test(normalized)) return null;
  const { data, error } = await anonClient().rpc("public_site", { p_slug: normalized });
  if (error) throw new Error("Falha ao carregar o site da academia.");
  if (data === null || data === undefined) return null;
  // Uma linha ou uma lista de uma linha, conforme a RPC devolver.
  const row = Array.isArray(data) ? (data[0] ?? null) : data;
  return (row as PublicSite | null) ?? null;
}

/** URL pública do logo a partir do caminho gravado em `academy_sites.logo_path`. */
export function siteLogoUrl(path: string | null | undefined): string | null {
  if (!path || !/^[0-9a-f-]{36}\/logo-[0-9a-f-]{36}\.(png|jpg)$/.test(path)) return null;
  return new URL(
    `/storage/v1/object/public/${SITE_ASSETS_BUCKET}/${path}`,
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
  ).toString();
}
