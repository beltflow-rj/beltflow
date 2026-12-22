"use client";

import { useParams } from "next/navigation";

import { PAGE_ERROR_TEXT, PAGE_ERROR_TITLE } from "@/components/errors/error-text";
import { Card } from "@/components/ui/card";
import { RetryActions } from "@/components/errors/error-actions";
import { ErrorCode } from "@/components/errors/error-code";
import { ErrorScene } from "@/components/errors/error-scene";
import { SupportOpenButton } from "@/components/support/support-sheet";

/**
 * Erro inesperado ao montar uma página da academia: só o conteúdo da página troca por este aviso,
 * com o Beltinho triste. O layout da academia fica, com o menu e o aviso de marcação de chamada não
 * salva. Os formulários sem conexão não chegam aqui (settledAction: o erro fica no formulário, com o
 * que foi digitado). "Voltar ao início" leva ao início da academia. Nunca mostra detalhes técnicos.
 */
export default function AcademyError({ error, retry }: { error: unknown; retry: () => void }) {
  const params = useParams<{ academySlug?: string }>();
  const home = params?.academySlug ? `/app/${params.academySlug}` : "/app";
  return (
    <Card className="mt-2 px-6 py-8 sm:px-10 sm:py-10">
      <ErrorScene
        role="alert"
        pose="tristeza"
        title={PAGE_ERROR_TITLE}
        text={PAGE_ERROR_TEXT}
        actions={<RetryActions retry={retry} home={home} />}
        footnote={
          <ErrorCode
            error={error}
            next={(digest) => (
              <>
                <p>Se o problema continuar, mande este código pelo Fale com a BeltFlow.</p>
                {/* Abre a folha com o código já escrito (UX-B5); fora do provider, não aparece. */}
                <SupportOpenButton
                  className="mt-2 w-fit"
                  prefill={{
                    kind: "problem",
                    body: `Código do erro: ${digest}\n\nO que eu estava fazendo: `,
                  }}
                >
                  Mandar o código para a BeltFlow
                </SupportOpenButton>
              </>
            )}
          />
        }
      />
    </Card>
  );
}
