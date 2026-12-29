// O endereço que a Vercel deu ao projeto leva ao domínio próprio (docs/CLOUD_RUNBOOK.md, seção 12).
// Quem guardou o antigo, num convite já mandado ou num aplicativo instalado, chega ao novo, na mesma página.

/** O endereço do projeto na Vercel, no ar antes do domínio próprio. */
export const FIRST_HOST = "beltflow-wheat.vercel.app";

/**
 * Os redirecionamentos do next.config: nenhum enquanto o site for o antigo; depois, tudo o que chega nele. Só vale para
 * esse endereço exato: as prévias e o computador ficam como estão. É 307, e não 308, porque o navegador guarda o 308 para
 * sempre, e a troca precisa poder voltar atrás. Os dois repetem o POST.
 */
export function oldAddressRedirects(siteUrl: string | undefined) {
  if (!siteUrl) return [];
  const site = new URL(siteUrl);
  if (site.protocol !== "https:" || site.hostname.endsWith(".vercel.app")) return [];
  return [
    {
      source: "/:path*",
      has: [{ type: "host" as const, value: FIRST_HOST.replaceAll(".", "\\.") }],
      destination: `${site.origin}/:path*`,
      permanent: false,
    },
  ];
}
