import "server-only";

import { z } from "zod";

import { parseRows, untyped } from "@/lib/actions/db";
import { createClient } from "@/lib/supabase/server";

// Sprint 10a — "Primeiros passos" (plano, seção 5; contrato 10a, seções 1.4 e 2). Cada passo é
// marcado pelo dado real, calculado no banco (public.academy_onboarding, dono e admin, também na
// academia suspensa); não existe "marcar como feito". "Não mostrar mais" é por pessoa
// (dismissOnboardingAction, src/features/onboarding/actions.ts).
//
// Tipos provisórios: enquanto src/types/database.ts não tiver as funções da 10a, o cliente vai sem
// tipo (`untyped`) e o retorno passa por Zod. Passo desconhecido (o banco ganhou um passo novo antes
// do app) é ignorado, em vez de derrubar o cartão.
//
// API para a frente TELAS:
//   academyOnboarding(academyId)     → AcademyOnboarding | null (null: não carregou; a tela some com
//                                      o cartão em vez de mostrar erro no início)
//   onboardingVisible(onboarding)    → o cartão aparece? (algum passo por fazer e não dispensado)
//   onboardingStepHref(slug, step)   → o link de cada passo
//   onboardingImportHref(slug)       → a importação por planilha, o outro caminho do primeiro aluno

export const ONBOARDING_STEP_KEYS = [
  "academy_profile",
  "class_schedule",
  "first_student",
  "team_member",
  "graduation_rules",
  "first_attendance",
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEP_KEYS)[number];

export const ONBOARDING_STEP_LABELS: Record<OnboardingStepKey, string> = {
  academy_profile: "Preencher os dados da academia",
  class_schedule: "Criar uma turma com horário",
  first_student: "Cadastrar o primeiro aluno",
  team_member: "Convidar alguém para a equipe",
  graduation_rules: "Revisar as regras de graduação",
  first_attendance: "Fazer a primeira chamada",
};

/** Para onde cada passo leva (relativo a /app/<slug>). */
const ONBOARDING_STEP_PATHS: Record<OnboardingStepKey, string> = {
  academy_profile: "/settings",
  class_schedule: "/classes/new",
  first_student: "/students/new",
  team_member: "/team",
  graduation_rules: "/graduation/rules",
  first_attendance: "/attendance",
};

export function onboardingStepHref(slug: string, step: OnboardingStepKey): string {
  return `/app/${slug}${ONBOARDING_STEP_PATHS[step]}`;
}

/** O outro caminho do passo "Cadastrar o primeiro aluno": vários de uma vez, pela planilha. */
export function onboardingImportHref(slug: string): string {
  return `/app/${slug}/students/import`;
}

export type OnboardingStep = {
  step: OnboardingStepKey;
  label: string;
  done: boolean;
};

export type AcademyOnboarding = {
  /** Na ordem de ONBOARDING_STEP_KEYS. */
  steps: OnboardingStep[];
  doneCount: number;
  total: number;
  /** A pessoa escolheu "Não mostrar mais". */
  dismissed: boolean;
};

const rowSchema = z.object({ step: z.string(), done: z.boolean(), dismissed: z.boolean() });

const ONBOARDING_ERROR = "Falha ao carregar os primeiros passos.";

export async function academyOnboarding(academyId: string): Promise<AcademyOnboarding | null> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("academy_onboarding", { p_academy_id: academyId });
  if (error) return null;
  let rows: z.infer<typeof rowSchema>[];
  try {
    rows = parseRows(rowSchema, data, ONBOARDING_ERROR);
  } catch {
    return null;
  }
  const byStep = new Map(rows.map((row) => [row.step, row]));
  const steps = ONBOARDING_STEP_KEYS.filter((key) => byStep.has(key)).map((key) => ({
    step: key,
    label: ONBOARDING_STEP_LABELS[key],
    done: byStep.get(key)?.done ?? false,
  }));
  return {
    steps,
    doneCount: steps.filter((s) => s.done).length,
    total: steps.length,
    dismissed: rows.some((row) => row.dismissed),
  };
}

/** O cartão aparece: carregou, há passos, algum por fazer e a pessoa não dispensou. */
export function onboardingVisible(onboarding: AcademyOnboarding | null): boolean {
  return (
    onboarding !== null &&
    !onboarding.dismissed &&
    onboarding.total > 0 &&
    onboarding.doneCount < onboarding.total
  );
}
