import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * O site é servido por HTTPS (produção na Vercel). NEXT_PUBLIC_SITE_URL é embutida no build, então
 * isto é uma constante: false no Supabase local e no E2E (http://localhost:3000), true em produção.
 */
export const SITE_IS_HTTPS = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");

/**
 * Cookies de sessão do Supabase (servidor e proxy). O app não tem cliente Supabase no navegador:
 * só o servidor lê a sessão. Com HttpOnly, um script na página (XSS) não lê nem copia o token, que
 * continua valendo até vencer mesmo depois do "Sair" (o Supabase não revoga um token de acesso já
 * emitido; ver docs/SECURITY.md). Com Secure (só em HTTPS), o navegador nunca manda o cookie por
 * HTTP, nem aceita que uma resposta HTTP o sobrescreva (num domínio próprio sem HSTS pré-carregado,
 * ou antes de o HSTS valer).
 */
export const SESSION_COOKIE_OPTIONS: CookieOptionsWithName = {
  httpOnly: true,
  secure: SITE_IS_HTTPS,
};
