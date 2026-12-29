import { type NextRequest, NextResponse } from "next/server";

import { fromThisSite } from "@/lib/http/same-origin";
import { isSessionCookie, SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/validations/schemas";

/**
 * Quanto o "Sair" espera o servidor de autenticação revogar o token de renovação desta sessão.
 * Com o token de acesso vencido e o servidor fora, o Supabase tenta renovar a sessão antes, com
 * esperas crescentes, por até uns 25 s: a pessoa no tablet desistiria antes, com a sessão ainda
 * no aparelho. Passado este tempo, a resposta sai do mesmo jeito e apaga os cookies.
 */
const SIGN_OUT_SERVER_WAIT_MS = 3_000;

/** Quanto esperar para desligar os avisos deste aparelho. Sem isso, eles caem com a sessão. */
const DEVICE_WAIT_MS = 1_000;

/** O `next` do formulário, se for um caminho deste site, e o endereço dos avisos deste aparelho (sem corpo, null). */
async function readForm(
  request: NextRequest,
): Promise<{ next: string | null; device: string | null }> {
  try {
    const form = await request.formData();
    const next = form.get("next");
    const device = form.get("device");
    return {
      next: typeof next === "string" && next ? safeNextPath(next, "") || null : null,
      device: typeof device === "string" && device && device.length <= 1000 ? device : null,
    };
  } catch {
    return { next: null, device: null };
  }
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
  const { next, device } = await readForm(request);
  const supabase = await createClient();
  // Antes de a sessão acabar (Sprint 20b). Falhou ou demorou: o aparelho só vale enquanto ela existir.
  if (device)
    await Promise.race([
      Promise.resolve(supabase.rpc("remove_push_device", { p_endpoint: device })).catch(() => null),
      new Promise((resolve) => setTimeout(resolve, DEVICE_WAIT_MS)),
    ]);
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
  // "Sair e entrar com outra conta" (convite do portal): o login volta para o caminho pedido, se
  // ele for deste site (safeNextPath); qualquer outro valor é ignorado.
  if (next) login.searchParams.set("next", next);
  const response = NextResponse.redirect(login, 303);
  // Expira com uma data no passado, e não com `maxAge: 0`: depois deste handler, o Next junta os
  // cookies da resposta com os que a biblioteca gravou (appendMutableCookies), relendo o
  // Set-Cookie daqui, e nessa releitura um atributo falso (o 0) some; o cookie vazio ficaria no
  // navegador até ele fechar, sem HttpOnly. A data passada sobrevive (o teste confere a junção).
  for (const { name } of request.cookies.getAll()) {
    if (!isSessionCookie(name)) continue;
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
