import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CircleSlash,
  ClipboardX,
  Info,
  type LucideIcon,
  Minus,
  ShieldAlert,
  TriangleAlert,
  X,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import {
  type Criterion,
  criterionText,
  type EligibilityWarning,
  NO_CRITERION_HINT,
  PARTIAL_DATA_FOOTNOTE,
  type Reduction,
  reductionText,
  type Situation,
  SITUATION_LABELS,
  WARNING_TEXT,
} from "@/lib/graduation/domain";
import { SEAL_REASON, SEAL_TEXT, type SealKey } from "@/lib/graduation/student-view";
import { cn } from "@/lib/utils";

// Peças da graduação usadas na lista, na aprovação e na ficha do aluno (Sprint 04): a situação de
// cada passo, as linhas dos critérios (cumprido, não cumprido ou não conta), reduções, avisos e os
// selos. Sem estado nem hooks: servem ao servidor e ao cliente. Status sempre ícone + texto.

const SITUATION_STYLE: Record<Situation, { icon: LucideIcon; tone: string; pill: string }> = {
  ready: { icon: CircleCheck, tone: "text-success", pill: "bg-success-soft" },
  near: { icon: CircleDot, tone: "text-info", pill: "bg-info-soft" },
  no_criterion: { icon: CircleDashed, tone: "text-warning", pill: "bg-warning-soft" },
  not_yet: { icon: CircleSlash, tone: "text-muted-foreground", pill: "bg-muted" },
  registration_only: { icon: Info, tone: "text-info", pill: "bg-info-soft" },
  no_step: { icon: CircleSlash, tone: "text-muted-foreground", pill: "bg-muted" },
  to_confirm: { icon: CircleHelp, tone: "text-warning", pill: "bg-warning-soft" },
  not_graduable: { icon: CircleSlash, tone: "text-muted-foreground", pill: "bg-muted" },
};

/**
 * Situação do passo, em pílula suave com ícone e texto (nunca só cor); `suffix`: " nessa data",
 * na aprovação. O texto fica na cor do texto (contraste AA sobre qualquer fundo suave).
 */
export function SituationBadge({ situation, suffix }: { situation: Situation; suffix?: string }) {
  const { icon: Icon, tone, pill } = SITUATION_STYLE[situation];
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        pill,
      )}
    >
      <Icon className={cn("mt-px size-3.5 shrink-0", tone)} aria-hidden />
      <span className="min-w-0">
        {SITUATION_LABELS[situation]}
        {suffix}
      </span>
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

export function CriterionLine({ criterion }: { criterion: Criterion }) {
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

export function Note({ tone, children }: { tone: "info" | "warning"; children: ReactNode }) {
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

/**
 * Critérios, reduções e avisos de um passo. Os avisos já chegam sem repetição (stepWarnings). No
 * passo "sem critério definido", a dica e, para o dono, o link para definir os critérios.
 */
export function StepDetails({
  situation,
  criteria,
  reductions,
  warnings,
  rulesHref,
}: {
  situation: Situation;
  criteria: readonly Criterion[];
  reductions: readonly Reduction[];
  warnings: readonly EligibilityWarning[];
  /** Só para quem edita os critérios (can.manageGraduationRules), já na aba da trilha. */
  rulesHref?: string | null;
}) {
  const noCriterion = situation === "no_criterion";
  if (criteria.length === 0 && reductions.length === 0 && warnings.length === 0 && !noCriterion) {
    return null;
  }
  return (
    <ul className="text-foreground/85 grid gap-1.5 text-sm">
      {criteria.map((c, i) => (
        <CriterionLine key={`${c.key}-${i}`} criterion={c} />
      ))}
      {reductions.map((r) => (
        <Note key={`${r.item}-${r.source}`} tone="info">
          {reductionText(r)}
        </Note>
      ))}
      {warnings.map((w) => (
        <Note key={w} tone={w === "official_reduction" ? "info" : "warning"}>
          {WARNING_TEXT[w]}
        </Note>
      ))}
      {noCriterion ? (
        <Note tone="info">
          {NO_CRITERION_HINT}
          {rulesHref ? (
            <>
              {" "}
              <Link
                href={rulesHref}
                className="text-action-ink inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
              >
                Definir critérios
              </Link>
            </>
          ) : null}
        </Note>
      ) : null}
    </ul>
  );
}

/** Nota única por página quando alguma contagem de aulas sai com "dados parciais". */
export function PartialDataFootnote({ className }: { className?: string }) {
  return (
    <p className={cn("text-muted-foreground flex items-start gap-2 text-sm", className)}>
      <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{PARTIAL_DATA_FOOTNOTE}</span>
    </p>
  );
}

const SEAL_ICON: Record<SealKey, LucideIcon> = { official: ShieldAlert, academy: ClipboardX };

/**
 * Selo de um registro, cada um com o próprio ícone (escudo: IBJJF; prancheta: academia), e a
 * linha que diz o motivo.
 */
export function Seal({ seal }: { seal: SealKey }) {
  const Icon = SEAL_ICON[seal];
  return (
    <span className="grid min-w-0 gap-0.5">
      <span className="border-warning/50 inline-flex w-fit max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold">
        <Icon className="text-warning size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0">{SEAL_TEXT[seal]}</span>
      </span>
      <span className="text-muted-foreground text-xs">{capitalize(SEAL_REASON[seal])}</span>
    </span>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}
