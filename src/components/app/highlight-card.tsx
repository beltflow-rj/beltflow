import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId } from "react";

import { Beltinho, type BeltinhoPose } from "@/components/app/beltinho";
import { cn } from "@/lib/utils";

// Cartão de destaque do design v2 (docs/design/DESIGN_V2.md): um por tela, no topo. Azul-marinho em
// degradê, rótulo pequeno em caixa-alta (escolha do fundador, 19/12/2026), título grande, uma frase,
// um botão branco em pílula com seta e o Beltinho à direita. Contraste: branco sobre o degradê de
// 11,3:1 a 15,2:1; o rótulo #FFB59E sobre o azul-marinho, 6,6:1.

/**
 * Classe do botão branco em pílula do cartão de destaque, para quando a ação é um formulário (um
 * SubmitButton) e não um link. A seta vai dentro de um círculo próprio (ver HighlightArrow).
 */
export const highlightButtonClass =
  "group/highlight-action h-12 gap-3 rounded-full border-0 bg-white pr-1.5 pl-5 text-base font-bold text-brand shadow-[0_10px_24px_-12px_rgb(0_0_0/0.55)] transition-[transform,background-color] duration-150 ease-(--ease-brand) hover:bg-white active:scale-[0.97] active:not-aria-[haspopup]:translate-y-0 focus-visible:ring-white/60 disabled:opacity-80";

/** Seta do botão do cartão de destaque, num círculo azul-claro que anda um pouco no hover. */
export function HighlightArrow() {
  return (
    <span
      aria-hidden
      className="bg-brand-soft grid size-9 place-items-center rounded-full transition-transform duration-150 ease-(--ease-brand) group-hover/highlight-action:translate-x-0.5"
    >
      <ArrowRight className="size-[1.125rem]" />
    </span>
  );
}

/** Ação do cartão de destaque como link: pílula branca com a seta. */
export function HighlightLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center whitespace-nowrap outline-none focus-visible:ring-3",
        highlightButtonClass,
        className,
      )}
    >
      {children}
      <HighlightArrow />
    </Link>
  );
}

export type HighlightBeltinho = {
  pose: BeltinhoPose;
  /** Texto alternativo próprio (senão, o da pose). */
  alt?: string;
  /** O texto do cartão já diz tudo: o leitor de tela pula a imagem. */
  decorative?: boolean;
};

/**
 * Cartão de destaque. No celular, o Beltinho fica pequeno ao lado do título (`mobileBeltinho`
 * "small") ou some quando a mensagem precisa do espaço ("hidden"); a frase e a ação ocupam a
 * largura toda. Quando o cartão fica mais alto que o conteúdo (ao lado de outro cartão), o título e a
 * frase ficam no alto e a ação desce para o pé. O título é um h2 (h1 quando o cartão abre a página
 * sem PageHeader).
 */
export function HighlightCard({
  eyebrow,
  title,
  description,
  action,
  beltinho,
  mobileBeltinho = "small",
  headingLevel = 2,
  className,
}: {
  /** Rótulo pequeno acima do título (a data, o contexto). Escrito normal: o CSS põe em caixa-alta. */
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** HighlightLink, ou um formulário com highlightButtonClass. */
  action?: ReactNode;
  beltinho?: HighlightBeltinho | null;
  mobileBeltinho?: "small" | "hidden";
  headingLevel?: 1 | 2;
  className?: string;
}) {
  const titleId = useId();
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section
      aria-labelledby={titleId}
      data-slot="highlight-card"
      className={cn(
        "shadow-raised relative isolate grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr_auto] overflow-hidden rounded-(--radius-card) text-white [grid-template-areas:'head_art''body_body''act_act'] sm:[grid-template-areas:'head_art''body_art''act_art']",
        // Degradê do azul tatame ao azul-marinho fundo, com um brilho frio atrás do Beltinho e
        // linhas finas na diagonal, como a trama do tatame (só decoração, sem conteúdo).
        "bg-[radial-gradient(120%_90%_at_85%_15%,rgb(143_179_238/0.38),transparent_60%),linear-gradient(135deg,var(--brand)_0%,var(--navy-deep)_100%)]",
        "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[repeating-linear-gradient(115deg,transparent_0_46px,rgb(255_255_255/0.045)_46px_47px)] before:content-['']",
        className,
      )}
    >
      <div className="grid content-start gap-2 px-6 pt-6 [grid-area:head] sm:gap-3 sm:px-10 sm:pt-10">
        {eyebrow ? (
          <p className="text-[0.8125rem] leading-5 font-bold tracking-[0.08em] text-[#ffb59e] uppercase">
            {eyebrow}
          </p>
        ) : null}
        <Heading
          id={titleId}
          className="text-[2rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance break-words sm:text-[2.75rem]"
        >
          {title}
        </Heading>
      </div>
      {description ? (
        <div className="self-start px-6 pt-3 text-base text-pretty text-white/90 [grid-area:body] sm:px-10 sm:text-lg">
          {description}
        </div>
      ) : null}
      {action ? (
        <div className="px-6 pt-5 pb-6 [grid-area:act] sm:px-10 sm:pt-6 sm:pb-10">{action}</div>
      ) : (
        <div className="pb-6 [grid-area:act] sm:pb-10" />
      )}
      {beltinho ? (
        <div
          className={cn(
            "flex items-start justify-end pt-3 pr-3 [grid-area:art] sm:items-end sm:pt-4 sm:pr-6",
            mobileBeltinho === "hidden" && "max-sm:hidden",
          )}
        >
          <Beltinho
            pose={beltinho.pose}
            alt={beltinho.alt}
            decorative={beltinho.decorative}
            priority
            className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 [--beltinho-size:6.5rem] motion-safe:duration-500 motion-safe:ease-(--ease-brand) sm:[--beltinho-size:13rem] lg:[--beltinho-size:15rem]"
          />
        </div>
      ) : null}
    </section>
  );
}
