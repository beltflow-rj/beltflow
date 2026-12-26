import "server-only";

import type { Metadata } from "next";

import { appManifestPath, BELTFLOW_LOOK } from "@/lib/app-look/domain";
import { getPublicApp } from "@/lib/public/app";

/**
 * O que o celular lê quando alguém instala a partir de uma página da academia: o manifest, o nome e o ícone dela. Sem
 * aparência publicada, os da BeltFlow. Se a leitura falhar, a página abre do mesmo jeito.
 */
export async function appMetadata(slug: string, { team = false } = {}): Promise<Metadata> {
  const app = await getPublicApp(slug).catch(() => null);
  const look = app?.look ?? BELTFLOW_LOOK;
  return {
    manifest: appManifestPath(slug, team),
    appleWebApp: { capable: true, title: look.shortName, statusBarStyle: "default" },
    // O `icons` daqui toma o lugar do da raiz inteiro: o da aba do navegador vai de novo.
    icons: {
      icon: { url: "/icon.svg", type: "image/svg+xml" },
      apple: { url: look.icons["apple-180"], sizes: "180x180", type: "image/png" },
    },
  };
}
