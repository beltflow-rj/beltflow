import type { Metadata } from "next";

import { PortalCertificates } from "@/components/portal/certificate-list";
import { PortalPageTitle } from "@/components/portal/page-title";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { listPortalCertificates } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Certificados" };

/** Certificados ativos, com o número, a data e "Baixar PDF" pela rota do portal. */
export default async function PortalCertificatesPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/certificados">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const certificates = await listPortalCertificates(portal);
  return (
    <>
      <PortalPageTitle
        title="Certificados"
        description="Os seus certificados de faixa e de grau, emitidos pela academia."
        guardianDescription={(name) =>
          `Os certificados de faixa e de grau de ${name}, emitidos pela academia.`
        }
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <PortalCertificates slug={portal.academy.slug} certificates={certificates} />
    </>
  );
}
