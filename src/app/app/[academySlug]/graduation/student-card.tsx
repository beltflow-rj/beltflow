import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  Circle,
  Info,
  type LucideIcon,
  Minus,
  TriangleAlert,
  X,
} from "lucide-react";
import Link from "next/link";

import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { studentPath } from "@/lib/classes/paths";
import {
  type Criterion,
  criterionText,
  type EligibilityRow,
  reductionText,
  type Situation,
  stepLabel,
  type StudentCard,
  WARNING_TEXT,
} from "@/lib/graduation/domain";
import { approverAction, SITUATION_LABELS } from "@/lib/graduation/list-view";
import { approveGraduationPath, confirmBeltPath } from "@/lib/graduation/paths";
import { cn } from "@/lib/utils";

// Cartão de um aluno na tela Graduação: faixa atual, cada passo com a situação calculada pelo
// banco, os critérios (com a origem), reduções oficiais e avisos. Status sempre ícone + texto.

const SITUATION_STYLE: Record<Situation, { icon: LucideIcon; tone: string }> = {
  ready: { icon: CircleCheck, tone: "text-success" },
  near: { icon: CircleDot, tone: "text-info" },
  no_criterion: { icon: CircleDashed, tone: "text-warning" },
  not_yet: { icon: Circle, tone: "text-muted-foreground" },
  registration_only: { icon: Circle, tone: "text-muted-foreground" },
  to_confirm: { icon: CircleHelp, tone: "text-warning" },
  not_graduable: { icon: Circle, tone: "text-muted-foreground" },
};

function SituationBadge({ situation }: { situation: Situation }) {
  const { icon: Icon, tone } = SITUATION_STYLE[situation];
  return (
    <span
      className={cn(
        "bg-muted inline-flex max-w-full items-start gap-1.5 rounded-2xl px-2.5 py-1 text-xs font-semibold",
        tone,
      )}
    >
      <Icon className="mt-px size-3.5 shrink-0" aria-hidden />
      <span className="text-foreground min-w-0">{SITUATION_LABELS[situation]}</span>
    </span>
  );
}

const CRITERION_STATE: Record<
  "met" | "unmet" | "uncounted",
  { icon: LucideIcon; tone: string; sr: string }
> = {
  met: { icon: Check, tone: "text-success", sr: "Cumprido: " },
  unmet: { icon: X, tone: "text-muted-foreground", sr: "Ainda não cumprido: " },
  uncounted: { icon: Minus, tone: "text-muted-foreground", sr: "Não conta: " },
};

function CriterionLine({ criterion }: { criterion: Criterion }) {
  const state = criterion.met === null ? "uncounted" : criterion.met ? "met" : "unmet";
  const { icon: Icon, tone, sr } = CRITERION_STATE[state];
  return (
    <li className="flex items-start gap-2">
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} aria-hidden />
      <span className="min-w-0 wrap-anywhere">
        <span className="sr-only">{sr}</span>
        {criterionText(criterion)}
      </span>
    </li>
  );
}

function Note({ tone, children }: { tone: "info" | "warning"; children: string }) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <li className="flex items-start gap-2">
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-info" : "text-warning")}
        aria-hidden
      />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </li>
  );
}

function StepBlock({ row }: { row: EligibilityRow }) {
  const label = stepLabel(row);
  return (
    <li className="grid gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {label ? <h4 className="font-semibold">{label}</h4> : null}
        <SituationBadge situation={row.situation} />
      </div>
      {row.criteria.length > 0 || row.reductions.length > 0 || row.warnings.length > 0 ? (
        <ul className="grid gap-1.5 text-sm">
          {row.criteria.map((c, i) => (
            <CriterionLine key={`${c.key}-${i}`} criterion={c} />
          ))}
          {row.reductions.map((r) => (
            <Note key={`${r.item}-${r.source}`} tone="info">
              {reductionText(r)}
            </Note>
          ))}
          {row.warnings
            // A redução oficial já aparece com o artigo nas linhas acima; o aviso genérico só
            // entra quando o banco não detalhou a redução.
            .filter((w) => !(w === "official_reduction" && row.reductions.length > 0))
            .map((w) => (
              <Note key={w} tone={w === "official_reduction" ? "info" : "warning"}>
                {WARNING_TEXT[w]}
              </Note>
            ))}
        </ul>
      ) : null}
    </li>
  );
}

export function GraduationStudentCard({
  slug,
  card,
  canApprove,
}: {
  slug: string;
  card: StudentCard;
  canApprove: boolean;
}) {
  const first = card.steps[0];
  if (!first) return null;
  const toConfirm = card.list === "to_confirm";
  // Passos a mostrar: "a confirmar" é uma linha só, sem passo (a situação já vai no título da lista).
  const steps = toConfirm ? [] : card.steps.filter((s) => s.stepKind !== null);
  const action = canApprove ? approverAction(card) : null;
  const href = studentPath(slug, card.studentId);

  return (
    <li className="bg-card ring-foreground/10 grid min-w-0 gap-4 rounded-xl p-4 ring-1">
      <div className="grid min-w-0 gap-1.5">
        <h3 className="min-w-0 text-base font-semibold wrap-anywhere">
          <Link href={href} className="text-primary underline-offset-4 hover:underline">
            {card.fullName}
          </Link>
        </h3>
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
            <StepBlock key={`${s.stepKind}-${s.targetLevelId}-${s.targetDegree}`} row={s} />
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {action === "confirm" ? (
          <Button asChild className="h-11 px-4">
            <Link href={confirmBeltPath(slug, card.studentId)}>
              Confirmar faixa<span className="sr-only"> de {card.fullName}</span>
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
              Ver aluno<span className="sr-only">: {card.fullName}</span>
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}
