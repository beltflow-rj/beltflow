import type { Metadata } from "next";

import { InstallTitle } from "@/components/academy-app/install-title";
import { OpenedByProvider } from "@/components/app/opened-by";
import { DeviceOwner } from "@/components/notices/device-owner";
import { InstalledApp } from "@/components/academy-app/installed-app";
import { PortalShell } from "@/components/portal/portal-shell";
import { portalRoleLabel } from "@/components/portal/view";
import { appMetadata } from "@/lib/app-look/metadata";
import { requirePortal } from "@/lib/auth/portal";

/** Instalado a partir de qualquer página do portal, o celular usa o ícone e o nome da academia (Sprint 20a). */
export async function generateMetadata({
  params,
}: LayoutProps<"/portal/[academySlug]">): Promise<Metadata> {
  return {
    title: { default: "Portal", template: "%s | Portal BeltFlow" },
    ...appMetadata((await params).academySlug),
  };
}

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
    <OpenedByProvider userId={portal.user.id}>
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
        <InstalledApp />
        <DeviceOwner />
        <InstallTitle slug={academySlug} />
        {children}
      </PortalShell>
    </OpenedByProvider>
  );
}
