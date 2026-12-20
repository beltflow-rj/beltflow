"use client";

import { ArrowLeft, House, RotateCcw } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/** As duas saídas de uma página que não carregou: buscar de novo no servidor ou voltar ao início. */
export function RetryActions({ retry, home }: { retry: () => void; home: string }) {
  return (
    <>
      <Button type="button" className="h-11 rounded-full px-5" onClick={() => retry()}>
        <RotateCcw aria-hidden />
        Tentar de novo
      </Button>
      <Button asChild variant="outline" className="h-11 rounded-full px-5">
        <Link href={home}>
          <House aria-hidden />
          Voltar ao início
        </Link>
      </Button>
    </>
  );
}

/** A saída de uma página que não existe (ou que o papel não pode ver). */
export function BackHomeAction({
  home,
  label = "Voltar ao início",
}: {
  home: string;
  label?: string;
}) {
  return (
    <Button asChild variant="outline" className="h-11 rounded-full px-5">
      <Link href={home}>
        <ArrowLeft aria-hidden />
        {label}
      </Link>
    </Button>
  );
}
