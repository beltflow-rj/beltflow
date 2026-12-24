import { ArrowLeft, ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { BaselineEditor } from "@/components/results/baseline-form";
import { resultsMonthPath } from "@/components/results/view";
import {
  clearReportedBaselineAction,
  saveReportedBaselineAction,
} from "@/features/results/actions";
import { decimalInput } from "@/lib/actions/reported-baseline";
import { requireAcademy } from "@/lib/data/academies";
import { getReportedBaseline } from "@/lib/data/reported-baseline";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Números de antes" };

/** Resultados → Números de antes (Sprint 12): a folha da conversa com o mestre. Dono e administrador. */
export default async function BaselinePage({
  params,
}: PageProps<"/app/[academySlug]/results/before">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.editReportedBaseline(membership.role)) notFound();
  const baseline = await getReportedBaseline(academy.id);
  const initial: Record<string, string> = baseline
    ? {
        period: baseline.period ?? "",
        source: baseline.source ?? "",
        attendanceRate: decimalInput(baseline.attendanceRate),
        delinquencyRate: decimalInput(baseline.delinquencyRate),
        overdueCount: decimalInput(baseline.overdueCount),
        dueCount: decimalInput(baseline.dueCount),
        newEnrollments: decimalInput(baseline.newEnrollments),
        activeStudents: decimalInput(baseline.activeStudents),
        leftStudents: decimalInput(baseline.leftStudents),
        adminHours: decimalInput(baseline.adminHours),
        adminHoursNow: decimalInput(baseline.adminHoursNow),
      }
    : {};

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={resultsMonthPath(academy.slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Resultados
      </Link>
      <PageHeader
        title="Números de antes"
        description="Como a academia ia antes do BeltFlow. Preencha só o que souber: nos Resultados, cada número aparece como informado pela academia, separado do que o BeltFlow mediu."
      />
      <SectionCard id="numeros" title="O que a academia sabe" icon={<ClipboardList />} roomy>
        <BaselineEditor
          save={saveReportedBaselineAction.bind(null, academy.slug, baseline?.updatedAt ?? null)}
          clear={clearReportedBaselineAction.bind(null, academy.slug)}
          initial={initial}
          saved={baseline !== null}
        />
      </SectionCard>
    </div>
  );
}
