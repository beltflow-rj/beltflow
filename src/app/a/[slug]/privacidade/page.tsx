import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { loadSite } from "@/components/site/data";
import { SITE_PRIVACY_VERSION, sitePrivacyNotice } from "@/components/site/legal";
import {
  SITE_CONTAINER,
  SiteContactList,
  siteContactItems,
  SiteFooter,
  SiteTopBar,
} from "@/components/site/site-parts";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: PageProps<"/a/[slug]/privacidade">): Promise<Metadata> {
  const { slug } = await params;
  const site = await loadSite(slug);
  return {
    title: {
      absolute: site ? `Aviso de privacidade, ${site.academyName}` : "Página não encontrada",
    },
    // O aviso não entra na busca (plano 07, seção 4.2).
    robots: { index: false, follow: false },
  };
}

/** Aviso de privacidade do formulário do site (texto provisório versionado, D-S7-16). */
export default async function SitePrivacyPage({ params }: PageProps<"/a/[slug]/privacidade">) {
  const { slug } = await params;
  const site = await loadSite(slug);
  if (!site) notFound();
  const sections = sitePrivacyNotice(site);
  const contacts = siteContactItems(site).filter((item) => item.key !== "instagram");

  return (
    <>
      <SiteTopBar site={site} />
      <main id="conteudo" className={cn(SITE_CONTAINER, "grid max-w-3xl gap-8 py-10 sm:py-14")}>
        <div className="grid gap-2">
          <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance sm:text-[2.5rem]">
            Aviso de privacidade
          </h1>
          <p className="text-muted-foreground text-base">
            Como a {site.academyName} usa os dados do formulário de aula experimental.
          </p>
        </div>
        {sections.map((section) => (
          <section key={section.title} className="grid gap-3">
            <h2 className="text-xl font-extrabold tracking-[-0.01em]">{section.title}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="text-base leading-relaxed text-pretty">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
        {contacts.length > 0 ? (
          <section aria-labelledby="contatos" className="grid gap-3">
            <h2 id="contatos" className="text-xl font-extrabold tracking-[-0.01em]">
              Contatos da academia
            </h2>
            <div className="bg-card shadow-card ring-foreground/[0.06] rounded-(--radius-card) p-5 ring-1 sm:p-6">
              <SiteContactList items={contacts} />
            </div>
          </section>
        ) : null}
        <p className="text-muted-foreground border-t pt-4 text-sm">
          Texto provisório, em revisão jurídica. Versão {SITE_PRIVACY_VERSION}.
        </p>
      </main>
      <SiteFooter slug={site.slug} />
    </>
  );
}
