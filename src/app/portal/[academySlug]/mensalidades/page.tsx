import type { Metadata } from "next";

import { FamilyOpenLine } from "@/components/portal/family-open";
import { hasOpenInvoice, PortalInvoices } from "@/components/portal/invoice-list";
import { PortalPageTitle } from "@/components/portal/page-title";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { getFamilyOpen, getPortalOverview, listPortalInvoices } from "@/lib/data/portal";
import { loadSection } from "@/lib/sections";

export const metadata: Metadata = { title: "Mensalidades" };

/** Mensalidades: competência, vencimento, valor, situação e pagamentos. Sem botão de pagar. */
export default async function PortalInvoicesPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/mensalidades">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const [invoices, family, overview] = await Promise.all([
    listPortalInvoices(portal),
    loadSection(getFamilyOpen(portal)),
    // Só pelo telefone da academia: falha sozinho, e ele não aparece.
    loadSection(getPortalOverview(portal)),
  ]);
  const phone = overview.ok ? overview.value.academyPhone : null;
  return (
    <>
      <PortalPageTitle
        title="Mensalidades"
        description="Os vencimentos, os valores e os pagamentos registrados pela academia."
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <FamilyOpenLine
        family={family}
        phone={hasOpenInvoice(invoices) ? null : phone}
        className="bg-brand-soft mb-4 rounded-2xl px-4 py-3"
      />
      <PortalInvoices invoices={invoices} phone={phone} />
    </>
  );
}
