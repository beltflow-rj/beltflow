import type { Metadata } from "next";

import { SALES_CONTAINER, SalesFooter, SalesHeader } from "@/components/sales/chrome";
import { COMPANY_PRIVACY, COMPANY_PRIVACY_VERSION } from "@/components/sales/privacy";
import { getCurrentUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

// Fora da busca (robots do layout raiz) enquanto for rascunho.
export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Que dados a BeltFlow guarda, para quê e com quem falar.",
};

export default async function CompanyPrivacyPage() {
  const user = await getCurrentUser().catch(() => null);
  return (
    <>
      <SalesHeader
        enter={
          user ? { href: "/app", label: "Abrir o painel" } : { href: "/login", label: "Entrar" }
        }
      />
      <main id="conteudo" className={cn(SALES_CONTAINER, "py-10 sm:py-14")}>
        <div className="grid max-w-3xl gap-8">
          <div className="grid gap-3">
            <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance sm:text-[2.5rem]">
              Política de privacidade
            </h1>
            <p className="bg-warning-soft rounded-2xl px-4 py-3 text-pretty" role="note">
              Rascunho, em revisão jurídica. O que está entre colchetes ainda vai ser preenchido.
            </p>
          </div>
          {COMPANY_PRIVACY.map((section) => (
            <section key={section.title} className="grid gap-3">
              <h2 className="text-xl font-extrabold tracking-[-0.01em]">{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="leading-relaxed text-pretty">
                  {paragraph}
                </p>
              ))}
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
