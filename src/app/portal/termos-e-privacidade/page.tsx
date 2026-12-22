import { ArrowLeft, ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { PortalShell } from "@/components/portal/portal-shell";
import { PORTAL_TERMS_EARLIER_VERSIONS, PORTAL_TERMS_PATH } from "@/components/portal/terms";
import { PortalTermsPanel } from "@/components/portal/terms-panel";
import { portalRoleLabel } from "@/components/portal/view";
import { getPortalAccount } from "@/lib/auth/portal";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Termos e privacidade" };

/**
 * Os textos que a pessoa aceitou no convite, para reler quando quiser: é aqui que está com quem falar
 * para ver, corrigir ou apagar os dados. Vale para qualquer conta que entrou, até a que espera a
 * conferência do vínculo ou perdeu o acesso. O endereço é comprido para não tomar o de nenhuma
 * academia (`/portal/[academySlug]`).
 */
export default async function PortalTermsPage() {
  const user = await requireUser(PORTAL_TERMS_PATH);
  const { contexts } = await getPortalAccount();
  return (
    <PortalShell
      accountName={user.fullName || user.email}
      accountRole={portalRoleLabel(contexts.map((c) => c.relation))}
    >
      <div className="mx-auto grid max-w-3xl gap-4">
        <Link
          href="/portal"
          className="text-brand focus-visible:ring-ring/50 -ml-1 inline-flex min-h-11 w-fit items-center gap-2 rounded-full px-1 text-[0.9375rem] font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Voltar ao portal
        </Link>
        <PageHeader
          title="Termos e privacidade"
          description="As regras do portal e com quem falar sobre os seus dados."
          className="mb-2"
        />
        <section aria-labelledby="versao-em-vigor" className="grid gap-3">
          <h2 id="versao-em-vigor" className="text-xl font-extrabold tracking-[-0.02em]">
            Versão em vigor
          </h2>
          <PortalTermsPanel />
        </section>
        <section aria-labelledby="versoes-anteriores">
          <details className="group/earlier">
            <summary className="focus-visible:ring-ring/50 flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg outline-none focus-visible:ring-3">
              <h2 id="versoes-anteriores" className="text-xl font-extrabold tracking-[-0.02em]">
                Versões anteriores ({PORTAL_TERMS_EARLIER_VERSIONS.length})
              </h2>
              <ChevronDown
                className="size-5 transition-transform duration-150 group-open/earlier:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <p className="text-muted-foreground mt-1 mb-3 text-sm text-pretty">
              Se você aceitou o convite antes da versão em vigor, o texto que leu está aqui.
            </p>
            <div className="grid gap-4">
              {PORTAL_TERMS_EARLIER_VERSIONS.map((version) => (
                <PortalTermsPanel key={version} version={version} />
              ))}
            </div>
          </details>
        </section>
      </div>
    </PortalShell>
  );
}
