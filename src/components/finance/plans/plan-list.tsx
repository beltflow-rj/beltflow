import { Info, Pencil, Users } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { MembershipPlan } from "@/lib/data/finance";
import { formatBRL } from "@/lib/finance/money";

import { PlanArchiveControl } from "./plan-archive-control";
import { archiveBlockedText, formatPlanStudents, planEditPath } from "./plan-view";

type ListProps = {
  slug: string;
  plans: MembershipPlan[];
  /** Dono e financeiro: "Editar" e "Arquivar"/"Desarquivar". O admin só lê (nenhum controle). */
  canManage: boolean;
};

/** Um plano: nome, valor, descrição, alunos ligados e, para quem gerencia, as ações. */
function PlanItem({
  slug,
  plan,
  canManage,
}: { slug: string; plan: MembershipPlan } & {
  canManage: boolean;
}) {
  return (
    <li className="grid min-w-0 gap-3 px-5 py-5 sm:px-6">
      <div className="grid gap-1.5">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="min-w-0 flex-1 basis-48 text-base font-bold break-words">{plan.name}</h3>
          <p className="text-lg font-extrabold tracking-[-0.01em] tabular-nums">
            {formatBRL(plan.amountCents)}
            <span className="text-muted-foreground text-sm font-normal"> por mês</span>
          </p>
        </div>
        {plan.description ? (
          <p className="text-muted-foreground text-sm break-words whitespace-pre-line">
            {plan.description}
          </p>
        ) : null}
        <p className="flex items-center gap-1.5 text-sm tabular-nums">
          <Users className="text-muted-foreground size-4 shrink-0" aria-hidden />
          {formatPlanStudents(plan.activeSubscriptions)}
        </p>
      </div>

      {canManage ? (
        plan.archived ? (
          <PlanArchiveControl slug={slug} planId={plan.id} planName={plan.name} archived />
        ) : (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-start gap-2">
              <Button asChild variant="outline" className="h-11 rounded-full px-4">
                <Link href={planEditPath(slug, plan.id)} aria-label={`Editar o plano ${plan.name}`}>
                  <Pencil aria-hidden />
                  Editar
                </Link>
              </Button>
              {plan.activeSubscriptions === 0 ? (
                <PlanArchiveControl
                  slug={slug}
                  planId={plan.id}
                  planName={plan.name}
                  archived={false}
                />
              ) : null}
            </div>
            {plan.activeSubscriptions > 0 ? (
              <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{archiveBlockedText(plan.activeSubscriptions)}</span>
              </p>
            ) : null}
          </div>
        )
      ) : null}
    </li>
  );
}

/** Lista de planos (ativos ou arquivados): um cartão do design v2 com uma linha por plano. */
export function PlanList({ slug, plans, canManage }: ListProps) {
  return (
    // min-w-0: um nome comprido não pode alargar a coluna da página no celular.
    <ul className="bg-card shadow-card ring-foreground/[0.06] min-w-0 divide-y overflow-hidden rounded-(--radius-card) ring-1">
      {plans.map((plan) => (
        <PlanItem key={plan.id} slug={slug} plan={plan} canManage={canManage} />
      ))}
    </ul>
  );
}
