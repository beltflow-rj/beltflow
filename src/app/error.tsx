"use client";

import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

// Nunca exibimos detalhes técnicos do erro ao usuário.
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="conteudo"
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <h1 className="text-2xl font-bold">Algo deu errado</h1>
      <p className="text-muted-foreground max-w-md">
        Não foi possível carregar esta página. Tente de novo em instantes.
      </p>
      <Button className="h-11 px-4" onClick={reset}>
        <RotateCcw aria-hidden />
        Tentar de novo
      </Button>
    </main>
  );
}
