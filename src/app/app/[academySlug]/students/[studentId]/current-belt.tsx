import { BeltChip } from "@/components/students/belt-chip";
import type { CurrentBelt } from "@/lib/data/graduation";
import type { BeltColor } from "@/lib/students/domain";

/**
 * Faixa do aluno numa fonte só (regra 11): a atual (student_belts) quando confirmada; sem ela, a
 * declarada no cadastro, com o rótulo "declarada". Vale para os quatro papéis.
 */
export function CurrentBeltChip({
  current,
  declaredBelt,
  declaredDegree,
}: {
  current: CurrentBelt | null;
  declaredBelt: BeltColor | null;
  declaredDegree: number | null;
}) {
  if (current) return <BeltChip belt={current.belt} degree={current.degree} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <BeltChip belt={declaredBelt} degree={declaredDegree} />
      {declaredBelt ? <span className="text-muted-foreground text-xs">declarada</span> : null}
    </span>
  );
}
