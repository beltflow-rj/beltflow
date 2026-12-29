import { isPrivacyDraft } from "@/components/sales/privacy";

import { salesWhatsappHref } from "./contact";

type Env = Record<string, string | undefined>;

/**
 * A chave da página de vendas e de /privacidade. Devolve o link do WhatsApp das vendas, ou `null` com a página fora
 * do ar: "/" continua a de antes, e /privacidade não existe. Para entrar no ar:
 *   1. SALES_PAGE=on (só no servidor; sem ela, desligada);
 *   2. NEXT_PUBLIC_SALES_WHATSAPP com um número que sirva;
 *   3. na produção, a política de privacidade sem rascunho. Nas prévias, o rascunho aparece, para revisar.
 * `scripts/cloud-preflight.mjs` recusa a chave ligada sem isso.
 */
export function salesPageHref(env: Env = process.env, draft = isPrivacyDraft()): string | null {
  if (env.SALES_PAGE?.trim() !== "on") return null;
  if (env.VERCEL_ENV === "production" && draft) return null;
  return salesWhatsappHref(env.NEXT_PUBLIC_SALES_WHATSAPP);
}
