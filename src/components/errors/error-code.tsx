import type { ReactNode } from "react";

/**
 * O código de referência de um erro (Sprint 10a): o `digest` que o Next põe nos erros que vêm do
 * servidor. Ele não revela detalhe técnico, e o mesmo código fica no log do servidor
 * (src/instrumentation.ts, onRequestError), junto da rota. Assim, quando alguém manda o código pelo
 * "Fale com a BeltFlow", a equipe acha o erro. Texto pequeno e selecionável; sem código, nada.
 */
export function errorDigest(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("digest" in error)) return null;
  const digest = (error as { digest?: unknown }).digest;
  // O digest é curto (números ou letras); qualquer outra coisa não aparece na tela.
  return typeof digest === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(digest) ? digest : null;
}

export function ErrorCode({
  error,
  next,
}: {
  error: unknown;
  /**
   * O que fazer com o código, quando há como mandá-lo dali (a academia, com o "Fale com a BeltFlow").
   * Vem de quem usa, e não daqui: a página de erro da raiz entra em toda rota, e o botão traria junto
   * a folha de suporte, o diálogo e a validação para o login, o portal e o site.
   */
  next?: (digest: string) => ReactNode;
}) {
  const digest = errorDigest(error);
  if (!digest) return null;
  return (
    <div data-error-code className="text-muted-foreground grid gap-1 text-xs text-pretty">
      <p>
        Código do erro:{" "}
        <code className="text-foreground bg-muted rounded-md px-1.5 py-0.5 font-mono text-xs select-all">
          {digest}
        </code>
      </p>
      {next ? (
        next(digest)
      ) : (
        <p>Se o problema continuar, guarde este código para a equipe BeltFlow.</p>
      )}
    </div>
  );
}
