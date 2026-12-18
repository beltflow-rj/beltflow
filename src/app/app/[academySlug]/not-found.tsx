"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { Button } from "@/components/ui/button";

/**
 * Página não encontrada DENTRO da academia (aula, turma ou aluno que não existe nesta academia,
 * ou que o papel não pode ver, como a chamada para o financeiro): o menu da academia continua no
 * topo e a volta é para o início dela. Mesma frase da página geral: não diz se o registro existe.
 */
export default function AcademyNotFound() {
  const { academySlug } = useParams<{ academySlug?: string }>();
  const home = academySlug ? `/app/${academySlug}` : "/app";
  return (
    <div className="mt-2 grid justify-items-start gap-4 py-8">
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="text-muted-foreground max-w-md">
        A página não existe ou você não tem acesso a ela.
      </p>
      <Button asChild variant="outline" className="h-11 px-4">
        <Link href={home}>
          <ArrowLeft aria-hidden />
          Voltar ao início
        </Link>
      </Button>
    </div>
  );
}
