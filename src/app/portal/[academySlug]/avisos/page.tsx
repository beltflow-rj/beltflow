import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { MyNotices } from "@/components/notices/my-notices";
import { PortalPageTitle } from "@/components/portal/page-title";
import { portalPath } from "@/components/portal/view";
import { appPagePath, BELTFLOW_LOOK } from "@/lib/app-look/domain";
import { requirePortal } from "@/lib/auth/portal";
import { myNoticePreferences } from "@/lib/data/notices";
import { getPublicApp } from "@/lib/public/app";

export const metadata: Metadata = { title: "Avisos no celular" };

/** Os avisos do aluno ou do responsável (Sprint 20b): valem para a conta, e não para um filho só. */
export default async function PortalNoticesPage({
  params,
}: PageProps<"/portal/[academySlug]/avisos">) {
  const { academySlug } = await params;
  const { academy, student } = await requirePortal(academySlug);
  const [notices, app] = await Promise.all([
    myNoticePreferences(academy.slug),
    getPublicApp(academy.slug).catch(() => null),
  ]);
  return (
    <>
      <Link
        href={portalPath(academy.slug)}
        className="text-brand focus-visible:ring-ring/50 mb-2 -ml-1 inline-flex min-h-11 w-fit items-center gap-2 rounded-full px-1 text-[0.9375rem] font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Voltar ao Início
        <LinkPending />
      </Link>
      <PortalPageTitle
        title="Avisos no celular"
        description="Mensalidade, dia sem aula, graduação e recados, sem precisar abrir o portal."
        studentName={student.studentName}
        forGuardian={false}
      />
      <MyNotices
        slug={academy.slug}
        // Quem também é da equipe escolhe os da equipe no painel.
        notices={notices.filter((n) => n.kind !== "staff_overdue")}
        appHref={appPagePath(academy.slug)}
        appName={(app?.look ?? BELTFLOW_LOOK).shortName}
      />
    </>
  );
}
