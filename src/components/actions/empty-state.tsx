import type { ReactNode } from "react";

import { Beltinho } from "@/components/app/beltinho";
import { Card } from "@/components/ui/card";

/**
 * Nada para fazer (Ações, Sprint 08a): o Beltinho em Oss, "Tudo em dia por aqui" e uma frase do
 * que o app olha. O texto diz tudo: a imagem é decorativa.
 */
export function ActionsEmptyState({
  title = "Tudo em dia por aqui",
  description,
  action,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="items-center px-6 py-8 text-center sm:py-10">
      <Beltinho
        pose="oss"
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
