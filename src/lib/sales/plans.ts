import { PLAN_CODE_LABELS, type PlanCode } from "@/lib/billing/domain";

// Os planos da página de vendas (Sprint 21d). Todos têm todos os recursos (VP1): mudam o preço, o limite de
// alunos ativos, o suporte e a personalização do aplicativo. É a única fonte dos preços da página.
//
// O catálogo que vale na cobrança é o do banco (platform_plans), que visitante não lê. O teste
// tests/unit/sales-plans.test.ts compara esta lista com o catálogo inicial da migration 20261230000100.
// Mudou o preço na Plataforma, Planos? Mude aqui também: a página não acompanha sozinha.

export type SalesPlan = {
  code: PlanCode;
  name: string;
  priceCents: number;
  studentLimit: number;
  prioritySupport: boolean;
  /** Pôr o nome e o ícone da academia no aplicativo, uma vez só. 0: grátis. */
  appLookCents: number;
};

const plan = (
  code: PlanCode,
  priceCents: number,
  studentLimit: number,
  extra: Partial<Pick<SalesPlan, "prioritySupport" | "appLookCents">> = {},
): SalesPlan => ({
  code,
  name: PLAN_CODE_LABELS[code],
  priceCents,
  studentLimit,
  prioritySupport: false,
  appLookCents: 0,
  ...extra,
});

export const SALES_PLANS: readonly SalesPlan[] = [
  plan("start", 7990, 50, { appLookCents: 10_000 }),
  plan("pro", 14990, 200),
  plan("elite", 29990, 500, { prioritySupport: true }),
];

/** Dias de teste de uma academia nova (platform_settings.default_trial_days). */
export const SALES_TRIAL_DAYS = 14;
