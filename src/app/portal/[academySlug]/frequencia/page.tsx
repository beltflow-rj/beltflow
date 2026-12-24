import type { Metadata } from "next";

import { PortalAttendance } from "@/components/portal/attendance-list";
import { PortalPageTitle } from "@/components/portal/page-title";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import {
  getPortalOverview,
  listPortalAttendance,
  portalAttendanceRangeFor,
} from "@/lib/data/portal";

export const metadata: Metadata = { title: "Frequência" };

/**
 * Frequência: o percentual e a contagem de 30 e de 90 dias (calculados no banco, no fuso da academia,
 * só com aula de chamada fechada) e as aulas dos últimos 90 dias. A contagem não sai da lista: ela
 * mostra também a aula ainda aberta. Sem quem marcou, sem outros alunos.
 */
export default async function PortalAttendancePage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/frequencia">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  // O período de 90 dias sai do "hoje" da academia (portal_overview), não de um fuso padrão.
  const overview = await getPortalOverview(portal);
  const entries = await listPortalAttendance(portal, portalAttendanceRangeFor(overview.today));
  return (
    <>
      <PortalPageTitle
        title="Frequência"
        description="A sua presença nos treinos dos últimos 90 dias. O percentual conta só as aulas com a chamada fechada. Falta justificada não pesa na frequência."
        guardianDescription={(name) =>
          `A presença de ${name} nos treinos dos últimos 90 dias. O percentual conta só as aulas com a chamada fechada. Falta justificada não pesa na frequência.`
        }
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <PortalAttendance
        last30={{
          rate: overview.attendance.rate30d,
          present: overview.attendance.present30d,
          total: overview.attendance.present30d + overview.attendance.absent30d,
        }}
        last90={{
          rate: overview.attendance.rate90d,
          present: overview.attendance.present90d,
          total: overview.attendance.present90d + overview.attendance.absent90d,
        }}
        entries={entries}
      />
    </>
  );
}
