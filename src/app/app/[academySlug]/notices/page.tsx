import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { MyNotices } from "@/components/notices/my-notices";
import { appPagePath, BELTFLOW_LOOK } from "@/lib/app-look/domain";
import { requireAcademy } from "@/lib/data/academies";
import { myNoticePreferences } from "@/lib/data/notices";
import { noticeSettingsPath, portalNoticesPath } from "@/lib/notices/domain";
import { can } from "@/lib/permissions/roles";
import { getPublicApp } from "@/lib/public/app";

export const metadata: Metadata = { title: "Avisos no celular" };

const linkClass =
  "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3";

/** Os avisos de quem é da equipe (Sprint 20b). Hoje só existe um, "Quem atrasou", de quem dá baixa em pagamentos. */
export default async function TeamNoticesPage({ params }: PageProps<"/app/[academySlug]/notices">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const [all, app] = await Promise.all([
    myNoticePreferences(academy.slug),
    getPublicApp(academy.slug).catch(() => null),
  ]);
  const notices = all.filter((n) => n.kind === "staff_overdue");
  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <PageHeader
        title="Avisos no celular"
        description="Os que você recebe neste aplicativo. Cada pessoa escolhe os seus."
      />
      {notices.length > 0 ? (
        <MyNotices
          slug={academy.slug}
          notices={notices}
          appHref={appPagePath(academy.slug, true)}
          appName={(app?.look ?? BELTFLOW_LOOK).shortName}
        />
      ) : (
        <p className="max-w-[65ch] text-pretty">
          Hoje a equipe recebe um aviso só, o de quem atrasou, e ele é de quem registra pagamentos.
          O seu acesso não registra.
        </p>
      )}
      <div className="flex flex-wrap gap-x-6">
        {can.manageNotices(membership.role) ? (
          <Link href={noticeSettingsPath(academy.slug)} className={linkClass}>
            Escolher os avisos da academia
          </Link>
        ) : null}
        {all.length > notices.length ? (
          <Link href={portalNoticesPath(academy.slug)} className={linkClass}>
            Os seus avisos de aluno ou responsável
          </Link>
        ) : null}
      </div>
    </div>
  );
}
