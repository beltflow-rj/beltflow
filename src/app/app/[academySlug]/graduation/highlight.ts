import type { BeltinhoPose } from "@/components/app/beltinho";
import type { GraduationList } from "@/lib/graduation/domain";
import { startingBeltsPath } from "@/lib/graduation/paths";

// Cartão de destaque da tela Graduações (design v2, ref-v2-01). Os números vêm das listas que o
// banco calculou (graduation_eligibility). O texto nunca diz que alguém foi ou será promovido:
// "pronto para avaliação" não é aprovação, e quem decide é sempre o mestre.

export type GraduationHighlight = {
  title: string;
  description: string;
  pose: BeltinhoPose;
  /** Uma lista da própria página (ex.: "#prontos") ou a tela "Conferir faixas", e o texto do botão. */
  action: { href: string; label: string } | null;
};

function students(n: number): string {
  return n === 1 ? "1 aluno" : `${n} alunos`;
}

export function graduationHighlight(
  counts: Record<GraduationList, number>,
  canApprove: boolean,
  slug: string,
): GraduationHighlight {
  const toEvaluate = counts.ready + counts.adult_transition;
  if (toEvaluate > 0) {
    return {
      title: `${students(toEvaluate)} para avaliar`,
      description: canApprove
        ? "Estão prontos para avaliação. Confira os critérios e o histórico antes de decidir."
        : "Estão prontos para avaliação. Quem decide a graduação é o mestre.",
      pose: "faixa",
      action: {
        href: counts.adult_transition > 0 ? "#passagem" : "#prontos",
        label: "Ver quem está pronto",
      },
    };
  }
  if (counts.to_confirm > 0) {
    return {
      title: "Ninguém pronto para avaliar agora",
      description: `${students(counts.to_confirm)} com faixa a confirmar. Com a faixa confirmada, o BeltFlow passa a acompanhar o próximo passo.`,
      pose: "duvida",
      action: canApprove ? { href: startingBeltsPath(slug), label: "Conferir faixas" } : null,
    };
  }
  return {
    title: "Ninguém pronto para avaliar agora",
    description:
      counts.near > 0
        ? `${students(counts.near)} perto do próximo passo. Bom treino até lá.`
        : "Quando um aluno cumprir os critérios, ele aparece aqui.",
    pose: "duvida",
    action: counts.near > 0 ? { href: "#proximos", label: "Ver os próximos" } : null,
  };
}
