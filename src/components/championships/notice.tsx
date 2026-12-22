import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { Beltinho } from "@/components/app/beltinho";
import { Card } from "@/components/ui/card";
import { CHAMPIONSHIPS_DISCLAIMER } from "@/lib/championships/domain";

/** O aviso fixo dos campeonatos (plano 4.1): "Datas e regras podem mudar…". */
export function ChampionshipsDisclaimer({ children }: { children?: ReactNode }) {
  return (
    <div
      role="note"
      data-slot="championships-disclaimer"
      className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
    >
      <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
      <p className="text-pretty">
        <strong className="font-bold">{CHAMPIONSHIPS_DISCLAIMER}</strong>
        {children ? <> {children}</> : null}
      </p>
    </div>
  );
}

/** Estado vazio dos campeonatos: o Beltinho em Dúvida, o título, a frase e a ação (se houver). */
export function ChampionshipsEmptyState({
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
