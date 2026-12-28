import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * O site é servido por HTTPS (produção na Vercel). NEXT_PUBLIC_SITE_URL é embutida no build, então
 * isto é uma constante: false no Supabase local e no E2E (http://localhost:3000), true em produção.
 */
export const SITE_IS_HTTPS = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");

/**
 * O nome do cookie da sessão em HTTPS. Com `__Host-`, o navegador só o aceita do próprio endereço do
 * app: outro subdomínio do mesmo domínio (a loja fica em loja.beltflowjj.com.br) não consegue gravar
 * um no lugar dele e pôr a pessoa na conta de outra. O prefixo exige HTTPS, então no computador vale o
 * nome padrão do Supabase ("sb-...").
 */
const SESSION_COOKIE_NAME = "__Host-beltflow-session";

/** Todo cookie de sessão que o "Sair" apaga: o do app e os do nome padrão do Supabase. */
export const isSessionCookie = (name: string) =>
  name.startsWith("sb-") || name.startsWith(SESSION_COOKIE_NAME);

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
  ...(SITE_IS_HTTPS ? { name: SESSION_COOKIE_NAME } : {}),
};
