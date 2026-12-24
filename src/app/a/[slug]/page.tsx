import { MapPin, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { formStamp, loadSite } from "@/components/site/data";
import { LeadForm } from "@/components/site/lead-form";
import { leadErrorCode } from "@/components/site/lead-form-schema";
import {
  AcademyLogo,
  SITE_CONTAINER,
  SiteContactList,
  siteContactItems,
  SiteFooter,
} from "@/components/site/site-parts";
import { SiteSchedule } from "@/components/site/site-schedule";
import {
  classOptions,
  groupSiteSchedule,
  locationLine,
  whatsappHref,
} from "@/components/site/site-view";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/a/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const site = await loadSite(slug);
  if (!site) return { title: "Página não encontrada", robots: { index: false, follow: false } };
  const location = locationLine(site.city, site.state);
  return {
    title: {
      absolute: location ? `${site.academyName}, Jiu-Jitsu em ${location}` : site.academyName,
    },
    description:
      site.headline ?? `Horários e aula experimental de Jiu-Jitsu na ${site.academyName}.`,
    // Site publicado pode ser indexado (D-S7-17); o resto do app continua noindex (layout raiz).
    robots: { index: true, follow: true },
  };
}

/**
 * Página pública da academia: nome, cidade, chamada, "Agendar aula experimental", horários das
 * turmas marcadas para o site, contatos e o formulário. Sem professor, sem número de alunos e sem
 * preço (plano 07, seção 7, regra 6). Sem site publicado, academia suspensa ou inexistente: o mesmo
 * 404.
 */
export default async function AcademySitePage({ params, searchParams }: PageProps<"/a/[slug]">) {
  const { slug } = await params;
  const site = await loadSite(slug);
  if (!site) notFound();
  const sp = await searchParams;
  const stamp = await formStamp();
  const days = groupSiteSchedule(site.classes);
  const contacts = siteContactItems(site);
  const location = locationLine(site.city, site.state);
  const whatsapp = whatsappHref(site.whatsapp);

  return (
    <>
      <main id="conteudo" className="flex flex-col gap-10 pb-12 sm:gap-14">
        <section
          aria-labelledby="academia"
          className="border-highlight-border from-highlight to-highlight-tint border-b bg-linear-to-br"
        >
          <div
            className={cn(
              SITE_CONTAINER,
              "grid gap-8 py-10 sm:py-14 lg:items-center lg:gap-12",
              contacts.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]",
            )}
          >
            <div className="grid gap-6">
              <div className="flex items-center gap-4">
                <AcademyLogo url={site.logoUrl} name={site.academyName} size={72} />
                <div className="grid min-w-0 gap-1">
                  <h1
                    id="academia"
                    className="text-[2rem] leading-[1.05] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.75rem]"
                  >
                    {site.academyName}
                  </h1>
                  {location ? (
                    <p className="text-muted-foreground inline-flex items-center gap-1.5 text-base">
                      <MapPin className="size-4" aria-hidden />
                      {location}
                    </p>
                  ) : null}
                </div>
              </div>
              {site.headline ? (
                <p className="max-w-2xl text-xl leading-snug font-semibold text-pretty sm:text-2xl">
                  {site.headline}
                </p>
              ) : null}
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <a
                  href="#agendar"
                  className={cn(buttonVariants({ variant: "action" }), "w-full sm:w-auto")}
                >
                  Agendar aula experimental
                </a>
                {whatsapp ? (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      buttonVariants({ variant: "outline" }),
                      "bg-card h-12 w-full px-5 text-base font-semibold sm:w-auto",
                    )}
                  >
                    <MessageCircle className="size-5" aria-hidden />
                    Chamar no WhatsApp
                  </a>
                ) : null}
              </div>
            </div>
            {/* No computador, os contatos ficam ao lado da chamada (o topo não fica com metade
                vazia); no celular, logo abaixo dos botões. */}
            {contacts.length > 0 ? (
              <aside
                aria-labelledby="contato"
                className="bg-card shadow-card ring-foreground/[0.06] grid gap-4 rounded-(--radius-card) p-5 ring-1 sm:p-6"
              >
                <h2 id="contato" className="text-lg font-extrabold tracking-[-0.01em]">
                  Onde estamos e contato
                </h2>
                <SiteContactList items={contacts} />
              </aside>
            ) : null}
          </div>
        </section>

        {site.about ? (
          <section aria-labelledby="sobre" className={cn(SITE_CONTAINER, "grid gap-3")}>
            <h2 id="sobre" className="text-2xl font-extrabold tracking-[-0.02em]">
              Sobre a academia
            </h2>
            <p className="max-w-3xl text-base leading-relaxed text-pretty whitespace-pre-line">
              {site.about}
            </p>
          </section>
        ) : null}

        <section aria-labelledby="horarios" className={cn(SITE_CONTAINER, "grid gap-4")}>
          <div className="grid gap-1">
            <h2 id="horarios" className="text-2xl font-extrabold tracking-[-0.02em]">
              Horários
            </h2>
            <p className="text-muted-foreground text-base">
              As turmas abertas para novos alunos, por dia da semana.
            </p>
          </div>
          <SiteSchedule days={days} />
        </section>

        <section
          id="agendar"
          aria-labelledby="agendar-titulo"
          className={cn(SITE_CONTAINER, "grid scroll-mt-6 gap-4")}
        >
          <div className="grid gap-1">
            <h2 id="agendar-titulo" className="text-2xl font-extrabold tracking-[-0.02em]">
              Agendar aula experimental
            </h2>
            <p className="text-muted-foreground text-base">
              Deixe o seu contato e a academia fala com você para combinar o dia.
            </p>
          </div>
          <div className="bg-card shadow-card ring-foreground/[0.06] rounded-(--radius-card) p-5 ring-1 sm:p-8">
            <LeadForm
              slug={site.slug}
              classOptions={classOptions(site.classes)}
              startedAt={stamp.startedAt}
              startedSig={stamp.startedSig}
              initialError={leadErrorCode(sp.erro)}
            />
          </div>
        </section>
      </main>
      <SiteFooter slug={site.slug} />
    </>
  );
}
