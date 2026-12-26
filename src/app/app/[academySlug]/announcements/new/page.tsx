import { ArrowLeft, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { saveAnnouncementAction } from "@/features/announcements/actions";
import type { AnnouncementValues } from "@/features/announcements/form-values";
import { announcementsPath, expiryRange } from "@/lib/announcements/domain";
import { requireAcademy } from "@/lib/data/academies";
import { listClassOptions } from "@/lib/data/classes";
import { listNoClassPeriods, noClassGrid } from "@/lib/data/days";
import { getAcademySettings } from "@/lib/data/students";
import { NO_CLASS_PARAM, nextClassDay, noClassAnnouncement } from "@/lib/days/domain";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Novo recado" };

/** O recado dos dias sem aula (Sprint 19b), que vale até o último deles; null se o registro não existe ou já passou. */
async function noClassDraft(
  academyId: string,
  periodId: string,
  today: string,
): Promise<Partial<AnnouncementValues> | null> {
  const [periods, { grid }] = await Promise.all([
    listNoClassPeriods(academyId, { from: today }),
    noClassGrid(academyId, today),
  ]);
  const period = periods.find((p) => p.id === periodId);
  if (!period) return null;
  const { max } = expiryRange(today);
  return {
    ...noClassAnnouncement(period, nextClassDay(period, grid, periods)),
    audience: period.classIds ? "classes" : "all",
    classIds: period.classIds?.join(",") ?? "",
    expiresOn: period.endsOn < max ? period.endsOn : max,
  };
}

/** Escrever um recado no Mural (Sprint 14): dono e administrador. */
export default async function NewAnnouncementPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/announcements/new">) {
  const { academySlug } = await params;
  const { [NO_CLASS_PARAM]: noClassId } = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageAnnouncements(membership.role)) notFound();
  const [{ timezone }, classes] = await Promise.all([
    getAcademySettings(academy.id),
    listClassOptions(academy.id),
  ]);
  const listHref = announcementsPath(academy.slug);
  const today = todayIn(timezone);
  const expiry = expiryRange(today);
  // Vindo de Dias sem aula: o texto já escrito. Falha sozinho, e o recado começa em branco.
  const draft =
    typeof noClassId === "string"
      ? await loadSection(noClassDraft(academy.id, noClassId, today))
      : null;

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
        description="Ele aparece no portal dos alunos e dos responsáveis. Quem ligou os avisos no celular é avisado sozinho, sem o texto do recado. No WhatsApp, nada sai sozinho: depois de publicar, copie o texto para o grupo."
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
            ...(draft?.ok ? draft.value : null),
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
