import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { PortalAnnouncements } from "@/components/portal/announcement-list";
import { PortalPageTitle } from "@/components/portal/page-title";
import { PortalStudentMessages } from "@/components/portal/student-messages";
import { portalPath, readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { listPortalAnnouncements, listPortalMessages } from "@/lib/data/portal";

export const metadata: Metadata = { title: "Recados" };

/**
 * Recados: os escritos para o aluno (Sprint 20c) e os do Mural (Sprint 14) que valem hoje para ele, os da academia toda e
 * os das turmas dele. Não é uma aba: chega-se pelo "Ver todos" do Início, e a volta leva o filho escolhido.
 */
export default async function PortalAnnouncementsPage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]/recados">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const [announcements, messages] = await Promise.all([
    listPortalAnnouncements(portal),
    listPortalMessages(portal),
  ]);
  const forGuardian = portal.student.relation === "guardian";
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
        description="Os que a academia escreveu para você e os do Mural, para todos."
        guardianDescription={(name) =>
          `Os que a academia escreveu para ${name} e os do Mural, para todos.`
        }
        studentName={portal.student.studentName}
        forGuardian={forGuardian}
      />
      <PortalStudentMessages
        key={portal.student.studentId}
        studentId={portal.student.studentId}
        studentName={portal.student.studentName}
        forGuardian={forGuardian}
        messages={messages}
      />
      <section aria-labelledby="board-title" className="grid gap-4">
        <div className="grid gap-1">
          <h2 id="board-title" className="text-xl font-extrabold tracking-[-0.02em]">
            Mural
          </h2>
          <p className="text-muted-foreground text-[0.9375rem] text-pretty">
            Para a academia toda e para as{" "}
            {forGuardian ? `turmas de ${portal.student.studentName}` : "suas turmas"}. Cada um sai
            daqui quando deixa de valer.
          </p>
        </div>
        <PortalAnnouncements announcements={announcements} />
      </section>
    </>
  );
}
