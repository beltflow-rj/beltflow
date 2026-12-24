import { ArrowLeft, ArrowUpRight, Globe } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill } from "@/components/app/status-pill";
import { SiteContentForm } from "@/components/site-settings/site-content-form";
import {
  publicSitePath,
  SITE_STATE_LABELS,
  siteState,
  whatsappField,
} from "@/components/site-settings/view";
import { platformSaveAcademySiteAction } from "@/features/site/actions";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { getPlatformAcademySite } from "@/lib/data/site";

export const metadata: Metadata = { title: "Site da academia" };

/**
 * Editor do conteúdo do site de uma academia (equipe BeltFlow, D-S7-6): só `platform_admins`.
 * Mostra e grava só o conteúdo do site (academy_sites e o logo no site-assets daquela academia),
 * pela RPC platform_save_academy_site; nenhum outro dado da academia. Publicar e tirar do ar é do
 * dono, na área da academia.
 */
export default async function PlatformAcademySitePage({
  params,
}: PageProps<"/platform/academies/[slug]/site">) {
  const { slug } = await params;
  const nextPath = `/platform/academies/${slug}/site`;
  await requireUser(nextPath);
  if (!(await checkPlatformAdmin())) notFound();

  const result = await getPlatformAcademySite(slug);
  if (!result) notFound();
  const { academy, site } = result;
  const state = siteState(site);

  return (
    <AuthedShell nextPath={nextPath}>
      <div className="grid gap-6 lg:gap-8">
        <Link
          href="/platform"
          className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Plataforma
        </Link>

        <PageHeader
          title="Site da academia"
          description={
            <>
              {academy.name}. O conteúdo vale para a página{" "}
              <span className="text-foreground font-mono text-sm break-all">
                {publicSitePath(academy.slug)}
              </span>
              ; os horários vêm das turmas que a academia marcar.
            </>
          }
        />

        <SectionCard
          roomy
          className="max-w-3xl"
          icon={<Globe />}
          title="Conteúdo do site"
          description="Texto público: nada de nome de aluno, de professor ou da equipe."
          action={
            <StatusPill tone={state === "published" ? "active" : "inactive"}>
              {SITE_STATE_LABELS[state]}
            </StatusPill>
          }
        >
          <div className="grid gap-6">
            <SiteContentForm
              action={platformSaveAcademySiteAction.bind(null, academy.slug)}
              defaults={{
                headline: site?.headline ?? "",
                about: site?.about ?? "",
                addressLine: site?.addressLine ?? "",
                whatsapp: whatsappField(site?.whatsapp),
                instagram: site?.instagram ?? "",
                contactEmail: site?.contactEmail ?? "",
              }}
              logoUrl={site?.logoUrl ?? null}
            />
            <p className="text-muted-foreground text-sm">
              Publicar e tirar do ar é com o dono da academia, em Configurações, Site da academia.
              {state === "published" ? (
                <>
                  {" "}
                  <a
                    href={publicSitePath(academy.slug)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-action-ink inline-flex min-h-11 items-center gap-1 font-bold underline-offset-4 hover:underline"
                  >
                    Abrir o site
                    <ArrowUpRight className="size-4" aria-hidden />
                    <span className="sr-only"> (abre em outra aba)</span>
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </SectionCard>
      </div>
    </AuthedShell>
  );
}
