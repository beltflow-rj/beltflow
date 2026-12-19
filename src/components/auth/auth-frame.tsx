import type { ReactNode } from "react";

import { Beltinho, type BeltinhoPose } from "@/components/app/beltinho";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

// Moldura das telas de entrada do design v2 (login, criar conta, esqueci a senha, nova senha e
// convite). No computador, duas colunas: à esquerda o painel da marca em azul-marinho (logotipo,
// slogan e o Beltinho); à direita o formulário num cartão branco. No celular, uma coluna: uma faixa
// azul curta com o logotipo e o Beltinho pequeno, e o formulário embaixo. O Beltinho é decorativo:
// o texto ao lado já diz tudo. Contraste: branco sobre o degradê de 11,3:1 a 15,2:1.

/** Fundo azul-marinho do painel da marca (fixo: o painel é igual no tema claro e no escuro). */
const PANEL_BG =
  "bg-[radial-gradient(110%_70%_at_80%_85%,rgb(143_179_238/0.32),transparent_60%),linear-gradient(150deg,#1b3a6b_0%,#0f2548_100%)]";

/** Linhas finas na diagonal, como a trama do tatame (decoração). */
const PANEL_WEAVE =
  "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[repeating-linear-gradient(115deg,transparent_0_46px,rgb(255_255_255/0.045)_46px_47px)] before:content-['']";

export function AuthFrame({
  children,
  pose = "oss",
  logoHref = "/",
}: {
  children: ReactNode;
  /** Pose do Beltinho no painel da marca. Oss é a saudação do tatame. */
  pose?: BeltinhoPose;
  logoHref?: string;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      {/* Painel da marca: faixa no alto no celular, coluna inteira no computador. */}
      <div
        className={cn(
          "relative isolate flex overflow-hidden text-white lg:sticky lg:top-0 lg:h-dvh lg:flex-col",
          PANEL_BG,
          PANEL_WEAVE,
        )}
      >
        <div className="flex min-w-0 flex-1 items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:flex-none lg:items-start lg:px-12 lg:pt-12 xl:px-16">
          <div className="grid min-w-0 gap-1">
            <Logo href={logoHref} tone="white" height={30} className="lg:hidden" />
            <Logo href={logoHref} tone="white" height={40} className="max-lg:hidden" />
            <p className="text-sm text-white/80 lg:hidden">Menos burocracia. Mais Jiu-Jitsu.</p>
          </div>
          <Beltinho
            pose={pose}
            decorative
            priority
            className="-my-2 [--beltinho-size:5.5rem] lg:hidden"
          />
        </div>

        <div className="relative hidden flex-1 flex-col justify-between gap-8 px-12 pb-0 lg:flex xl:px-16">
          <div className="grid max-w-[26rem] gap-4 pt-[min(10vh,6rem)]">
            <p className="text-[2.75rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance xl:text-[3.25rem]">
              Menos burocracia. Mais Jiu-Jitsu.
            </p>
            <p className="text-lg text-pretty text-white/85">
              Alunos, presença, graduação e mensalidades da sua academia num lugar só.
            </p>
          </div>
          <div className="flex justify-end">
            <Beltinho
              pose={pose}
              decorative
              priority
              className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-6 [--beltinho-size:min(24rem,46vh)] motion-safe:duration-500 motion-safe:ease-(--ease-brand)"
            />
          </div>
        </div>
      </div>

      <main
        id="conteudo"
        className="flex flex-1 flex-col items-center px-4 pt-6 pb-10 sm:px-8 sm:pt-10 lg:justify-center lg:py-12"
      >
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}

/** Título da tela de entrada (o h1 da página), em Manrope 800. */
export function AuthTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-[1.75rem] leading-[1.15] font-extrabold tracking-[-0.025em] text-balance sm:text-[2rem]">
      {children}
    </h1>
  );
}

/** Link de texto das telas de entrada: azul da marca, com área de toque de 44 px. */
export const authLinkClass =
  "text-brand focus-visible:ring-ring/50 -mx-1 inline-flex min-h-11 items-center rounded-md px-1 font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3";
