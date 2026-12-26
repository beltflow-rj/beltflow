import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";

import { InstallTitle } from "@/components/academy-app/install-title";
import { InstallGuide } from "@/components/academy-app/install-guide";
import { QrCode } from "@/components/academy-app/qr-code";
import { Logo } from "@/components/brand/logo";
import { SITE_CONTAINER } from "@/components/site/site-parts";
import {
  APP_FOR_PARAM,
  APP_FOR_TEAM,
  appDoorPath,
  appPagePath,
  appSheetPath,
  installDevice,
} from "@/lib/app-look/domain";
import { appMetadata } from "@/lib/app-look/metadata";
import { siteUrl } from "@/lib/env";
import { getPublicApp } from "@/lib/public/app";
import { cn } from "@/lib/utils";

type Props = PageProps<"/a/[slug]/aplicativo">;

const isForTeam = (query: Awaited<Props["searchParams"]>) => query[APP_FOR_PARAM] === APP_FOR_TEAM;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  await connection();
  const app = await getPublicApp(slug);
  if (!app) return { title: "Página não encontrada", robots: { index: false, follow: false } };
  return {
    title: { absolute: `Aplicativo da ${app.academyName}` },
    description: `Instale o aplicativo da ${app.academyName} no celular.`,
    robots: { index: false, follow: false },
    ...appMetadata(app.slug, { team: isForTeam(await searchParams) }),
  };
}

const linkClass =
  "text-primary focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 outline-none focus-visible:ring-3";

/**
 * "Baixe o aplicativo" (Sprint 20a): a página do link que o mestre manda no grupo. Sem sessão e sem cache, como todo
 * /a/*, e fora dos buscadores. Mostra só o nome da academia, o ícone e a cor, com ou sem site publicado. Academia que não
 * existe ou está suspensa: o mesmo 404 do site.
 */
export default async function AcademyAppPage({ params, searchParams }: Props) {
  const { slug } = await params;
  await connection();
  const app = await getPublicApp(slug);
  if (!app) notFound();
  const team = isForTeam(await searchParams);
  const url = siteUrl(appPagePath(app.slug, team));
  const { look } = app;

  return (
    <>
      <InstallTitle slug={app.slug} />
      <main
        id="conteudo"
        className={cn(SITE_CONTAINER, "grid flex-1 content-start gap-8 py-8 sm:py-12")}
      >
        <header className="flex items-center gap-4">
          {/* Ícone do próprio aplicativo, já no tamanho certo. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={look.icons["192"]}
            alt=""
            width={80}
            height={80}
            className="ring-foreground/[0.06] size-20 shrink-0 rounded-[22.5%] ring-1"
          />
          <div className="grid min-w-0 gap-1">
            <h1 className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance wrap-anywhere sm:text-[2.25rem]">
              Aplicativo da {app.academyName}
            </h1>
            <p className="text-muted-foreground text-base text-pretty">
              {team
                ? "Chamada, alunos e turmas, direto do ícone."
                : "Treinos, horários, mensalidades e recados. Sem loja."}
            </p>
          </div>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          <section
            aria-labelledby="instalar"
            className="bg-card shadow-card ring-foreground/[0.06] grid gap-5 rounded-(--radius-card) p-5 ring-1 sm:p-8"
          >
            <h2 id="instalar" className="text-xl font-extrabold tracking-[-0.02em]">
              Como instalar
            </h2>
            <InstallGuide
              device={installDevice((await headers()).get("user-agent"))}
              shortName={look.shortName}
              url={url}
              openPath={appDoorPath(app.slug)}
            />
            <div className="border-border/80 grid gap-1 border-t pt-4 text-sm text-pretty">
              <p className="font-bold">Na primeira vez, entre com a sua conta</p>
              <p className="text-muted-foreground">
                {team
                  ? "Use o mesmo e-mail e a mesma senha do painel."
                  : "Use o e-mail e a senha que você criou no convite da academia. Ainda não tem conta? Peça o convite para a academia."}
              </p>
            </div>
          </section>

          <aside
            aria-labelledby="qr"
            className="bg-card shadow-card ring-foreground/[0.06] hidden justify-items-center gap-3 rounded-(--radius-card) p-6 text-center ring-1 lg:grid"
          >
            <h2 id="qr" className="text-lg font-extrabold tracking-[-0.01em]">
              No celular
            </h2>
            <QrCode
              value={url}
              label="QR Code para abrir esta página no celular"
              className="w-full"
            />
            <p className="text-muted-foreground text-sm">Aponte a câmera para o código.</p>
          </aside>
        </div>

        <nav aria-label="Mais" className="flex flex-wrap gap-x-6 text-sm">
          {/* Recarrega de propósito: o celular lê o ícone e a área do aplicativo quando a página abre. */}
          <a href={appPagePath(app.slug, !team)} className={linkClass}>
            {team ? "Sou aluno ou responsável" : "Trabalho na academia"}
          </a>
          <Link href={appSheetPath(app.slug)} className={linkClass}>
            Folha para imprimir
          </Link>
        </nav>
      </main>
      <footer className={cn(SITE_CONTAINER, "py-6")}>
        <p className="text-muted-foreground inline-flex items-center gap-2 text-sm">
          Feito com
          <Logo height={18} reload />
        </p>
      </footer>
    </>
  );
}
