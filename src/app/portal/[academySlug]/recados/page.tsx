import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { PortalAnnouncements } from "@/components/portal/announcement-list";
import { PortalPageTitle } from "@/components/portal/page-title";
import { portalPath, readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { listPortalAnnouncements } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Recados" };

/**
 * Recados do Mural (Sprint 14): todos os que valem hoje para o aluno, os da academia toda e os das turmas
 * dele. Não é uma aba: chega-se pelo "Ver todos" do Início, e a volta leva o filho escolhido.
 */
export default async function PortalAnnouncementsPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/recados">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const announcements = await listPortalAnnouncements(portal);
  return (
    <>
      <Link
        href={portalPath(
          portal.academy.slug,
          "",
          portal.students.length > 1 ? portal.student.studentId : null,
        )}
        className="text-brand focus-visible:ring-ring/50 mb-2 -ml-1 inline-flex min-h-11 w-fit items-center gap-2 rounded-full px-1 text-[0.9375rem] font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Voltar ao Início
        <LinkPending />
      </Link>
      <PortalPageTitle
        title="Recados"
        description="Os recados para a academia toda e para as suas turmas. Cada um sai daqui quando deixa de valer."
        guardianDescription={(name) =>
          `Os recados para a academia toda e para as turmas de ${name}. Cada um sai daqui quando deixa de valer.`
        }
        studentName={portal.student.studentName}
        forGuardian={portal.student.relation === "guardian"}
      />
      <PortalAnnouncements announcements={announcements} />
    </>
  );
}
