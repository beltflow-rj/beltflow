"use client";

import { PageError } from "@/components/app/page-error";
import { Logo } from "@/components/brand/logo";

/**
 * Erro inesperado fora das páginas da academia (login, conta, plataforma): a página inteira troca
 * por este aviso, com o logotipo e as mesmas saídas da página de erro da academia ("Tentar de
 * novo" e "Voltar ao início"). Os formulários sem conexão não chegam aqui (settledAction).
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main
      id="conteudo"
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <Logo href="/app" height={28} />
      <PageError retry={retry} home="/app" centered />
    </main>
  );
}
