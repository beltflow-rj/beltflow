"use client";

import { useParams } from "next/navigation";

import { BackHomeAction } from "@/components/errors/error-actions";
import { ErrorScene } from "@/components/errors/error-scene";
import { portalPath } from "@/components/portal/view";
import { Card } from "@/components/ui/card";

/**
 * Página não encontrada DENTRO do portal de uma academia (aluno do `?aluno=` que a conta não vê,
 * certificado de outro aluno): as abas continuam no topo e a volta é para o Início do portal.
 * Mesma frase das outras: não diz se o registro existe.
 */
export default function PortalAcademyNotFound() {
  const { academySlug } = useParams<{ academySlug?: string }>();
  const home = academySlug ? portalPath(academySlug) : "/portal";
  return (
    <Card className="px-6 py-8 sm:px-10 sm:py-10">
      <ErrorScene
        pose="duvida"
        title="Página não encontrada"
        text="A página não existe ou você não tem acesso a ela."
        actions={<BackHomeAction home={home} label="Voltar ao portal" />}
      />
    </Card>
  );
}
