"use client";

import { useParams } from "next/navigation";

import { PageError } from "@/components/app/page-error";

/**
 * Erro inesperado ao montar uma página da academia: só o conteúdo da página troca por este aviso.
 * O layout da academia fica, com o cabeçalho, o menu e o aviso de marcação de chamada não salva.
 * Os formulários sem conexão não chegam aqui (settledAction: o erro fica no formulário, com o que
 * foi digitado). "Voltar ao início" leva ao início da academia.
 */
export default function AcademyError({ retry }: { error: unknown; retry: () => void }) {
  const params = useParams<{ academySlug?: string }>();
  const home = params?.academySlug ? `/app/${params.academySlug}` : "/app";
  return (
    <div role="alert" className="mt-2 grid justify-items-start gap-4 py-8">
      <PageError retry={retry} home={home} />
    </div>
  );
}
