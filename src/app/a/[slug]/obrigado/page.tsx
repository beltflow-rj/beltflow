import { CircleCheck, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { loadSite } from "@/components/site/data";
import { SITE_CONTAINER, SiteFooter, SiteTopBar } from "@/components/site/site-parts";
import { whatsappHref } from "@/components/site/site-view";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: PageProps<"/a/[slug]/obrigado">): Promise<Metadata> {
  const { slug } = await params;
  const site = await loadSite(slug);
  return {
    title: { absolute: site ? `Pedido enviado, ${site.academyName}` : "Página não encontrada" },
    robots: { index: false, follow: false },
  };
}

/**
 * Confirmação do pedido de aula experimental. Não repete nada do que foi digitado (nem nome, nem
 * contato): a URL não carrega dado nenhum, e a mesma página aparece para o envio de verdade, para o
 * repetido e para o robô barrado (a rota não revela qual foi).
 */
export default async function SiteThanksPage({ params }: PageProps<"/a/[slug]/obrigado">) {
  const { slug } = await params;
  const site = await loadSite(slug);
  if (!site) notFound();
  const whatsapp = whatsappHref(site.whatsapp);

  return (
    <>
      <SiteTopBar site={site} />
      <main
        id="conteudo"
        className={cn(SITE_CONTAINER, "flex flex-1 items-start py-10 sm:items-center sm:py-16")}
      >
        <section
          aria-labelledby="obrigado"
          className="bg-card shadow-card ring-foreground/[0.06] grid w-full max-w-2xl gap-5 rounded-(--radius-card) p-6 ring-1 sm:p-10"
        >
          <span className="bg-success-soft text-success inline-flex size-12 items-center justify-center rounded-2xl">
            <CircleCheck className="size-7" aria-hidden />
          </span>
          <h1
            id="obrigado"
            className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance sm:text-[2.25rem]"
          >
            Pedido enviado
          </h1>
          <p className="text-base leading-relaxed text-pretty">
            A {site.academyName} recebeu o seu pedido de aula experimental. A academia vai falar com
            você pelo telefone ou e-mail que você deixou.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href={`/a/${site.slug}`}
              className={cn(buttonVariants(), "h-12 px-5 text-base font-semibold")}
            >
              Voltar para a página da academia
            </Link>
            {whatsapp ? (
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-12 px-5 text-base font-semibold",
                )}
              >
                <MessageCircle className="size-5" aria-hidden />
                Chamar no WhatsApp
              </a>
            ) : null}
          </div>
        </section>
      </main>
      <SiteFooter slug={site.slug} />
    </>
  );
}
