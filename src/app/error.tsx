"use client";

import { PAGE_ERROR_TEXT, PAGE_ERROR_TITLE } from "@/components/errors/error-text";
import { Logo } from "@/components/brand/logo";
import { RetryActions } from "@/components/errors/error-actions";
import { ErrorCode } from "@/components/errors/error-code";
import { ErrorScene } from "@/components/errors/error-scene";

/**
 * Erro inesperado fora das páginas da academia (login, conta, plataforma): a página inteira troca
 * por este aviso, com o logotipo, o Beltinho triste e as mesmas saídas da página de erro da
 * academia ("Tentar de novo" e "Voltar ao início"). Os formulários sem conexão não chegam aqui
 * (settledAction). Com o código de referência do erro (digest, Sprint 10a), quando houver.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="flex flex-1 flex-col px-4 py-6 sm:px-8 sm:py-8">
      <Logo href="/app" height={30} />
      <main id="conteudo" className="flex flex-1 items-center justify-center py-10">
        <ErrorScene
          role="alert"
          pose="tristeza"
          title={PAGE_ERROR_TITLE}
          text={PAGE_ERROR_TEXT}
          actions={<RetryActions retry={retry} home="/app" />}
          footnote={<ErrorCode error={error} />}
          className="max-w-3xl"
        />
      </main>
    </div>
  );
}
