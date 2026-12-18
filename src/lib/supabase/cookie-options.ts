import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Cookies de sessão do Supabase (servidor e proxy). O app não tem cliente Supabase no navegador:
 * só o servidor lê a sessão. Com HttpOnly, um script na página (XSS) não lê nem copia o token, que
 * continua valendo até vencer mesmo depois do "Sair" (o Supabase não revoga um token de acesso já
 * emitido; ver docs/SECURITY.md).
 */
export const SESSION_COOKIE_OPTIONS: CookieOptionsWithName = { httpOnly: true };
