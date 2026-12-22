import type { ReactNode } from "react";

import { Beltinho } from "@/components/app/beltinho";
import { Card } from "@/components/ui/card";

/**
 * Estado vazio das telas de alunos (design v2): o Beltinho em Dúvida, o título e a frase do que
 * fazer, e a ação (se houver). O texto diz tudo: a imagem é decorativa.
 */
export function StudentsEmptyState({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="items-center px-6 py-8 text-center sm:py-10">
      <Beltinho
        pose="duvida"
        decorative
        small
        className="[--beltinho-size:7.5rem] sm:[--beltinho-size:9rem]"
      />
      <div className="grid max-w-[46ch] gap-1.5">
        <p className="text-lg font-extrabold tracking-[-0.01em] text-balance">{title}</p>
        {description ? (
          <p className="text-muted-foreground text-sm text-pretty">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex flex-wrap justify-center gap-3">{action}</div> : null}
    </Card>
  );
}
