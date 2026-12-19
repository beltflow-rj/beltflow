import { ArrowLeft, TriangleAlert, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PlanForm } from "@/components/finance/plans/plan-form";
import { formatPlanStudents, planFormDefaults } from "@/components/finance/plans/plan-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveMembershipPlanAction } from "@/features/finance/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getPlan } from "@/lib/data/finance";
import { financePlansPath } from "@/lib/finance/paths";
import { can } from "@/lib/permissions/roles";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Editar plano" };

export default async function EditPlanPage({
  params,
}: {
  params: Promise<{ academySlug: string; planId: string }>;
}) {
  const { academySlug, planId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só dono e financeiro editam planos; para os outros papéis a página não existe (404).
  if (!can.manageFinance(membership.role)) notFound();
  const id = uuidSchema.safeParse(planId);
  if (!id.success) notFound();

  // Plano de outra academia (ou inexistente) dá null: 404, sem revelar nada.
  const plan = await getPlan(academy.id, id.data);
  if (!plan) notFound();

  const listHref = financePlansPath(academy.slug);

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-muted-foreground hover:text-foreground -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Planos
      </Link>

      <div className="min-w-0">
        <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.5rem]">
          Editar plano
        </h1>
        <p className="text-muted-foreground mt-2 text-base break-words">{plan.name}</p>
        <p className="mt-2 flex items-center gap-1.5 text-sm tabular-nums">
          <Users className="text-muted-foreground size-4 shrink-0" aria-hidden />
          {formatPlanStudents(plan.activeSubscriptions)}
        </p>
      </div>

      {plan.archived ? (
        // Plano arquivado não aceita edição (save_membership_plan recusa com plan_archived).
        <div
          role="status"
          className="bg-muted flex max-w-2xl items-start gap-2 rounded-lg p-3 text-sm"
        >
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Este plano está arquivado. Para editar, desarquive o plano na{" "}
            <Link href={listHref} className="text-action-ink font-semibold underline">
              lista de planos
            </Link>
            .
          </p>
        </div>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg font-extrabold tracking-[-0.01em]">Dados do plano</h2>
            </CardTitle>
            <CardDescription>
              O nome novo aparece em todas as mensalidades do plano. O valor novo, só nas próximas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PlanForm
              key={plan.id}
              mode="edit"
              action={saveMembershipPlanAction.bind(null, academy.slug, plan.id)}
              defaults={planFormDefaults(plan)}
              listHref={listHref}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
