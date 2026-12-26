import type { FamilyOpen } from "@/lib/data/portal";
import type { SectionResult } from "@/lib/sections";
import { cn } from "@/lib/utils";

import { AcademyPhone } from "./academy-phone";
import { familyOpenText } from "./view";

/**
 * O total em aberto de todos os filhos, para quem tem mais de um: a página mostra um filho por vez, e "quanto devo?"
 * pedia trocar de filho e somar de cabeça. Com o deste filho em dia, o telefone da academia vem aqui: quem deve é o irmão,
 * e ele só aparecia na ficha dele. Se a soma falhar, diz isso, para ninguém achar que não deve nada.
 */
export function FamilyOpenLine({
  family,
  phone = null,
  className,
}: {
  family: SectionResult<FamilyOpen | null>;
  /** O telefone da academia, só quando a tela ainda não o mostra; null: nada aparece. */
  phone?: string | null;
  className?: string;
}) {
  if (family.ok && !family.value) return null;
  const text = family.ok && family.value ? familyOpenText(family.value) : null;
  return (
    <div className={cn("grid gap-3", className)}>
      <p className="text-sm text-pretty tabular-nums">
        {text ? (
          <>
            <strong className="font-bold">{text.total}</strong>
            {text.overdue ? ` ${text.overdue}` : ""}
          </>
        ) : (
          "Não foi possível somar agora o que está em aberto dos seus filhos."
        )}
      </p>
      {family.ok && family.value && family.value.openCents > 0 ? (
        <AcademyPhone phone={phone} />
      ) : null}
    </div>
  );
}
