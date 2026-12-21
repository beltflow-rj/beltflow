import { ArrowUpRight, CircleCheck, Circle, Rocket } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { StatIcon } from "@/components/app/stat-card";
import { Card } from "@/components/ui/card";
import {
  type AcademyOnboarding,
  type OnboardingStepKey,
  onboardingStepHref,
} from "@/lib/data/onboarding";
import { cn } from "@/lib/utils";

/** A frase curta embaixo de cada passo por fazer. */
const STEP_HINTS: Record<OnboardingStepKey, string> = {
  academy_profile: "Telefone e cidade, para os alunos acharem a academia.",
  class_schedule: "A grade da semana, para abrir a chamada.",
  first_student: "Um por um, ou vários de uma vez pela planilha, na lista de alunos.",
  team_member: "Professores, administração e financeiro.",
  graduation_rules: "Tempo e aulas para cada faixa e grau.",
  first_attendance: "Presença marcada em uma aula.",
};

/**
 * "Primeiros passos" no início da academia (Sprint 10a, plano seção 5): os seis passos, cada um com
 * o link para a tela certa e marcado pelo dado real do banco (nada de "marcar como feito"), o
 * contador "3 de 6" e o "Não mostrar mais" (`dismiss`, a escolha fica salva por pessoa). Só dono e
 * admin; quem decide se aparece é `onboardingVisible` (some quando termina ou quando é dispensado).
 */
export function OnboardingCard({
  slug,
  onboarding,
  dismiss,
}: {
  slug: string;
  onboarding: AcademyOnboarding;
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
            <li key={step} data-onboarding-step={step} data-done={isDone ? "true" : "false"}>
              <Link
                href={onboardingStepHref(slug, step)}
                className={cn(
                  "group/step focus-visible:ring-ring/50 grid min-h-14 grid-cols-[1.25rem_minmax(0,1fr)_1rem] items-center gap-3 rounded-2xl px-3 py-2.5 ring-1 transition-colors duration-150 outline-none focus-visible:ring-3",
                  isDone
                    ? "bg-success-soft/60 ring-success/20 hover:bg-success-soft"
                    : "bg-card ring-border hover:bg-muted",
                )}
              >
                {isDone ? (
                  <CircleCheck className="text-success size-5" aria-hidden />
                ) : (
                  <Circle className="text-muted-foreground size-5" aria-hidden />
                )}
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-sm font-bold text-pretty">
                    {label}
                    <span className="sr-only">{isDone ? " (feito)" : " (por fazer)"}</span>
                  </span>
                  <span className="text-muted-foreground text-xs text-pretty">
                    {isDone ? "Feito." : STEP_HINTS[step]}
                  </span>
                </span>
                <ArrowUpRight
                  className="text-muted-foreground size-4 transition-transform duration-150 group-hover/step:translate-x-0.5 group-hover/step:-translate-y-0.5"
                  aria-hidden
                />
              </Link>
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
