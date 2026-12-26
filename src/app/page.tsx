import type { Metadata } from "next";

import { InviteHome } from "@/components/sales/invite-home";
import { SalesHome } from "@/components/sales/sales-home";
import { getCurrentUser } from "@/lib/auth/session";
import { siteUrl } from "@/lib/env";
import { formatBRL } from "@/lib/finance/money";
import { salesPageHref } from "@/lib/sales/gate";
import { SALES_PLANS, SALES_TRIAL_DAYS } from "@/lib/sales/plans";

const TITLE = "BeltFlow, gestão para academias de Jiu-Jitsu";
const lowestPrice = Math.min(...SALES_PLANS.map((plan) => plan.priceCents));
const DESCRIPTION = `Chamada, graduação, mensalidades e portal do aluno num lugar só. A partir de ${formatBRL(lowestPrice)} por mês, com ${SALES_TRIAL_DAYS} dias de teste grátis.`;

export function generateMetadata(): Metadata {
  // Sem a página de vendas, valem os metadados do layout raiz, fora da busca.
  if (!salesPageHref()) return {};
  const image = {
    url: siteUrl("/brand/beltflow-compartilhar.png"),
    width: 1200,
    height: 630,
    alt: "BeltFlow. Menos burocracia. Mais Jiu-Jitsu.",
  };
  return {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: siteUrl() },
    robots: { index: true, follow: false },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: "BeltFlow",
      url: siteUrl(),
      title: TITLE,
      description: DESCRIPTION,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: TITLE,
      description: DESCRIPTION,
      images: [image],
    },
  };
}

export default async function HomePage() {
  // Serviço de login fora do ar: a página inicial abre do mesmo jeito, com o botão de entrar.
  const user = await getCurrentUser().catch(() => null);
  const signedIn = user !== null;
  const whatsappHref = salesPageHref();
  return whatsappHref ? (
    <SalesHome whatsappHref={whatsappHref} signedIn={signedIn} />
  ) : (
    <InviteHome signedIn={signedIn} />
  );
}
