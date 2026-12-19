import { type NextRequest, NextResponse } from "next/server";

import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import { createClient } from "@/lib/supabase/server";

/**
 * Quanto o "Sair" espera o servidor de autenticação revogar o token de renovação desta sessão.
 * Com o token de acesso vencido e o servidor fora, o Supabase tenta renovar a sessão antes, com
 * esperas crescentes, por até uns 25 s: a pessoa no tablet desistiria antes, com a sessão ainda
 * no aparelho. Passado este tempo, a resposta sai do mesmo jeito e apaga os cookies.
 */
const SIGN_OUT_SERVER_WAIT_MS = 3_000;

/**
 * O pedido veio de uma página deste site. Um Route Handler não tem a conferência de origem das
 * Server Actions: sem ela, outro site poderia encerrar a sessão de quem o visita (POST de
 * formulário). Confere o Origin contra o host (como o Next faz nas Server Actions, só com o
 * primeiro valor do X-Forwarded-Host: atrás de mais de um proxy ele vem como "a, b"); sem o Origin
 * (navegador antigo), vale o Sec-Fetch-Site, quando vier.
 */
function fromThisSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || request.headers.get("host");
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}

/**
 * "Sair" (formulário do cabeçalho, POST nativo). É uma navegação de documento, e não uma Server
 * Action: o navegador descarta a memória da aba (a chamada e as marcações não salvas não passam
 * para quem entra depois na mesma aba), pergunta antes de sair quando há marcação a caminho ou com
 * falha (beforeunload), e o pedido não espera na fila de Server Actions do Next atrás de uma
 * gravação parada. Depois de encerrar a sessão, vai para /login (303: o navegador segue com GET).
 *
 * Só neste aparelho (escopo local, decisão do fundador de 18/12/2026, SEC2-05): o Supabase apaga
 * a sessão local antes de chamar o servidor, que só revoga o token de renovação desta sessão; o
 * celular do professor continua conectado quando alguém sai no tablet da academia. O "Sair" nunca
 * espera mais que SIGN_OUT_SERVER_WAIT_MS pelo servidor de autenticação (o proxy também não renova
 * a sessão neste pedido: src/lib/supabase/proxy.ts), e a resposta apaga todo cookie de sessão do
 * Supabase que veio no pedido, mesmo quando o servidor não respondeu (o erro vai para o log).
 */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request)) {
    return new NextResponse("Pedido recusado.", { status: 403 });
  }
  const supabase = await createClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = await Promise.race([
    supabase.auth
      .signOut({ scope: "local" })
      .then(({ error }) => error?.message ?? null)
      .catch((thrown: unknown) => (thrown instanceof Error ? thrown.message : "erro inesperado")),
    new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), SIGN_OUT_SERVER_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (waited === "timeout") {
    console.error(
      `[sign-out] O servidor de autenticação não respondeu em ${SIGN_OUT_SERVER_WAIT_MS} ms: o token de renovação desta sessão pode não ter sido revogado.`,
    );
  } else if (waited !== null) {
    console.error("[sign-out] O servidor de autenticação não encerrou a sessão:", waited);
  }
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  const response = NextResponse.redirect(login, 303);
  // Expira com uma data no passado, e não com `maxAge: 0`: depois deste handler, o Next junta os
  // cookies da resposta com os que a biblioteca gravou (appendMutableCookies), relendo o
  // Set-Cookie daqui, e nessa releitura um atributo falso (o 0) some; o cookie vazio ficaria no
  // navegador até ele fechar, sem HttpOnly. A data passada sobrevive (o teste confere a junção).
  for (const { name } of request.cookies.getAll()) {
    if (!name.startsWith("sb-")) continue;
    response.cookies.set(name, "", {
      path: "/",
      expires: new Date(0),
      httpOnly: true,
      secure: SESSION_COOKIE_OPTIONS.secure,
      sameSite: "lax",
    });
  }
  return response;
}
