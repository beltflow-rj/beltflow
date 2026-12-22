import { Check, Layers } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import { StatusPill } from "@/components/app/status-pill";
import { BillingFeedbackProvider, BillingSheet } from "@/components/billing/billing-sheet";
import { PlanForm } from "@/components/billing/sheet-forms";
import { Card } from "@/components/ui/card";
import { savePlatformPlanAction } from "@/features/billing/actions";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  BILLING_TIME_ZONE,
  featuresForDisplay,
  formatBRL,
  PLAN_CODES,
  PLAN_FEATURE_LABELS,
  PLATFORM_PLANS_PATH,
} from "@/lib/billing/domain";
import { listPlatformPlans, type PlatformPlan } from "@/lib/data/platform-billing";

export const metadata: Metadata = { title: "Planos da BeltFlow" };

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: BILLING_TIME_ZONE,
});

function studentsLabel(limit: number): string {
  return limit === 1 ? "até 1 aluno ativo" : `até ${limit} alunos ativos`;
}

/** Um plano atual: nome, preço, limite, versão, os recursos exibidos e a "Nova versão". */
function PlanCard({ plan }: { plan: PlatformPlan }) {
  const features = featuresForDisplay(plan.features);
  return (
    <li data-plan-code={plan.code} className="min-w-0">
      <Card className="h-full gap-4 px-5 sm:px-6">
        <div className="flex items-start gap-3">
          <StatIcon tone="navy">
            <Layers />
          </StatIcon>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <h2 className="text-lg font-extrabold tracking-[-0.02em] break-words">{plan.name}</h2>
            <p className="text-muted-foreground text-sm">
              Versão {plan.version}
              {plan.createdAt ? `, desde ${dateFormatter.format(new Date(plan.createdAt))}` : ""}
            </p>
          </div>
        </div>
        <p className="grid gap-0.5">
          <span className="text-[1.75rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
            {formatBRL(plan.priceCents)}
          </span>
          <span className="text-muted-foreground text-sm">
            por mês, {studentsLabel(plan.studentLimit)}
          </span>
        </p>
        {/* UX-M6 e D-S9-8: todo plano inclui todos os recursos do app; muda o valor, o limite e
            o suporte prioritário. */}
        <ul className="grid gap-1.5 text-sm" aria-label={`O que o ${plan.name} inclui`}>
          <li className="flex items-start gap-2">
            <Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
            Todos os recursos do BeltFlow
          </li>
          {features.includes("priority_support") ? (
            <li className="flex items-start gap-2">
              <Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
              {PLAN_FEATURE_LABELS.priority_support}
            </li>
          ) : null}
        </ul>
        <div className="mt-auto pt-1">
          <BillingSheet
            triggerLabel="Nova versão"
            triggerAccessibleLabel={`Nova versão do ${plan.name}`}
            title={`Nova versão do ${plan.name}`}
            description="Salvar cria a versão nova. Assinaturas e faturas que já existem não mudam; a troca de plano de cada academia usa a versão atual."
          >
            <PlanForm
              action={savePlatformPlanAction.bind(null, plan.code)}
              idPrefix={`plan-${plan.code}`}
              name={plan.name}
              priceCents={plan.priceCents}
              studentLimit={plan.studentLimit}
              features={features}
            />
          </BillingSheet>
        </div>
      </Card>
    </li>
  );
}

/**
 * Plataforma, Planos (Sprint 09a): o catálogo versionado da BeltFlow. Cada mudança cria uma versão
 * nova; as anteriores ficam listadas para consulta. Só `platform_admins`.
 */
export default async function PlatformPlansPage() {
  await requireUser(PLATFORM_PLANS_PATH);
  if (!(await checkPlatformAdmin())) notFound();

  const plans = await listPlatformPlans();
  const current = PLAN_CODES.map((code) =>
    plans.find((p) => p.code === code && p.isCurrent),
  ).filter((p): p is PlatformPlan => p !== undefined);
  const previous = plans
    .filter((p) => !p.isCurrent)
    .sort((a, b) => a.code.localeCompare(b.code) || b.version - a.version);

  return (
    <AuthedShell nextPath={PLATFORM_PLANS_PATH}>
      <BillingFeedbackProvider>
        <div className="grid gap-6 lg:gap-8">
          <PageHeader
            title="Planos"
            description="O catálogo da BeltFlow. Todos os planos incluem todos os recursos do app; o que muda é o valor, o limite de alunos ativos e o suporte prioritário. Cada mudança cria uma versão nova, e quem já assina continua com o preço que contratou."
          />

          {current.length === 0 ? (
            <Card className="px-6 py-8 text-center">
              <p className="text-muted-foreground text-sm">Nenhum plano no catálogo.</p>
            </Card>
          ) : (
            <ul className="grid items-stretch gap-4 lg:grid-cols-3">
              {current.map((plan) => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </ul>
          )}

          {previous.length > 0 ? (
            <section aria-labelledby="versoes-anteriores" className="grid gap-3">
              <h2 id="versoes-anteriores" className="text-xl font-extrabold tracking-[-0.02em]">
                Versões anteriores
              </h2>
              <Card className="px-5 sm:px-6">
                <ul className="divide-border/70 grid divide-y">
                  {previous.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0"
                    >
                      <span className="min-w-0 text-sm">
                        <strong className="font-bold">{p.name}</strong>, versão {p.version}:{" "}
                        {formatBRL(p.priceCents)} por mês, {studentsLabel(p.studentLimit)}
                      </span>
                      <StatusPill tone="inactive">Substituída</StatusPill>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ) : null}
        </div>
      </BillingFeedbackProvider>
    </AuthedShell>
  );
}
