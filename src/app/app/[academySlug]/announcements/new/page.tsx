import { ArrowLeft, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { saveAnnouncementAction } from "@/features/announcements/actions";
import { announcementsPath, expiryRange } from "@/lib/announcements/domain";
import { requireAcademy } from "@/lib/data/academies";
import { listClassOptions } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Novo recado" };

/** Escrever um recado no Mural (Sprint 14): dono e administrador. */
export default async function NewAnnouncementPage({
  params,
}: PageProps<"/app/[academySlug]/announcements/new">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageAnnouncements(membership.role)) notFound();
  const [{ timezone }, classes] = await Promise.all([
    getAcademySettings(academy.id),
    listClassOptions(academy.id),
  ]);
  const listHref = announcementsPath(academy.slug);
  const expiry = expiryRange(todayIn(timezone));

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Mural
        <LinkPending />
      </Link>
      <PageHeader
        title="Novo recado"
        description="Ele aparece no portal dos alunos e dos responsáveis. O BeltFlow não manda mensagem: para o grupo do WhatsApp, copie o texto depois de publicar."
      />
      <SectionCard roomy className="max-w-5xl" icon={<Megaphone />} title="O recado">
        <AnnouncementForm
          action={saveAnnouncementAction.bind(null, academy.slug, null)}
          defaults={{
            title: "",
            body: "",
            audience: "all",
            classIds: "",
            expiresOn: expiry.initial,
          }}
          classes={classes}
          expiry={expiry}
          published={{ publishedAt: new Date().toISOString(), editedAt: null }}
          submitLabel="Publicar recado"
          pendingLabel="Publicando…"
          cancelHref={listHref}
        />
      </SectionCard>
    </div>
  );
}
