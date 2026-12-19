"use client";

import { useParams } from "next/navigation";

import { Card } from "@/components/ui/card";
import { BackHomeAction } from "@/components/errors/error-actions";
import { ErrorScene } from "@/components/errors/error-scene";

/**
 * Página não encontrada DENTRO da academia (aula, turma ou aluno que não existe nesta academia,
 * ou que o papel não pode ver, como a chamada para o financeiro): o menu da academia continua ao
 * lado, o Beltinho aparece em dúvida e a volta é para o início dela. Mesma frase da página geral:
 * não diz se o registro existe.
 */
export default function AcademyNotFound() {
  const { academySlug } = useParams<{ academySlug?: string }>();
  const home = academySlug ? `/app/${academySlug}` : "/app";
  return (
    <Card className="mt-2 px-6 py-8 sm:px-10 sm:py-10">
      <ErrorScene
        pose="duvida"
        title="Página não encontrada"
        text="A página não existe ou você não tem acesso a ela."
        actions={<BackHomeAction home={home} />}
      />
    </Card>
  );
}
