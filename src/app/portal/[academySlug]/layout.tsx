import type { Metadata } from "next";

import { PortalShell } from "@/components/portal/portal-shell";
import { portalRoleLabel } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";

export const metadata: Metadata = {
  title: { default: "Portal", template: "%s | Portal BeltFlow" },
};

/**
 * Moldura do portal de uma academia. requirePortal confere a conta e o slug (404 a qualquer
 * recusa); a lista de alunos vem do banco (portal_contexts) e alimenta o seletor dos filhos. O
 * aluno de cada página é resolvido de novo na página, pelo `?aluno=` (o layout não recebe a query).
 */
export default async function PortalAcademyLayout({
  children,
  params,
}: LayoutProps<"/portal/[academySlug]">) {
  const { academySlug } = await params;
  const portal = await requirePortal(academySlug);
  return (
    <PortalShell
      slug={portal.academy.slug}
      academyName={portal.academy.name}
      accountName={portal.user.fullName || portal.user.email}
      accountRole={portalRoleLabel(portal.students.map((s) => s.relation))}
      students={portal.students.map((s) => ({
        studentId: s.studentId,
        fullName: s.studentName,
        relation: s.relation,
      }))}
    >
      {children}
    </PortalShell>
  );
}
