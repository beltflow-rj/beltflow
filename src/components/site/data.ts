import "server-only";

import { connection } from "next/server";
import { cache } from "react";

import { getPublicSite, siteLogoUrl } from "@/lib/public/site";

import { toSiteView } from "./site-json";
import type { SiteView } from "./site-view";

/**
 * Leitura do site público para as páginas de /a/[slug]. Só pela frente APP
 * (`getPublicSite(slug)`, cliente Supabase sem cookies que chama a RPC `public_site`): a página nunca
 * lê tabela da equipe. Nulo = sem site publicado, academia suspensa ou inexistente (a página
 * responde o mesmo 404).
 *
 * `connection()` faz a página ser renderizada a cada pedido (D-S7-7; Next 16,
 * node_modules/next/dist/docs/app/api-reference/functions/connection.md): despublicar tira do ar na
 * hora, e a resposta dinâmica sai com `Cache-Control: private, no-cache, no-store` (além do
 * `no-store` de next.config.ts para /a/:path*). O `cache` do React vale só dentro do mesmo pedido
 * (generateMetadata e a página leem uma vez); não há cache compartilhado entre pedidos.
 */
export const loadSite = cache(async (slug: string): Promise<SiteView | null> => {
  await connection();
  const site: unknown = await getPublicSite(slug);
  if (site === null || site === undefined) return null;
  return toSiteView(slug, site, siteLogoUrl);
});

/**
 * Instante (ms) em que o formulário foi montado, no relógio do servidor: vai no campo
 * `started_at`, que a rota compara com o relógio dela (tempo mínimo de 3 s). Usar o relógio do
 * navegador faria um aparelho adiantado parecer robô.
 */
export async function formRenderedAt(): Promise<number> {
  await connection();
  return Date.now();
}
