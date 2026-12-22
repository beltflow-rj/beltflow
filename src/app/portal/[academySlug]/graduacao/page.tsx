import type { Metadata } from "next";

import { GraduationTimeline } from "@/components/portal/graduation-timeline";
import { PortalPageTitle } from "@/components/portal/page-title";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { listPortalGraduations } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Graduação" };

/** Graduação: a linha do tempo das faixas e dos graus não anulados, com quem aprovou ou confirmou. */
export default async function PortalGraduationPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/graduacao">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const graduations = await listPortalGraduations(portal);
  const forGuardian = portal.student.relation === "guardian";
  return (
    <>
      <PortalPageTitle
        title="Graduação"
        description="As suas faixas e graus, com a data e quem aprovou ou confirmou."
        studentName={portal.student.studentName}
        forGuardian={forGuardian}
      />
      <GraduationTimeline entries={graduations} forGuardian={forGuardian} />
    </>
  );
}
