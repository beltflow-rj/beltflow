import { ArrowUpRight, CircleCheck, Circle, FileUp, Rocket } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { StatIcon } from "@/components/app/stat-card";
import { Card } from "@/components/ui/card";
import {
  type AcademyOnboarding,
  onboardingImportHref,
  type OnboardingStepKey,
  onboardingStepHref,
} from "@/lib/data/onboarding";
import { cn } from "@/lib/utils";

/** A frase curta embaixo de cada passo por fazer. */
const STEP_HINTS: Record<OnboardingStepKey, string> = {
  // Os três campos que o banco exige para marcar o passo (public.academy_onboarding).
  academy_profile: "Telefone, cidade e UF, para os alunos acharem a academia.",
  class_schedule: "A grade da semana, para abrir a chamada.",
  first_student: "Um de cada vez, pelo cadastro.",
  // Convite pendente não marca o passo: o banco conta quem já entrou na equipe.
  team_member:
    "Professores, administração e financeiro. Fica feito quando a pessoa aceita o convite.",
  graduation_rules: "Tempo e aulas para cada faixa e grau.",
  first_attendance: "Presença marcada em uma aula.",
};

/** Quem administra vê o passo, mas só o dono salva os critérios (can.manageGraduationRules). */
const RULES_HINT_FOR_ADMIN = "Tempo e aulas para cada faixa e grau. Quem salva é o dono.";

/**
 * "Primeiros passos" no início da academia (Sprint 10a, plano seção 5): os seis passos, cada um com
 * o link para a tela certa e marcado pelo dado real do banco (nada de "marcar como feito"), o
 * contador "3 de 6" e o "Não mostrar mais" (`dismiss`, a escolha fica salva por pessoa). Só dono e
 * admin; quem decide se aparece é `onboardingVisible` (some quando termina ou quando é dispensado).
 *
 * O passo do primeiro aluno, por fazer, tem dois caminhos: o cadastro e a planilha, para quem já tem
 * a lista dos alunos. Quem vê este cartão pode importar (can.importStudents tem os mesmos papéis); na
 * academia suspensa a importação some, como na lista de alunos.
 */
export function OnboardingCard({
  slug,
  onboarding,
  canSaveRules,
  dismiss,
}: {
  slug: string;
  onboarding: AcademyOnboarding;
  /** Se quem está vendo pode salvar os critérios de graduação. */
  canSaveRules: boolean;
  /** O formulário "Não mostrar mais". */
  dismiss: ReactNode;
}) {
  const { steps, doneCount: done, total } = onboarding;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <Card
      data-onboarding
      className="min-w-0 gap-5 px-5 py-6 sm:px-6"
      role="region"
      aria-labelledby="primeiros-passos"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <StatIcon tone="navy">
          <Rocket />
        </StatIcon>
        <div className="grid min-w-0 flex-1 basis-48 gap-0.5">
          <h2
            id="primeiros-passos"
            className="text-xl leading-tight font-extrabold tracking-[-0.02em]"
          >
            Primeiros passos
          </h2>
          <p className="text-muted-foreground text-sm text-pretty">
            Cada passo fica marcado sozinho quando é feito de verdade.
          </p>
        </div>
        <p
          data-onboarding-count
          className="bg-brand-soft text-brand rounded-full px-3 py-1 text-sm font-bold tabular-nums"
        >
          {done} de {total}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="Passos feitos"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} de ${total} passos feitos`}
        className="bg-muted h-2 overflow-hidden rounded-full"
      >
        <div className="bg-success h-full rounded-full" style={{ width: `${percent}%` }} />
      </div>

      <ol className="grid gap-2 sm:grid-cols-2">
        {steps.map(({ step, label, done: isDone }) => {
          return (
            <li
              key={step}
              data-onboarding-step={step}
              data-done={isDone ? "true" : "false"}
              // Grade: o link ocupa a altura toda do cartão, mesmo ao lado de um passo mais alto.
              className={cn(
                "grid rounded-2xl ring-1",
                isDone ? "bg-success-soft/60 ring-success/20" : "bg-card ring-border",
              )}
            >
              <StepLink
                href={onboardingStepHref(slug, step)}
                icon={
                  isDone ? (
                    <CircleCheck className="text-success size-5" aria-hidden />
                  ) : (
                    <Circle className="text-muted-foreground size-5" aria-hidden />
                  )
                }
                hint={
                  isDone
                    ? "Feito."
                    : step === "graduation_rules" && !canSaveRules
                      ? RULES_HINT_FOR_ADMIN
                      : STEP_HINTS[step]
                }
                className={isDone ? "hover:bg-success-soft" : "hover:bg-muted"}
              >
                {label}
                <span className="sr-only">{isDone ? " (feito)" : " (por fazer)"}</span>
              </StepLink>
              {step === "first_student" && !isDone ? (
                <WritableOnly>
                  <StepLink
                    href={onboardingImportHref(slug)}
                    icon={<FileUp className="text-muted-foreground size-5" aria-hidden />}
                    hint="Vários de uma vez, com a planilha que você já usa."
                    className="hover:bg-muted"
                  >
                    Importar planilha
                  </StepLink>
                </WritableOnly>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs text-pretty">
          A lista some sozinha quando todos os passos estiverem feitos.
        </p>
        {dismiss}
      </div>
    </Card>
  );
}

/** Um caminho do passo: o ícone, o nome, a frase curta e a seta. A linha inteira é o link. */
function StepLink({
  href,
  icon,
  hint,
  className,
  children,
}: {
  href: string;
  icon: ReactNode;
  hint: string;
  className?: string;
  /** O nome do caminho. */
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group/step focus-visible:ring-ring/50 grid min-h-14 grid-cols-[1.25rem_minmax(0,1fr)_1rem] items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors duration-150 outline-none focus-visible:ring-3",
        className,
      )}
    >
      {icon}
      <span className="grid min-w-0 gap-0.5">
        <span className="text-sm font-bold text-pretty">{children}</span>
        <span className="text-muted-foreground text-xs text-pretty">{hint}</span>
      </span>
      <ArrowUpRight
        className="text-muted-foreground size-4 transition-transform duration-150 group-hover/step:translate-x-0.5 group-hover/step:-translate-y-0.5"
        aria-hidden
      />
    </Link>
  );
}
