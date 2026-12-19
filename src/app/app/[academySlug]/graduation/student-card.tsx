import Link from "next/link";

import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { studentPath } from "@/lib/classes/paths";
import {
  type EligibilityRow,
  stepLabel,
  type StudentCard,
  stepWarnings,
} from "@/lib/graduation/domain";
import { approverAction, cardSteps, rulesPathForTrack } from "@/lib/graduation/list-view";
import { approveGraduationPath, confirmBeltPath } from "@/lib/graduation/paths";

import { SituationBadge, StepDetails } from "./criteria";

// Cartão de um aluno na tela Graduação: faixa atual, cada passo com a situação calculada pelo
// banco, os critérios (com a origem), reduções oficiais e avisos. Status sempre ícone + texto.
// Os passos "ainda não" ficam só na ficha do aluno.

function StepBlock({ row, rulesHref }: { row: EligibilityRow; rulesHref: string | null }) {
  const label = stepLabel(row);
  return (
    <li className="grid gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {label ? <h4 className="font-semibold">{label}</h4> : null}
        <SituationBadge situation={row.situation} />
      </div>
      <StepDetails
        situation={row.situation}
        criteria={row.criteria}
        reductions={row.reductions}
        warnings={stepWarnings(row)}
        rulesHref={rulesHref}
      />
    </li>
  );
}

export function GraduationStudentCard({
  slug,
  card,
  canApprove,
  canEditRules,
  meta,
}: {
  slug: string;
  card: StudentCard;
  canApprove: boolean;
  /** Dono (can.manageGraduationRules): "Definir critérios" nos passos sem critério. */
  canEditRules: boolean;
  /** "Matrícula 0006, 12 anos" (studentMetaLine). */
  meta: string;
}) {
  const first = card.steps[0];
  if (!first) return null;
  const toConfirm = card.list === "to_confirm";
  // "A confirmar" é uma linha só, sem passo (a situação já vai no título da lista).
  const { steps, hidden } = toConfirm ? { steps: [], hidden: false } : cardSteps(card);
  const action = canApprove ? approverAction(card) : null;
  const href = studentPath(slug, card.studentId);
  const rulesHref = canEditRules ? rulesPathForTrack(slug, first.track) : null;

  return (
    <li className="bg-card ring-foreground/10 grid min-w-0 gap-4 rounded-xl p-4 ring-1">
      <div className="grid min-w-0 gap-1.5">
        <h3 className="min-w-0 text-base font-semibold wrap-anywhere">
          <Link
            href={href}
            className="text-primary inline-flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            {card.fullName}
          </Link>
        </h3>
        <p className="text-muted-foreground text-sm tabular-nums">{meta}</p>
        {toConfirm ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {first.declaredBelt ? (
              <>
                <BeltChip belt={first.declaredBelt} degree={first.declaredDegree} />
                <span className="text-muted-foreground text-sm">declarada</span>
              </>
            ) : (
              <span className="text-muted-foreground text-sm">Sem faixa declarada</span>
            )}
          </p>
        ) : (
          <p>
            <BeltChip belt={first.belt} degree={first.degree} />
          </p>
        )}
      </div>

      {steps.length > 0 ? (
        <ul className="divide-y">
          {steps.map((s) => (
            <StepBlock
              key={`${s.stepKind}-${s.targetLevelId}-${s.targetDegree}`}
              row={s}
              rulesHref={rulesHref}
            />
          ))}
        </ul>
      ) : null}

      {hidden ? (
        <p className="text-sm">
          <Link
            href={href}
            className="text-primary inline-flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            Outros passos na ficha do aluno.
          </Link>
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {action === "confirm" ? (
          <Button asChild className="h-11 px-4">
            <Link href={confirmBeltPath(slug, card.studentId)}>
              Confirmar faixa atual<span className="sr-only"> de {card.fullName}</span>
            </Link>
          </Button>
        ) : action === "evaluate" ? (
          <Button asChild className="h-11 px-4">
            <Link href={approveGraduationPath(slug, card.studentId)}>
              Avaliar<span className="sr-only"> {card.fullName}</span>
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline" className="h-11 px-4">
            <Link href={href}>
              Ver aluno<span className="sr-only"> {card.fullName}</span>
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}
