import type { AuthError } from "@supabase/supabase-js";

/**
 * O serviço de login não respondeu: sem rede (status 0), erro dele (5xx), projeto do Supabase
 * bloqueado por cota ou conta em atraso (402), ou uma página que não é resposta dele (a biblioteca
 * não consegue ler, e o erro vem sem status). Pelo status, e não por isAuthRetryableFetchError, que
 * não conhece os do Supabase (402; 540, projeto pausado; 544, demora no gateway).
 */
export function isServiceDown(error: AuthError): boolean {
  return !error.status || error.status >= 500 || error.status === 402;
}

/**
 * O pedido foi recusado por um motivo que não é da pessoa: serviço fora do ar, ou o limite de pedidos
 * ou de e-mails do projeto (429).
 */
export function isServiceFailure(error: AuthError): boolean {
  return isServiceDown(error) || error.status === 429;
}

/**
 * Uma linha no log do servidor, sem dado de ninguém: só o que foi pedido, o status e o código. O
 * e-mail e a mensagem do serviço ficam de fora.
 */
export function logServiceFailure(request: string, error: AuthError): void {
  console.error(
    `[auth] O serviço de login não atendeu o pedido de ${request} (status ${error.status ?? "nenhum"}, código ${error.code ?? "nenhum"}).`,
  );
}
