import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PlanForm } from "@/components/finance/plans/plan-form";
import { planFormDefaults } from "@/components/finance/plans/plan-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveMembershipPlanAction } from "@/features/finance/actions";
import { requireAcademy } from "@/lib/data/academies";
import { financePlansPath } from "@/lib/finance/paths";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Novo plano" };

export default async function NewPlanPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só dono e financeiro criam planos; para os outros papéis a página não existe (404).
  if (!can.manageFinance(membership.role)) notFound();

  const listHref = financePlansPath(academy.slug);

  return (
    <div className="mt-2 grid gap-6">
      <Link
        href={listHref}
        className="text-primary inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Planos
      </Link>

      <div className="min-w-0">
        <h1 className="text-3xl break-words">Novo plano</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          O plano define o valor da mensalidade. Os alunos são ligados a ele na ficha de cada um.
        </p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Dados do plano</h2>
          </CardTitle>
          <CardDescription>Desconto e bolsa ficam no plano de cada aluno.</CardDescription>
        </CardHeader>
        <CardContent>
          <PlanForm
            mode="create"
            action={saveMembershipPlanAction.bind(null, academy.slug, null)}
            defaults={planFormDefaults(null)}
            listHref={listHref}
          />
        </CardContent>
      </Card>
    </div>
  );
}
