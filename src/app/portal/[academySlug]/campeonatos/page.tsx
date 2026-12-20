import type { Metadata } from "next";

import { PortalCompetitions } from "@/components/championships/portal-competitions";
import { PortalPageTitle } from "@/components/portal/page-title";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { portalCompetitions } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Campeonatos" };

/**
 * Campeonatos (Sprint 08b, D-S8-10): os resultados e as inscrições confirmadas do aluno. O aluno
 * adulto vê os dele; o responsável legal conferido, os do filho escolhido (`?aluno=`). Quem decide
 * é o banco (portal_competitions); qualquer recusa vira 404.
 */
export default async function PortalCompetitionsPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/campeonatos">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const items = await portalCompetitions(portal);
  return (
    <>
      <PortalPageTitle
        title="Campeonatos"
        description="Os seus resultados e as inscrições confirmadas pela academia."
        guardianDescription={(name) =>
          `Os resultados e as inscrições confirmadas de ${name}, lançados pela academia.`
        }
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <PortalCompetitions items={items} />
    </>
  );
}
