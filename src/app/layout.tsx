import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";

import { UnsavedRollsGuard } from "@/components/classes/unsaved-rolls-guard";
import { THEME_COLOR } from "@/lib/theme";
import { currentTheme } from "@/lib/theme-server";

import "./globals.css";

// Sprint 10a: a CSP tem um nonce novo a cada requisição (src/proxy.ts), e o Next só o põe nos
// scripts de uma página renderizada na hora. Uma página pré-gerada no build (/forgot-password, a
// 404) sairia sem nonce, e o navegador bloquearia os scripts dela. Por isso todo o app é dinâmico
// (docs do Next: content-security-policy.md, "Dynamic Rendering Requirement").
export const dynamic = "force-dynamic";

// Família única da interface (identidade v3). O logotipo é lettering próprio, não fonte.
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "BeltFlow", template: "%s | BeltFlow" },
  description: "Menos burocracia. Mais Jiu-Jitsu. Gestão e evolução para academias de Jiu-Jitsu.",
  robots: { index: false, follow: false },
};

/** A barra do navegador no celular, na cor de fundo da versão escolhida. */
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: THEME_COLOR[await currentTheme()] };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      data-theme={await currentTheme()}
      className={`${manrope.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#conteudo"
          className="focus:bg-card sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
        >
          Pular para o conteúdo
        </a>
        {/* Marcação de chamada não salva: recarregar ou fechar a aba pergunta antes, em qualquer
            página (a memória da chamada vale só para a aba). */}
        <UnsavedRollsGuard />
        {children}
      </body>
    </html>
  );
}
