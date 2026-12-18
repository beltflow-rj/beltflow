import { type NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

/**
 * O pedido veio de uma página deste site. Um Route Handler não tem a conferência de origem das
 * Server Actions: sem ela, outro site poderia encerrar a sessão de quem o visita (POST de
 * formulário). Confere o Origin contra o host (como o Next faz nas Server Actions); sem o Origin
 * (navegador antigo), vale o Sec-Fetch-Site, quando vier.
 */
function fromThisSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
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
 * A sessão sai deste aparelho mesmo quando o servidor de autenticação não responde (rede fora,
 * erro 5xx, limite de pedidos): no escopo global, o Supabase só apaga a sessão local depois que o
 * /logout dá certo, e a pessoa veria o login com a sessão ainda no navegador (no tablet da
 * academia, quem pegasse o aparelho entraria na conta anterior). Com erro, encerra a sessão local
 * (sem depender da rede); e a resposta apaga todo cookie de sessão do Supabase que veio no pedido.
 */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request)) {
    return new NextResponse("Pedido recusado.", { status: 403 });
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("[sign-out] O servidor de autenticação não encerrou a sessão:", error.message);
    await supabase.auth.signOut({ scope: "local" });
  }
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  const response = NextResponse.redirect(login, 303);
  for (const { name } of request.cookies.getAll()) {
    if (name.startsWith("sb-")) response.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  return response;
}
