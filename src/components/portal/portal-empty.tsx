import type { ReactNode } from "react";

import { Beltinho } from "@/components/app/beltinho";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Estado vazio do portal: o Beltinho em Dúvida, o título e uma frase dizendo o que acontece a seguir.
 * O texto diz tudo: a imagem é decorativa. `headingLevel` 1 quando é o conteúdo da página inteira.
 */
export function PortalEmptyState({
  title,
  description,
  action,
  headingLevel = 2,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  className?: string;
}) {
  const Heading = `h${headingLevel}` as const satisfies "h1" | "h2" | "h3";
  return (
    <Card className={cn("items-center px-6 py-8 text-center sm:py-10", className)}>
      <Beltinho
        pose="duvida"
        decorative
        small
        className="[--beltinho-size:7.5rem] sm:[--beltinho-size:9rem]"
      />
      <div className="grid max-w-[46ch] gap-1.5">
        <Heading className="text-lg font-extrabold tracking-[-0.01em] text-balance">
          {title}
        </Heading>
        {description ? (
          <p className="text-muted-foreground text-sm text-pretty">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex flex-wrap justify-center gap-3">{action}</div> : null}
    </Card>
  );
}

/**
 * A conta entrou, mas ainda não vê nenhum aluno no portal: em geral, o responsável cujo vínculo a
 * academia ainda não conferiu pessoalmente (plano, 3.2). Nada do aluno aparece até a conferência.
 */
export function PendingLinkNotice({ academyName }: { academyName?: string }) {
  const who = academyName ? `a equipe da ${academyName}` : "a equipe da academia";
  return (
    <PortalEmptyState
      headingLevel={1}
      className="mx-auto max-w-2xl"
      title="A academia ainda precisa confirmar o seu vínculo"
      description={
        <>
          Para proteger os dados do aluno, {who} confere pessoalmente quem é o responsável antes de
          liberar o portal. Fale com ela na próxima vez que for ao treino. Depois da confirmação, é
          só entrar de novo por aqui.
        </>
      }
    />
  );
}

/**
 * A conta entrou, mas não tem portal em nenhuma academia agora (acesso revogado, e-mail trocado no
 * cadastro, aluno que deixou de ser visível). Aviso neutro: não supõe que a pessoa é responsável.
 */
export function NoPortalAccessNotice() {
  return (
    <PortalEmptyState
      headingLevel={1}
      className="mx-auto max-w-2xl"
      title="Esta conta não tem acesso ao portal agora"
      description={
        <>
          Nenhuma academia liberou o portal para esta conta no momento. Se você esperava ver algo
          aqui, fale com a academia.
        </>
      }
    />
  );
}
