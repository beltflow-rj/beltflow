import type { MetadataRoute } from "next";

/**
 * O manifest das páginas que não são de uma academia. Não se instala (`browser`): ele cobriria o site inteiro, e o
 * Chrome deixaria de oferecer o aplicativo das academias (docs/sprints/sprint-20/CONTRACT.md, seção 3). O de cada
 * academia é src/app/a/[slug]/aplicativo/manifest/route.ts.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BeltFlow",
    short_name: "BeltFlow",
    description: "Menos burocracia. Mais Jiu-Jitsu.",
    start_url: "/app",
    display: "browser",
    background_color: "#1b3a6b",
    theme_color: "#1b3a6b",
    lang: "pt-BR",
    icons: [
      { src: "/brand/beltflow-icone-app-192.png", sizes: "192x192", type: "image/png" },
      {
        src: "/brand/beltflow-icone-mascaravel-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
