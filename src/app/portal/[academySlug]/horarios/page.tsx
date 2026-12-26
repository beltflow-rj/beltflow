import { CalendarOff } from "lucide-react";
import type { Metadata } from "next";

import { PortalPageTitle } from "@/components/portal/page-title";
import { PortalSchedule } from "@/components/portal/schedule-grid";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { getPortalOverview, listPortalSchedule } from "@/lib/data/portal";
import { portalOffText } from "@/lib/days/domain";
import { loadSection } from "@/lib/sections";
import { formatDateBR } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Horários" };

/** Horários: a grade das turmas em que o aluno está matriculado. */
export default async function PortalSchedulePage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/horarios">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const [slots, overview] = await Promise.all([
    listPortalSchedule(portal),
    // Só pelos dias sem aula: falha sozinho, e a grade continua.
    loadSection(getPortalOverview(portal)),
  ]);
  const off = overview.ok ? overview.value.noClass : null;
  return (
    <>
      <PortalPageTitle
        title="Horários"
        description="A grade das turmas da sua matrícula."
        guardianDescription={(name) => `A grade das turmas da matrícula de ${name}.`}
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      {off && overview.ok ? (
        <p className="bg-info-soft mb-4 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm">
          <CalendarOff className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-bold">{portalOffText(off, overview.value.today)}</span>
            {overview.value.nextClass
              ? ` Próximo treino: ${formatDateBR(overview.value.nextClass.on).slice(0, 5)}.`
              : null}
          </span>
        </p>
      ) : null}
      <PortalSchedule slots={slots} />
    </>
  );
}
