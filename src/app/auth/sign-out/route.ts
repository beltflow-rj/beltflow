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
 */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request)) {
    return new NextResponse("Pedido recusado.", { status: 403 });
  }
  const supabase = await createClient();
  await supabase.auth.signOut();
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  return NextResponse.redirect(login, 303);
}
