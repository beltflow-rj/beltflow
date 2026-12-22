import type { BeltinhoPose } from "@/components/app/beltinho";
import type { RollLiveCounts } from "@/components/classes/roll-state";
import type { SessionStatus } from "@/lib/classes/domain";

// Cartão de destaque da chamada (design v2, referência "Chamada em dia"): o resumo da chamada com
// as contagens que a tela já mostra (rollCounts), atualizado a cada toque. Só apresentação: não
// lê nem grava nada. Testado em tests/unit/attendance-roll-highlight.test.ts.

export type RollHighlight = {
  eyebrow: string;
  title: string;
  description: string;
  pose: BeltinhoPose;
  /** Laranja só na "Chamada em dia" (como a referência); o resto no azul-marinho. */
  tone: "navy" | "orange";
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "2 faltas e 1 justificada registradas." / "Nenhuma falta registrada." */
function absencesText({ absent, excused }: RollLiveCounts): string {
  if (absent === 0 && excused === 0) return "Nenhuma falta registrada.";
  const parts = [
    absent > 0 ? plural(absent, "falta", "faltas") : null,
    excused > 0 ? plural(excused, "justificada", "justificadas") : null,
  ].filter((part): part is string => part !== null);
  const many = absent + excused > 1;
  return `${parts.join(" e ")} ${many ? "registradas" : "registrada"}.`;
}

/**
 * Mensagem do destaque. Nada na aula cancelada, na lista vazia nem com falha à vista (o aviso de
 * falha já fala por ela). Chamada fechada: o resultado. Aberta e com todos marcados e salvos:
 * "Chamada em dia". Senão, quantos já têm marcação. Enquanto está aberta, diz que falta fechar e o
 * que isso muda: a falta de quem ficou sem marcação só nasce ao fechar, e a frequência só conta a
 * aula fechada.
 */
export function rollHighlight({
  counts,
  status,
  canEdit,
  saving,
  failed,
}: {
  counts: RollLiveCounts;
  status: SessionStatus;
  canEdit: boolean;
  /** Marcações a caminho do banco. */
  saving: number;
  /** Marcações que falharam (com aviso na tela). */
  failed: number;
}): RollHighlight | null {
  if (status === "cancelled" || failed > 0) return null;
  const { present, unmarked } = counts;
  const total = present + counts.absent + counts.excused + unmarked;
  if (total === 0) return null;
  const presentTitle = `${present} de ${total} ${total === 1 ? "presente" : "presentes"}`;

  if (status === "closed") {
    return {
      eyebrow: "Chamada fechada",
      title: presentTitle,
      description: absencesText(counts),
      pose: "piscada",
      tone: "navy",
    };
  }
  if (unmarked === 0 && saving === 0) {
    return {
      eyebrow: "Chamada em dia",
      title: presentTitle,
      description: canEdit
        ? `${absencesText(counts)} Agora é só fechar a chamada, para a aula contar na frequência.`
        : absencesText(counts),
      pose: "oss",
      tone: "orange",
    };
  }
  return {
    eyebrow: "Chamada aberta",
    title: `${total - unmarked} de ${total} ${total === 1 ? "marcado" : "marcados"}`,
    description: canEdit
      ? "Cada toque em Presente, Falta ou Justificada já fica salvo. No fim da aula, feche a chamada: quem ficou sem marcação leva falta."
      : "A equipe do tatame está registrando a presença.",
    pose: "guarda",
    tone: "navy",
  };
}
