import { ArrowLeft, ArrowUpRight, CalendarDays, Eye, Globe, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill } from "@/components/app/status-pill";
import { PublishControl } from "@/components/site-settings/publish-control";
import { ShowOnSiteToggle } from "@/components/site-settings/show-on-site-toggle";
import { SiteLinkCopy } from "@/components/site-settings/site-link-copy";
import { SitePreview } from "@/components/site-settings/site-preview";
import {
  CONTENT_BY_BELTFLOW_TEXT,
  PUBLIC_CLASS_NAME_WARNING,
  publicSitePath,
  SITE_STATE_LABELS,
  siteChecklist,
  siteState,
} from "@/components/site-settings/view";
import { setClassShowOnSiteAction, setSitePublishedAction } from "@/features/site/actions";
import { classPath } from "@/lib/classes/paths";
import { formatClassAudience, formatScheduleSummary } from "@/lib/classes/format";
import { requireAcademy } from "@/lib/data/academies";
import { listClasses } from "@/lib/data/classes";
import { getSiteSettings } from "@/lib/data/site";
import { getAcademySettings } from "@/lib/data/students";
import { siteUrl } from "@/lib/env";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Site da academia" };

const dateTimeFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });

/**
 * Site da academia do lado da equipe (dono e admin): a situação e o endereço, publicar e tirar do
 * ar (só o dono), a prévia montada com os mesmos dados e as turmas que aparecem no site, com o
 * aviso de que o nome da turma fica público. O texto e o logo são da equipe BeltFlow (D-S7-6).
 */
export default async function SiteSettingsPage({
  params,
}: PageProps<"/app/[academySlug]/settings/site">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.showOnSite(role)) notFound();

  const [{ site, classIdsOnSite }, classes, settings] = await Promise.all([
    getSiteSettings(academy.id),
    listClasses(academy.id),
    getAcademySettings(academy.id),
  ]);
  const slug = academy.slug;
  const onSite = new Set(classIdsOnSite);
  const shown = classes.filter((c) => onSite.has(c.id));
  const state = siteState(site);
  const published = state === "published";
  const missing = siteChecklist(site, shown.length);
  const path = publicSitePath(slug);
  const fmt = dateTimeFormatter(settings.timezone);
  const fullUrl = siteUrl(path);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={`/app/${slug}/settings`}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Configurações
      </Link>

      <PageHeader
        title="Site da academia"
        description={
          <>
            Uma página pública com os horários e o pedido de aula experimental, no endereço{" "}
            <span className="text-foreground font-mono text-sm break-all">{fullUrl}</span>.
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          <SectionCard
            icon={<Globe />}
            title="Situação"
            action={
              <StatusPill tone={published ? "active" : "inactive"}>
                {SITE_STATE_LABELS[state]}
              </StatusPill>
            }
          >
            <div className="grid gap-4">
              {published && site?.publishedAt ? (
                <p className="text-sm">
                  No ar desde {fmt.format(new Date(site.publishedAt))}. Quem abrir o endereço vê a
                  página e pode pedir uma aula experimental.
                </p>
              ) : state === "unpublished" && site?.unpublishedAt ? (
                <p className="text-sm">
                  Fora do ar desde {fmt.format(new Date(site.unpublishedAt))}: o endereço mostra
                  “página não encontrada”.
                </p>
              ) : (
                <p className="text-sm">
                  O site ainda não foi publicado: o endereço mostra “página não encontrada”. Confira
                  a prévia antes de publicar.
                </p>
              )}

              {missing.length > 0 ? (
                <ul className="bg-warning-soft/60 grid gap-1.5 rounded-2xl p-4 text-sm">
                  {missing.map((m) => (
                    <li key={m} className="flex items-start gap-2">
                      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                      {m}
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="flex flex-wrap items-start gap-3">
                {!site ? (
                  // Sem conteúdo, o banco não publica (a equipe BeltFlow prepara antes, D-S7-6).
                  <p className="text-muted-foreground text-sm">
                    A equipe BeltFlow ainda não preparou o conteúdo do site. Depois disso, o dono
                    publica aqui.
                  </p>
                ) : can.publishSite(role) ? (
                  <PublishControl
                    published={published}
                    publishAction={setSitePublishedAction.bind(null, slug, true)}
                    unpublishAction={setSitePublishedAction.bind(null, slug, false)}
                  />
                ) : (
                  <p className="text-muted-foreground text-sm">
                    Só o dono publica e tira o site do ar.
                  </p>
                )}
                {published ? (
                  <a
                    href={path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-card ring-border hover:bg-muted focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ring-1 outline-none focus-visible:ring-3"
                  >
                    Abrir o site
                    <ArrowUpRight className="size-4" aria-hidden />
                    <span className="sr-only"> (abre em outra aba)</span>
                  </a>
                ) : null}
              </div>

              <SiteLinkCopy url={fullUrl} />

              <p className="text-muted-foreground text-sm">{CONTENT_BY_BELTFLOW_TEXT}</p>
            </div>
          </SectionCard>

          <SectionCard
            icon={<CalendarDays />}
            tone="green"
            title="Turmas no site"
            description="Só as turmas ligadas aparecem, com o público, a faixa etária, os dias e os horários. O professor e os alunos nunca aparecem."
          >
            <div className="grid gap-4">
              <p className="bg-info-soft/60 flex items-start gap-2 rounded-2xl p-4 text-sm">
                <TriangleAlert className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
                {PUBLIC_CLASS_NAME_WARNING}
              </p>
              {classes.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Nenhuma turma ativa. Crie as turmas em Turmas para os horários aparecerem.
                </p>
              ) : (
                <ul className="divide-border/70 grid divide-y">
                  {classes.map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
                    >
                      <span className="grid min-w-0 flex-1 basis-56">
                        <Link
                          href={classPath(slug, c.id)}
                          className="inline-flex min-h-11 w-fit items-center font-bold break-words underline-offset-4 hover:underline"
                        >
                          {c.name}
                        </Link>
                        <span className="text-muted-foreground text-sm">
                          {formatClassAudience(c.audience, c.minAge, c.maxAge)}.{" "}
                          {formatScheduleSummary(c.schedules)}
                        </span>
                      </span>
                      <ShowOnSiteToggle
                        action={setClassShowOnSiteAction.bind(null, slug, c.id, !onSite.has(c.id))}
                        classLabel={c.name}
                        enabled={onSite.has(c.id)}
                        showWarning={false}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SectionCard>
        </div>

        <SectionCard
          icon={<Eye />}
          tone="purple"
          title="Prévia"
          description="O que o visitante vai ver, com os dados de agora. Mudou a grade, o site muda junto."
        >
          <SitePreview
            site={{
              academyName: academy.name,
              city: settings.city ?? null,
              state: settings.state ?? null,
              headline: site?.headline ?? null,
              about: site?.about ?? null,
              addressLine: site?.addressLine ?? null,
              whatsapp: site?.whatsapp ?? null,
              instagram: site?.instagram ?? null,
              contactEmail: site?.contactEmail ?? null,
              logoUrl: site?.logoUrl ?? null,
              classes: shown.map((c) => ({
                id: c.id,
                name: c.name,
                audience: c.audience,
                minAge: c.minAge,
                maxAge: c.maxAge,
                slots: c.schedules.map((sc) => ({
                  weekday: sc.weekday,
                  startsAt: sc.startTime,
                  durationMinutes: sc.durationMinutes,
                })),
              })),
            }}
          />
        </SectionCard>
      </div>
    </div>
  );
}
