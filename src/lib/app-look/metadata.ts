import type { Metadata } from "next";

import { appIconPath, appManifestPath } from "@/lib/app-look/domain";

/**
 * O que o celular lê quando alguém instala a partir de uma página da academia. São só endereços fixos: o Next monta isto
 * a cada link que aparece na tela (o pré-carregamento), e uma consulta aqui virava vinte ao abrir Alunos. Quem pergunta
 * ao banco são as rotas do manifest e do ícone, quando o celular as pede. O nome no iPhone vem do InstallTitle, uma vez
 * por página aberta.
 */
export function appMetadata(slug: string, { team = false } = {}): Metadata {
  return {
    manifest: appManifestPath(slug, team),
    appleWebApp: { capable: true, statusBarStyle: "default" },
    // O `icons` daqui toma o lugar do da raiz inteiro: o da aba do navegador vai de novo.
    icons: {
      icon: { url: "/icon.svg", type: "image/svg+xml" },
      apple: { url: appIconPath(slug), sizes: "180x180", type: "image/png" },
    },
  };
}
