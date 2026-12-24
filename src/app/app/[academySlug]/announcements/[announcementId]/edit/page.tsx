import { ArrowLeft, CalendarClock, Megaphone, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { saveAnnouncementAction } from "@/features/announcements/actions";
import {
  announcementsPath,
  announcementState,
  archivedClassesText,
  expiryRange,
  reachesNobody,
} from "@/lib/announcements/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getAnnouncement } from "@/lib/data/announcements";
import { listClassOptions } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { formatDateBR, todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Editar recado" };

/** Editar um recado do Mural (Sprint 14): dono e administrador. O tirado do mural não se edita: 404. */
export default async function EditAnnouncementPage({
  params,
}: PageProps<"/app/[academySlug]/announcements/[announcementId]/edit">) {
  const { academySlug, announcementId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageAnnouncements(membership.role)) notFound();
  const [announcement, { timezone }, active] = await Promise.all([
    getAnnouncement(academy.id, announcementId),
    getAcademySettings(academy.id),
    listClassOptions(academy.id),
  ]);
  if (!announcement || announcement.withdrawnAt !== null) notFound();
  const today = todayIn(timezone);
  const expiry = expiryRange(today);
  const ended = announcementState(announcement, today) === "ended";
  const listHref = announcementsPath(academy.slug);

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
        title="Editar recado"
        description={
          ended
            ? "Ao salvar, o recado é publicado de novo, com a data de hoje."
            : "Quem lê vê a versão nova e a data da edição. A data de publicação continua a mesma."
        }
      />
      {ended ? (
        <p className="bg-info-soft flex max-w-5xl items-start gap-2 rounded-2xl px-4 py-3 text-sm text-pretty">
          <CalendarClock className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Este recado terminou em {formatDateBR(announcement.expiresOn)}. Ao salvar, ele volta ao
            alto do portal, até o dia escolhido em “Vale até”.
          </span>
        </p>
      ) : null}
      {reachesNobody(announcement) ? (
        <p className="bg-warning-soft flex max-w-5xl items-start gap-2 rounded-2xl px-4 py-3 text-sm text-pretty">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Ninguém vê este recado no portal: {archivedClassesText(announcement)}. Escolha outra
            turma ou toda a academia.
          </span>
        </p>
      ) : null}
      <SectionCard roomy className="max-w-5xl" icon={<Megaphone />} title="O recado">
        <AnnouncementForm
          action={saveAnnouncementAction.bind(null, academy.slug, announcement.id)}
          defaults={{
            title: announcement.title,
            body: announcement.body,
            audience: announcement.audience,
            classIds: announcement.classes.map((c) => c.id).join(","),
            expiresOn: ended ? expiry.initial : announcement.expiresOn,
          }}
          seenAt={announcement.updatedAt}
          // A turma arquivada continua valendo só no recado que já a tinha.
          classes={[...active, ...announcement.classes.filter((c) => c.archived)]}
          expiry={expiry}
          published={
            ended
              ? { publishedAt: new Date().toISOString(), editedAt: null }
              : { publishedAt: announcement.publishedAt, editedAt: new Date().toISOString() }
          }
          submitLabel={ended ? "Publicar de novo" : "Salvar recado"}
          pendingLabel={ended ? "Publicando…" : "Salvando…"}
          cancelHref={listHref}
        />
      </SectionCard>
    </div>
  );
}
