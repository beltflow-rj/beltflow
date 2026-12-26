import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import type { Database } from "@/types/database";

/**
 * Prefixos que exigem sessão. `/portal` (Sprint 07a) é a porta do aluno e do responsável; o aceite
 * do convite do portal fica em `/invite/portal/[token]`, FORA destes prefixos (o anônimo vê a
 * página, que manda ao login com o `next` protegido por safeNextPath). `/portalx` ou `/apps` não
 * casam: o prefixo vale só inteiro ou seguido de "/".
 */
export const PROTECTED_PREFIXES = ["/app", "/portal", "/platform", "/account", "/update-password"];

/** O caminho exige sessão? (o prefixo inteiro, ou seguido de "/"). */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Chamada de Server Action (POST com o cabeçalho Next-Action, como o navegador do app a faz).
 * O redirecionamento do proxy não serve para ela: o fetch seguiria o 307 como POST até /login, a
 * resposta não seria de Server Action, e a tela diria "sem conexão" em vez de levar ao login. A
 * ação passa, e ela mesma exige a sessão: requireUser/requireAcademy redirecionam para o login de
 * um jeito que o Next entende.
 */
function isServerAction(request: NextRequest): boolean {
  return request.method === "POST" && request.headers.has("next-action");
}

/**
 * Marcações da chamada pelo caminho próprio dela (POST em /app/<slug>/attendance/<aula>/marks,
 * roll-send.ts). Como a Server Action: o redirecionamento para o login seria seguido pelo fetch, a
 * resposta não seria o JSON da marcação, e a linha ficaria "sem confirmação" em vez de dizer que a
 * sessão acabou. O pedido passa, e o Route Handler exige a própria sessão (recordAttendance devolve
 * `not_authenticated`).
 */
const ROLL_MARKS_PATH = /^\/app\/[^/]+\/attendance\/[^/]+\/marks$/;

function isRollMarks(request: NextRequest): boolean {
  return request.method === "POST" && ROLL_MARKS_PATH.test(request.nextUrl.pathname);
}

/**
 * "Sair" (POST /auth/sign-out) passa sem renovar a sessão: com o token vencido e o servidor de
 * autenticação fora, a renovação tenta de novo por até uns 25 s antes de desistir, e a pessoa
 * desistiria do "Sair" com a sessão ainda no aparelho. A rota encerra a sessão e apaga os cookies.
 */
const SIGN_OUT_PATH = "/auth/sign-out";

/**
 * Site público da academia (Sprint 07b, D-S7-7): `/a/<slug>` e as páginas dele (aviso de
 * privacidade, confirmação e o POST do formulário). Ficam FORA da renovação de sessão: o proxy
 * não cria cliente Supabase, não lê nem grava cookie, e a resposta nunca traz `Set-Cookie`, nem
 * para quem da equipe está logado e abre o site. As páginas leem só pelo cliente sem cookies de
 * src/lib/public/site.ts (sempre `anon`). `/about` ou `/a-b` não casam: vale `/a` inteiro ou
 * seguido de "/".
 */
export function isPublicSitePath(pathname: string): boolean {
  return pathname === "/a" || pathname.startsWith("/a/");
}

/**
 * As duas rotas do envio de avisos (Sprint 20b): o disparo, chamado pelo Supabase com um segredo, e o "Parar de receber" do
 * e-mail, sem login. Nenhuma tem sessão: o proxy não a procura, e a resposta nunca traz cookie.
 */
const NOTICE_PATHS = ["/notices/dispatch", "/notices/unsubscribe"];

/**
 * Renova a sessão do Supabase a cada navegação e protege rotas autenticadas.
 * A autorização real (vínculo com a academia, papel) acontece no servidor e no RLS;
 * aqui só bloqueamos visitantes sem sessão de forma rápida.
 */
export async function updateSession(request: NextRequest) {
  if (request.nextUrl.pathname === SIGN_OUT_PATH) return NextResponse.next({ request });
  if (isPublicSitePath(request.nextUrl.pathname)) return NextResponse.next({ request });
  if (NOTICE_PATHS.includes(request.nextUrl.pathname)) return NextResponse.next({ request });
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers ?? {})) {
            response.headers.set(key, value);
          }
        },
      },
    },
  );

  // getClaims valida o JWT; não use getSession() no servidor para decisões de acesso.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;
  const isProtected = isProtectedPath(pathname);

  if (!isAuthenticated && isProtected && !isServerAction(request) && !isRollMarks(request)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  return response;
}
