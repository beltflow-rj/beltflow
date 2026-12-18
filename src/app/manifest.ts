import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BeltFlow",
    short_name: "BeltFlow",
    description: "Menos burocracia. Mais Jiu-Jitsu.",
    start_url: "/app",
    display: "standalone",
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
