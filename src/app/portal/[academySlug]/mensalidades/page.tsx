import type { Metadata } from "next";

import { PortalInvoices } from "@/components/portal/invoice-list";
import { PortalPageTitle } from "@/components/portal/page-title";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { listPortalInvoices } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Mensalidades" };

/** Mensalidades: competência, vencimento, valor, situação e pagamentos. Sem botão de pagar. */
export default async function PortalInvoicesPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/mensalidades">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const invoices = await listPortalInvoices(portal);
  return (
    <>
      <PortalPageTitle
        title="Mensalidades"
        description="Os vencimentos, os valores e os pagamentos registrados pela academia."
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <PortalInvoices invoices={invoices} />
    </>
  );
}
