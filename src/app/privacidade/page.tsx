import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { enterLink, SALES_CONTAINER, SalesFooter, SalesHeader } from "@/components/sales/chrome";
import {
  COMPANY_PRIVACY,
  COMPANY_PRIVACY_VERSION,
  isPrivacyDraft,
} from "@/components/sales/privacy";
import { getCurrentUser } from "@/lib/auth/session";
import { salesPageHref } from "@/lib/sales/gate";
import { cn } from "@/lib/utils";

export function generateMetadata(): Metadata {
  if (!salesPageHref()) return { title: "Página não encontrada" };
  return {
    title: "Política de privacidade",
    description: "Que dados a BeltFlow guarda, para quê e com quem falar.",
    // Fora da busca enquanto for rascunho.
    robots: { index: !isPrivacyDraft(), follow: false },
  };
}

/** Só existe junto com a página de vendas (src/lib/sales/gate.ts). */
export default async function CompanyPrivacyPage() {
  if (!salesPageHref()) notFound();
  const user = await getCurrentUser().catch(() => null);
  return (
    <>
      <SalesHeader enter={enterLink(user !== null)} />
      <main id="conteudo" className={cn(SALES_CONTAINER, "py-10 sm:py-14")}>
        <div className="grid max-w-3xl gap-8">
          <div className="grid gap-3">
            <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance sm:text-[2.5rem]">
              Política de privacidade
            </h1>
            {isPrivacyDraft() ? (
              <p className="bg-warning-soft rounded-2xl px-4 py-3 text-pretty" role="note">
                Rascunho, em revisão jurídica. O que está entre colchetes ainda vai ser preenchido.
              </p>
            ) : null}
          </div>
          {COMPANY_PRIVACY.map((section) => (
            <section key={section.title} className="grid gap-3">
              <h2 className="text-xl font-extrabold tracking-[-0.01em]">{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="leading-relaxed text-pretty">
                  {paragraph}
                </p>
              ))}
              {section.items ? (
                <ul className="marker:text-muted-foreground grid list-disc gap-2 pl-5">
                  {section.items.map((item) => (
                    <li key={item} className="leading-relaxed text-pretty">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
          <p className="text-muted-foreground border-t pt-4 text-sm">
            Versão {COMPANY_PRIVACY_VERSION}.
          </p>
        </div>
      </main>
      <SalesFooter />
    </>
  );
}
