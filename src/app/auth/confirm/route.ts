import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import {
  emailLinkNext,
  emailLinkType,
  nextFromRedirectTo,
  signedUpAgain,
} from "@/lib/auth/email-link";
import { endOtherSession, sessionBefore } from "@/lib/auth/previous-session";
import { isServiceFailure, logServiceFailure } from "@/lib/auth/service-failure";
import { getCurrentUser } from "@/lib/auth/session";
import { updatePasswordPath } from "@/lib/auth/update-password-path";
import { fromThisSite } from "@/lib/http/same-origin";
import { createClient } from "@/lib/supabase/server";

/**
 * Leva a um caminho deste site ("/invite/abc", "/app/x?aba=2"). De `path` só valem o caminho e a
 * busca: a origem é sempre a do pedido, então nenhum destino sai do site. 303: depois do POST do
 * botão, o navegador segue com GET.
 */
function goTo(request: NextRequest, path: string, query: Record<string, string> = {}) {
  const target = request.nextUrl.clone();
  const { pathname, search } = new URL(path, request.nextUrl.origin);
  target.pathname = pathname;
  target.search = search;
  for (const [key, value] of Object.entries(query)) target.searchParams.set(key, value);
  return NextResponse.redirect(target, 303);
}

/** O link não serve mais: o login diz o que fazer, e quem entrar segue para o mesmo destino. */
const linkFailed = (request: NextRequest, next: string) =>
  goTo(request, "/login", { error: "link", next });

/**
 * O link de confirmar o cadastro, aberto de novo com uma conta aberta no aparelho: uma tela diz qual é ela, com
 * Continuar e Sair, em vez de "Entrar". Seguir calado deixava a pessoa na conta de outra, sem saber. Só nesse tipo: o link da senha nova ou da troca de e-mail que não valeu ainda deixa algo por fazer, e o login diz o quê.
 */
async function linkUsed(request: NextRequest, type: EmailOtpType, next: string) {
  const signedIn =
    (type === "email" || type === "signup") && (await getCurrentUser().catch(() => null)) !== null;
  return signedIn ? goTo(request, "/email-link/used", { next }) : linkFailed(request, next);
}

/**
 * Destino dos links de e-mail do Supabase Auth (src/lib/auth/email-link.ts). O link com
 * `token_hash` só abre a página do botão, sem gastar o token: o antivírus do provedor de e-mail abre
 * todo link que chega, e o token vale uma vez. Quem confirma é o POST do botão.
 *
 * O link com `code` (modelo padrão do Supabase) vale só no navegador que fez o pedido, e por isso é
 * trocado aqui mesmo.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const type = emailLinkType(searchParams.get("type"));
  const next = emailLinkNext(
    searchParams.get("next") ?? nextFromRedirectTo(searchParams.get("redirect_to")),
    type,
  );

  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const previous = await sessionBefore(supabase);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return linkFailed(request, next);
    await endOtherSession(supabase, previous);
    return goTo(request, next);
  }

  const tokenHash = searchParams.get("token_hash");
  if (!tokenHash || !type) return linkFailed(request, next);
  return goTo(request, "/email-link", { token_hash: tokenHash, type, next });
}

/** O botão da página /email-link: gasta o token, grava a sessão e leva ao destino. */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request)) {
    return new NextResponse("Pedido recusado.", { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const type = emailLinkType(form?.get("type"));
  const next = emailLinkNext(form?.get("next"), type);
  const tokenHash = form?.get("token_hash");
  if (typeof tokenHash !== "string" || !tokenHash || !type) return linkFailed(request, next);

  const supabase = await createClient();
  const previous = await sessionBefore(supabase);
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (!error) {
    await endOtherSession(supabase, previous);
    if (!(type === "email" || type === "signup") || !signedUpAgain(data.user)) {
      return goTo(request, next);
    }
    // A senha guardada pode ser de outra pessoa, que depois entraria e veria o que esta conta vê (o
    // portal do filho). Uma que ninguém conhece toma o lugar dela já, mesmo que a pessoa feche a tela
    // seguinte, e ali ela cria a sua. "a1": letra e número, que o Supabase exige.
    const { error: kept } = await supabase.auth.updateUser({
      password: `a1-${crypto.randomUUID()}`,
    });
    if (kept) logServiceFailure("tirar de uso a senha do primeiro cadastro", kept);
    return goTo(request, updatePasswordPath(next), { from: "signup" });
  }
  if (!isServiceFailure(error)) return linkUsed(request, type, next);

  // O serviço não conferiu o link: a pessoa volta ao mesmo botão, para tentar daqui a pouco.
  logServiceFailure("conferir o link do e-mail", error);
  return goTo(request, "/email-link", { token_hash: tokenHash, type, next, error: "service" });
}
