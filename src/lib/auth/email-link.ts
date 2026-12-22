import type { EmailOtpType, User } from "@supabase/supabase-js";

import { UPDATE_PASSWORD_PATH } from "@/lib/auth/update-password-path";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/validations/schemas";

// O link dos e-mails de acesso (confirmar o cadastro, criar senha nova, trocar o e-mail). O modelo
// (supabase/templates) aponta direto para o app e leva o token:
//   <site>/auth/confirm?token_hash=...&type=email&redirect_to=<endereço pedido em emailRedirectTo>
// Assim o link abre em qualquer aparelho. O padrão do Supabase ({{ .ConfirmationURL }}) volta com um
// código que só vale no navegador que fez o pedido: quem se cadastrava no computador e abria o e-mail
// no celular lia que o link era inválido.

/** Os tipos de link de e-mail do Supabase Auth. */
const TYPES: readonly EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

export function emailLinkType(value: unknown): EmailOtpType | null {
  return TYPES.find((type) => type === value) ?? null;
}

/**
 * O `next` que o app pôs no endereço pedido ao Supabase (`redirect_to`), ainda sem conferir: passe
 * por emailLinkNext. Endereço de outro site não conta.
 */
export function nextFromRedirectTo(redirectTo: string | null): string | null {
  if (!redirectTo || !URL.canParse(redirectTo)) return null;
  const url = new URL(redirectTo);
  if (url.origin !== new URL(publicEnv.NEXT_PUBLIC_SITE_URL).origin) return null;
  return url.searchParams.get("next");
}

/**
 * Para onde a pessoa vai depois do link, sempre dentro deste site. Sem destino, a troca de senha vai
 * para a tela da senha nova, e o resto, para as academias.
 */
export function emailLinkNext(next: unknown, type: EmailOtpType | null): string {
  return safeNextPath(next, type === "recovery" ? UPDATE_PASSWORD_PATH : "/app");
}

/**
 * Este e-mail foi cadastrado mais de uma vez antes de ser confirmado? O Supabase guarda a senha do
 * primeiro pedido e ignora as seguintes, sem avisar: a que vale pode ser de outra pessoa, que digitou
 * este e-mail antes. O primeiro e-mail sai no mesmo pedido que cria a conta, que tem 10 s para
 * responder; intervalo maior é de outro pedido (na nuvem, o segundo só sai 60 s depois).
 */
export function signedUpAgain(
  user: Pick<User, "created_at" | "confirmation_sent_at"> | null,
): boolean {
  // Data que falta vira NaN, e a comparação dá falso.
  const sentAt = Date.parse(user?.confirmation_sent_at ?? "");
  return sentAt - Date.parse(user?.created_at ?? "") > 10_000;
}
