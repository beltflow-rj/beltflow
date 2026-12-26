import type { FamilyOpen } from "@/lib/data/portal";
import type { SectionResult } from "@/lib/sections";
import { cn } from "@/lib/utils";

import { familyOpenText } from "./view";

/**
 * O total em aberto de todos os filhos, para quem tem mais de um: a página mostra um filho por vez, e "quanto devo?"
 * pedia trocar de filho e somar de cabeça. Se a soma falhar, diz isso, para ninguém achar que não deve nada.
 */
export function FamilyOpenLine({
  family,
  className,
}: {
  family: SectionResult<FamilyOpen | null>;
  className?: string;
}) {
  if (family.ok && !family.value) return null;
  const text = family.ok && family.value ? familyOpenText(family.value) : null;
  return (
    <p className={cn("text-sm text-pretty tabular-nums", className)}>
      {text ? (
        <>
          <strong className="font-bold">{text.total}</strong>
          {text.overdue ? ` ${text.overdue}` : ""}
        </>
      ) : (
        "Não foi possível somar agora o que está em aberto dos seus filhos."
      )}
    </p>
  );
}
