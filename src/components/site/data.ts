import "server-only";

import { connection } from "next/server";
import { cache } from "react";

import { leadIpSecret } from "@/lib/public/client-ip";
import { signStartedAt } from "@/lib/public/form-stamp";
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

/** O instante da montagem do formulário e a assinatura dele (campos `started_at` e `started_sig`). */
export type FormStamp = { startedAt: number; startedSig: string };

/**
 * Instante (ms) em que o formulário foi montado, no relógio do servidor, assinado com o segredo
 * do servidor (src/lib/public/form-stamp.ts): a rota confere a assinatura e o tempo mínimo de 3 s.
 * Usar o relógio do navegador faria um aparelho adiantado parecer robô. Sem o segredo, a
 * assinatura vai vazia (a rota também não grava sem ele).
 */
export async function formStamp(): Promise<FormStamp> {
  await connection();
  const startedAt = Date.now();
  const secret = leadIpSecret();
  return { startedAt, startedSig: secret ? signStartedAt(startedAt, secret) : "" };
}
