import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { BeltInfo } from "@/components/students/belt-chip";
import { studentPath } from "@/lib/classes/paths";
import {
  type EligibilityRow,
  noStepText,
  stepLabel,
  type StudentCard,
  stepWarnings,
} from "@/lib/graduation/domain";
import { approverAction, cardSteps, rulesPathForTrack } from "@/lib/graduation/list-view";
import { approveGraduationPath, confirmBeltPath } from "@/lib/graduation/paths";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { SituationBadge, StepDetails } from "./criteria";

// Linha de um aluno numa lista da tela Graduações (design v2, ref-v2-01): avatar e nome em
// destaque, a faixa atual desenhada, cada passo com a situação calculada pelo banco e os critérios
// (com a origem), reduções oficiais e avisos, e a ação em botão suave. No computador largo vira
// uma linha de tabela leve; no celular, um bloco empilhado. Os passos "ainda não" ficam só na ficha.

/** Colunas da linha no computador largo (as mesmas do cabeçalho da lista, QueueHeader). */
const QUEUE_COLUMNS =
  "xl:grid-cols-[minmax(0,16rem)_minmax(0,12rem)_minmax(0,1fr)_auto] xl:gap-x-6";

/** Cabeçalho visual das colunas (só no computador largo; o leitor de tela lê cada linha). */
export function QueueHeader() {
  return (
    <div
      aria-hidden
      className={cn(
        "text-muted-foreground border-border/70 hidden border-b pb-3 text-sm xl:grid",
        QUEUE_COLUMNS,
      )}
    >
      <span>Aluno</span>
      <span>Faixa atual</span>
      <span>Próximo passo</span>
      <span className="sr-only">Ação</span>
    </div>
  );
}

function StepBlock({ row, rulesHref }: { row: EligibilityRow; rulesHref: string | null }) {
  const label = stepLabel(row);
  return (
    <li className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {label ? <h4 className="text-[0.9375rem] font-bold">{label}</h4> : null}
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

/** Botão suave da linha ("Avaliar ↗"): fundo azul-claro, texto da marca, alvo de 44 px. */
const softAction =
  "bg-brand-soft text-brand hover:bg-brand/12 focus-visible:ring-ring/50 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-bold whitespace-nowrap outline-none transition-colors focus-visible:ring-3";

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
    <li className={cn("grid min-w-0 gap-4 py-5 xl:items-start", QUEUE_COLUMNS)}>
      <div className="flex min-w-0 items-center gap-3">
        <InitialsAvatar name={card.fullName} className="size-11" />
        <div className="grid min-w-0">
          <h3 className="min-w-0 text-base leading-snug font-bold wrap-anywhere">
            <Link
              href={href}
              className="hover:text-brand focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            >
              {card.fullName}
            </Link>
          </h3>
          <p className="text-muted-foreground text-sm tabular-nums">{meta}</p>
        </div>
      </div>

      <div className="min-w-0 xl:pt-2.5">
        {toConfirm ? (
          first.declaredBelt ? (
            <BeltInfo belt={first.declaredBelt} degree={first.declaredDegree} note="declarada" />
          ) : (
            <span className="text-muted-foreground text-sm">Sem faixa declarada</span>
          )
        ) : first.belt ? (
          <BeltInfo belt={first.belt} degree={first.degree} />
        ) : (
          <span className="text-muted-foreground text-sm">Faixa não informada</span>
        )}
      </div>

      <div className="grid min-w-0 gap-3 xl:pt-2.5">
        {steps.length > 0 ? (
          <ul className="grid gap-4">
            {steps.map((s) => (
              <StepBlock
                key={`${s.stepKind}-${s.targetLevelId}-${s.targetDegree}`}
                row={s}
                rulesHref={rulesHref}
              />
            ))}
          </ul>
        ) : toConfirm ? (
          <p className="text-muted-foreground text-sm">
            Confirme a faixa atual antes de avaliar o próximo passo.
          </p>
        ) : card.list === "no_step" ? (
          <div className="grid gap-1.5 text-sm">
            <p>{noStepText(first.track, first.birthDate)}</p>
            {first.beltSince ? (
              <p className="text-muted-foreground">
                Na faixa desde {formatDateBR(first.beltSince)}. Idade no ano: {first.yearAge}.
              </p>
            ) : null}
          </div>
        ) : null}
        {hidden ? (
          <p className="text-sm">
            <Link
              href={href}
              className="text-action-ink inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
            >
              Outros passos na ficha do aluno.
            </Link>
          </p>
        ) : null}
      </div>

      <div className="flex xl:justify-end">
        {action === "confirm" ? (
          <Link href={confirmBeltPath(slug, card.studentId)} className={softAction}>
            Confirmar faixa atual<span className="sr-only"> de {card.fullName}</span>
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        ) : action === "evaluate" ? (
          <Link href={approveGraduationPath(slug, card.studentId)} className={softAction}>
            Avaliar<span className="sr-only"> {card.fullName}</span>
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        ) : (
          <Link
            href={href}
            className={cn(
              softAction,
              "border-border text-foreground hover:bg-muted border bg-transparent",
            )}
          >
            Ver aluno<span className="sr-only"> {card.fullName}</span>
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}
