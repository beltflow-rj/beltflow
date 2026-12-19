"use client";

import { House, RotateCcw } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/** Título e texto das páginas de erro (a da academia e a raiz dizem o mesmo). */
export const PAGE_ERROR_TITLE = "Não foi possível carregar esta página";
export const PAGE_ERROR_TEXT = "Toque em Tentar de novo. Se não resolver, volte ao início.";

/**
 * Página que não carregou (error.tsx): o que houve e as duas saídas, "Tentar de novo" (busca a
 * página de novo no servidor) e "Voltar ao início". Nunca mostra detalhes técnicos do erro.
 */
export function PageError({
  retry,
  home,
  centered = false,
}: {
  retry: () => void;
  home: string;
  centered?: boolean;
}) {
  return (
    <>
      <h1 className="text-2xl font-bold">{PAGE_ERROR_TITLE}</h1>
      <p className="text-muted-foreground max-w-md">{PAGE_ERROR_TEXT}</p>
      <div className={centered ? "flex flex-wrap justify-center gap-2" : "flex flex-wrap gap-2"}>
        <Button type="button" className="h-11 px-4" onClick={() => retry()}>
          <RotateCcw aria-hidden />
          Tentar de novo
        </Button>
        <Button asChild variant="outline" className="h-11 px-4">
          <Link href={home}>
            <House aria-hidden />
            Voltar ao início
          </Link>
        </Button>
      </div>
    </>
  );
}
