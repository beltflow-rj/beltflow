import { headers } from "next/headers";

import { isAppleBrowser } from "@/lib/app-look/domain";
import { getPublicApp } from "@/lib/public/app";

/**
 * O nome que o iPhone sugere debaixo do ícone. Fica no corpo da moldura, e não nos metadados: a moldura não é refeita a
 * cada link, e só o navegador da Apple usa esta marca, então só ele custa a consulta. O React a leva para o <head>. Se a
 * leitura falhar, vale o nome do manifest.
 */
export async function InstallTitle({ slug }: { slug: string }) {
  if (!isAppleBrowser((await headers()).get("user-agent"))) return null;
  const app = await getPublicApp(slug).catch(() => null);
  return app ? <meta name="apple-mobile-web-app-title" content={app.look.shortName} /> : null;
}
