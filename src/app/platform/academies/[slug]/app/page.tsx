import {
  ArrowLeft,
  ArrowUpRight,
  ClipboardList,
  Eye,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppIconPreview } from "@/components/academy-app/icon-preview";
import { AppLookForm } from "@/components/academy-app/look-form";
import { SubmitLook, WithdrawLook } from "@/components/academy-app/look-steps";
import { MessageBox } from "@/components/academy-app/message-box";
import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill } from "@/components/app/status-pill";
import {
  platformSaveAppLookAction,
  platformSubmitAppLookAction,
  platformWithdrawAppLookAction,
} from "@/features/app-look/actions";
import {
  APP_LOOK_STATUS_LABELS,
  appPagePath,
  approvalMessage,
  BELTFLOW_LOOK,
  materialRequest,
  missingForApp,
  platformAppPath,
  teamAppPath,
} from "@/lib/app-look/domain";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { getPlatformAcademyApp } from "@/lib/data/app-look";
import { siteUrl } from "@/lib/env";

export const metadata: Metadata = { title: "Aplicativo da academia" };

const PILL = {
  draft: "inactive",
  waiting: "paused",
  published: "active",
  replaced: "inactive",
} as const;

const linkClass =
  "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3";

/**
 * A aparência do aplicativo de uma academia (equipe BeltFlow, Sprint 20a): pedir o material, preparar, conferir a prévia e
 * mandar ao dono. Só `platform_admins`, e nenhum outro dado da academia. Quem aprova é o dono, na área dele.
 */
export default async function PlatformAcademyAppPage({
  params,
}: PageProps<"/platform/academies/[slug]/app">) {
  const { slug } = await params;
  const nextPath = platformAppPath(slug);
  await requireUser(nextPath);
  if (!(await checkPlatformAdmin())) notFound();
  const result = await getPlatformAcademyApp(slug);
  if (!result) notFound();
  const { academy, open, published } = result;
  const shown = open ?? published;
  const missing = missingForApp(open, published !== null);

  return (
    <AuthedShell nextPath={nextPath}>
      <div className="grid min-w-0 gap-6 lg:gap-8">
        <Link href="/platform" className={`${linkClass} -my-2`}>
          <ArrowLeft className="size-4" aria-hidden />
          Plataforma
        </Link>
        <PageHeader
          title="Aplicativo da academia"
          description={
            <>
              O ícone e o nome no celular dos alunos da{" "}
              <span className="text-foreground font-semibold">{academy.name}</span>. O dono aprova
              antes de valer.
            </>
          }
        />
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <div className="grid min-w-0 gap-6">
            <SectionCard
              icon={<ClipboardList />}
              title="O que falta"
              action={
                <StatusPill tone={shown ? PILL[shown.status] : "inactive"}>
                  {shown ? APP_LOOK_STATUS_LABELS[shown.status] : "Usa o da BeltFlow"}
                </StatusPill>
              }
            >
              <div className="grid gap-5">
                {missing.length > 0 ? (
                  <ul className="bg-warning-soft/60 grid gap-1.5 rounded-2xl p-4 text-sm">
                    {missing.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <TriangleAlert
                          className="text-warning mt-0.5 size-4 shrink-0"
                          aria-hidden
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm">Nada. O aplicativo da academia está no ar.</p>
                )}
                {open?.status === "waiting" ? (
                  <MessageBox
                    message={approvalMessage(academy.name, siteUrl(teamAppPath(academy.slug)))}
                  />
                ) : shown?.iconSet ? null : (
                  <MessageBox message={materialRequest(academy.name)} />
                )}
              </div>
            </SectionCard>
            <SectionCard icon={<Smartphone />} title="Preparar">
              <AppLookForm
                key={shown?.updatedAt ?? "new"}
                action={platformSaveAppLookAction.bind(null, academy.slug)}
                defaults={{
                  shortName: shown?.shortName ?? "",
                  appName: shown?.appName ?? academy.name.slice(0, 60),
                  color: shown?.color ?? BELTFLOW_LOOK.color,
                }}
                hasIcon={Boolean(shown?.iconSet)}
              />
            </SectionCard>
          </div>
          <SectionCard
            icon={<Eye />}
            title="Prévia"
            description="Os arquivos de verdade, com o corte de cada celular."
          >
            <div className="grid gap-5">
              {shown?.look ? (
                <AppIconPreview look={shown.look} />
              ) : (
                <>
                  <p className="text-sm">
                    Sem o logo, vale o da BeltFlow. Salve com o logo para ver como fica.
                  </p>
                  <AppIconPreview look={BELTFLOW_LOOK} />
                </>
              )}
              {open?.status === "draft" && open.look ? (
                <SubmitLook action={platformSubmitAppLookAction.bind(null, academy.slug)} />
              ) : null}
              {open && published ? (
                <p className="text-muted-foreground text-sm text-pretty">
                  Até o dono aprovar, continua valendo {published.shortName}.
                </p>
              ) : null}
              <a
                href={appPagePath(academy.slug)}
                target="_blank"
                rel="noopener"
                className={linkClass}
              >
                Abrir a página do aplicativo
                <ArrowUpRight className="size-4" aria-hidden />
                <span className="sr-only"> (abre em outra aba)</span>
              </a>
              {published ? (
                <WithdrawLook action={platformWithdrawAppLookAction.bind(null, academy.slug)} />
              ) : null}
            </div>
          </SectionCard>
        </div>
      </div>
    </AuthedShell>
  );
}
