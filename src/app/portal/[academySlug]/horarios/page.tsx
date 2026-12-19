import type { Metadata } from "next";

import { PortalPageTitle } from "@/components/portal/page-title";
import { PortalSchedule } from "@/components/portal/schedule-grid";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { listPortalSchedule } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Horários" };

/** Horários: a grade das turmas em que o aluno está matriculado. */
export default async function PortalSchedulePage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/horarios">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const slots = await listPortalSchedule(portal);
  return (
    <>
      <PortalPageTitle
        title="Horários"
        description="A grade das turmas da sua matrícula."
        guardianDescription={(name) => `A grade das turmas da matrícula de ${name}.`}
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <PortalSchedule slots={slots} />
    </>
  );
}
