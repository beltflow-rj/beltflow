"use client";

import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Erro inesperado numa página da academia (a página não veio do servidor, ou uma ação de um
 * formulário ficou sem resposta): só o conteúdo da página troca por este aviso. O layout da
 * academia fica, com o cabeçalho, o menu e o aviso de marcação de chamada não salva. Nunca mostra
 * detalhes técnicos do erro, e o texto vale para os dois casos. "Tentar de novo" busca a página de
 * novo no servidor.
 */
export default function AcademyError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="mt-2 grid justify-items-start gap-4 py-8">
      <h1 className="text-2xl font-bold">Algo deu errado</h1>
      <p className="text-muted-foreground max-w-md">
        Não foi possível concluir. Confira a conexão e tente de novo.
      </p>
      <Button type="button" className="h-11 px-4" onClick={() => retry()}>
        <RotateCcw aria-hidden />
        Tentar de novo
      </Button>
    </div>
  );
}
