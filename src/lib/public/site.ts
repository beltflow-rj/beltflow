import "server-only";

import { publicEnv } from "@/lib/env";
import { anonClient, publicSlug } from "@/lib/public/anon";

// Sprint 07b — leitura do site público da academia (/a/<slug>, D-S7-7 e D-S7-13).
//
// Regras (testadas em tests/unit/site-public-client.test.ts):
// - cliente Supabase SEM cookies e sem sessão (src/lib/public/anon.ts): sempre `anon`, inclusive para quem da equipe está
//   logado e abre o site. Nada de createClient de src/lib/supabase/server (que leria a sessão);
// - só `.rpc("public_site")`: com a public_app (src/lib/public/app.ts), são as que o `anon` executa, com a lista fechada de campos
//   (o banco escolhe as colunas; aqui nada lê tabela);
// - sem cache: cada visita pergunta ao banco (fetch com `cache: "no-store"`), e despublicar tira
//   a página do ar na próxima visita.
// Academia inexistente, suspensa ou sem site publicado: `null`, e a página responde o mesmo 404.

/**
 * O que `public_site(p_slug)` devolve (jsonb com a lista fechada de campos; o pgTAP confere as
 * chaves exatas). Vem do banco sem conferência de tipo: a tela confere cada campo antes de usar.
 */
export type PublicSite = {
  name: string;
  city: string | null;
  state: string | null;
  headline: string;
  about: string | null;
  address_line: string | null;
  /** Só dígitos, com o DDI. */
  whatsapp: string | null;
  /** Só o usuário, sem @. */
  instagram: string | null;
  contact_email: string | null;
  /** `<academy_id>/logo-<uuid>.png|jpg` no bucket site-assets (URL: siteLogoUrl). */
  logo_path: string | null;
  privacy_text_version: string;
  classes: {
    id: string;
    name: string;
    audience: "kids" | "adults" | "all";
    min_age: number | null;
    max_age: number | null;
    schedules: { weekday: number; starts_at: string; duration_minutes: number }[];
  }[];
};

/** Bucket público do logo (`<academy_id>/logo-<uuid>.png|jpg`). */
export const SITE_ASSETS_BUCKET = "site-assets";

/**
 * O site publicado da academia, ou `null` (inexistente, suspensa, não publicado ou slug com
 * formato inválido: o mesmo 404 para todos). Erro do banco vira exceção genérica, sem a mensagem
 * bruta (a página mostra o erro padrão).
 */
export async function getPublicSite(slug: string): Promise<PublicSite | null> {
  const normalized = publicSlug(slug);
  if (!normalized) return null;
  const { data, error } = await anonClient().rpc("public_site", { p_slug: normalized });
  if (error) throw new Error("Falha ao carregar o site da academia.");
  // jsonb: um objeto, ou nulo sem site publicado.
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  return data as unknown as PublicSite;
}

/** URL pública do logo a partir do caminho gravado em `academy_sites.logo_path`. */
export function siteLogoUrl(path: string | null | undefined): string | null {
  if (!path || !/^[0-9a-f-]{36}\/logo-[0-9a-f-]{36}\.(png|jpg)$/.test(path)) return null;
  return new URL(
    `/storage/v1/object/public/${SITE_ASSETS_BUCKET}/${path}`,
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
  ).toString();
}
