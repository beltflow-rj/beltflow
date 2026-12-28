import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId } from "react";

import { Beltinho, type BeltinhoPose } from "@/components/app/beltinho";
import { RollLinkLabel } from "@/components/classes/roll-link-label";
import { cn } from "@/lib/utils";

// Cartão de destaque do design v2 (docs/design/DESIGN_V2.md): um por tela, no topo. Claro e limpo
// (pedido do fundador, 19/12/2026): degradê do branco a um azul bem claro, contorno fino e linhas
// finíssimas na diagonal, como a trama do tatame. Rótulo pequeno em caixa-alta em azul tatame
// (escolha do fundador), título grande em tinta, uma frase em cinza, um botão azul-marinho em pílula
// com a seta e o Beltinho à direita. Contraste (testado em tests/unit/design-v2-contrast.test.ts):
// tinta 15,4:1, cinza 6,4:1 e rótulo 9,6:1 no ponto mais escuro do degradê (4,6:1 no laranja). O tom laranja ("Chamada
// em dia", ref-v2-05) segue a mesma lógica, do branco a um laranja bem claro, com o rótulo no
// laranja escuro de texto (--action-ink).

/** Fundo de cada tom: o degradê claro, um brilho atrás do Beltinho e o contorno fino. */
const TONE_BACKGROUND = {
  navy: "border-highlight-border bg-[radial-gradient(70%_90%_at_88%_12%,rgb(143_179_238/0.22),transparent_62%),linear-gradient(135deg,var(--highlight)_0%,var(--highlight)_35%,var(--highlight-tint)_100%)] before:bg-[repeating-linear-gradient(115deg,transparent_0_46px,var(--highlight-line)_46px_47px)]",
  orange:
    "border-highlight-warm-border bg-[radial-gradient(70%_90%_at_88%_12%,rgb(255_170_125/0.2),transparent_62%),linear-gradient(135deg,var(--highlight)_0%,var(--highlight)_35%,var(--highlight-warm)_100%)] before:bg-[repeating-linear-gradient(115deg,transparent_0_46px,var(--highlight-warm-line)_46px_47px)]",
} as const;

/** Cor do rótulo em caixa-alta de cada tom. */
const TONE_EYEBROW = { navy: "text-brand", orange: "text-action-ink" } as const;

/** Respiro, título e Beltinho de cada tamanho. `compact` é para colunas estreitas. */
const SIZE = {
  default: {
    head: "px-6 pt-6 sm:gap-3 sm:px-10 sm:pt-10",
    title: "text-[2rem] sm:text-[2.75rem]",
    body: "px-6 sm:px-10 sm:text-lg",
    action: "px-6 pt-5 pb-6 sm:px-10 sm:pt-6 sm:pb-10",
    end: "pb-6 sm:pb-10",
    art: "sm:pt-4 sm:pr-6",
    beltinho: "[--beltinho-size:6.5rem] sm:[--beltinho-size:13rem] lg:[--beltinho-size:15rem]",
  },
  compact: {
    head: "px-6 pt-6 sm:px-8 sm:pt-8",
    title: "text-[2rem]",
    body: "px-6 sm:px-8",
    action: "px-6 pt-5 pb-6 sm:px-8 sm:pb-8",
    end: "pb-6 sm:pb-8",
    art: "sm:pt-3 sm:pr-4",
    beltinho: "[--beltinho-size:6.5rem] sm:[--beltinho-size:8.5rem]",
  },
} as const;

/** `brief` no celular: rótulo e saudação numa linha cada, sem o Beltinho, para o botão caber na primeira tela. */
const BRIEF = {
  // Em 320 px cabem 246 px, e "segunda-feira, 28 de novembro", a data mais larga, media 248 e quebrava. Assim mede 215:
  // a folga é para os sistemas que arredondam a largura de cada letra para cima.
  eyebrow: "max-sm:text-xs max-sm:leading-5 max-sm:tracking-[0.04em]",
  head: "max-sm:px-5 max-sm:pt-5 max-sm:gap-1",
  title: "max-sm:text-[1.375rem]",
  body: "max-sm:px-5 max-sm:pt-2",
  action: "max-sm:px-5 max-sm:pt-4 max-sm:pb-5",
} as const;

/**
 * Classe do botão azul-marinho em pílula do cartão de destaque, para quando a ação é um formulário
 * (um SubmitButton) e não um link. Branco sobre o azul tatame, 11,3:1; no hover, o azul mais fundo.
 * A seta vai dentro de um círculo próprio (ver HighlightArrow).
 */
export const highlightButtonClass =
  "group/highlight-action h-12 gap-3 rounded-full border-0 bg-brand pr-1.5 pl-5 text-base font-bold text-primary-foreground shadow-[0_10px_22px_-14px_rgb(15_37_72/0.7)] transition-[transform,background-color] duration-150 ease-(--ease-brand) hover:bg-navy-deep active:scale-[0.97] active:not-aria-[haspopup]:translate-y-0 focus-visible:ring-ring/50 disabled:opacity-80 dark:hover:bg-brand/85";

/** Seta do botão do cartão de destaque, num círculo mais claro que anda um pouco no hover. */
export function HighlightArrow() {
  return (
    <span
      aria-hidden
      className="grid size-9 place-items-center rounded-full bg-white/15 transition-transform duration-150 ease-(--ease-brand) group-hover/highlight-action:translate-x-0.5"
    >
      <ArrowRight className="size-[1.125rem]" />
    </span>
  );
}

/**
 * Ação do cartão de destaque como link: pílula azul com a seta. Para um ponto da mesma tela ("#..."), o <a> do
 * navegador: o Link do Next rola até lá e deixa o teclado para trás.
 */
export function HighlightLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const Tag = href.startsWith("#") ? "a" : Link;
  return (
    <Tag
      href={href}
      className={cn(
        "inline-flex items-center whitespace-nowrap outline-none focus-visible:ring-3",
        highlightButtonClass,
        className,
      )}
    >
      {/* O da Visão geral vem pronto (home-highlight.ts), sem saber da suspensão. */}
      {children === "Continuar chamada" ? <RollLinkLabel>{children}</RollLinkLabel> : children}
      <HighlightArrow />
    </Tag>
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
  tone = "navy",
  size = "default",
  brief = false,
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
  /** Azul (padrão) ou laranja, para a conquista do momento ("Chamada em dia"). */
  tone?: "navy" | "orange";
  /** `compact`: respiro, título e Beltinho menores, para colunas estreitas. */
  size?: "default" | "compact";
  /** Hora da aula: no celular, o cartão encurta (BRIEF). No computador, nada muda. */
  brief?: boolean;
  className?: string;
}) {
  const titleId = useId();
  const sz = SIZE[size];
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section
      aria-labelledby={titleId}
      data-slot="highlight-card"
      data-tone={tone}
      data-size={size}
      className={cn(
        "shadow-card text-foreground relative isolate grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr_auto] overflow-hidden rounded-(--radius-card) border [grid-template-areas:'head_art''body_body''act_act'] sm:[grid-template-areas:'head_art''body_art''act_art']",
        // Degradê claro do tom, com um brilho atrás do Beltinho e linhas finas na diagonal, como a
        // trama do tatame (só decoração, sem conteúdo).
        "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:content-['']",
        TONE_BACKGROUND[tone],
        className,
      )}
    >
      <div
        className={cn("grid content-start gap-2 [grid-area:head]", sz.head, brief && BRIEF.head)}
      >
        {eyebrow ? (
          <p
            className={cn(
              "text-[0.8125rem] leading-5 font-bold tracking-[0.08em] uppercase",
              TONE_EYEBROW[tone],
              brief && BRIEF.eyebrow,
            )}
          >
            {eyebrow}
          </p>
        ) : null}
        <Heading
          id={titleId}
          // O tamanho vem antes da entrelinha: no cn, um tamanho depois apagaria o leading.
          className={cn(
            sz.title,
            brief && BRIEF.title,
            "leading-[1.05] font-extrabold tracking-[-0.03em] text-balance break-words",
          )}
        >
          {title}
        </Heading>
      </div>
      {description ? (
        <div
          className={cn(
            "text-muted-foreground self-start pt-3 text-base text-pretty [grid-area:body]",
            sz.body,
            brief && BRIEF.body,
          )}
        >
          {description}
        </div>
      ) : null}
      {action ? (
        <div className={cn("[grid-area:act]", sz.action, brief && BRIEF.action)}>{action}</div>
      ) : (
        <div className={cn("[grid-area:act]", sz.end)} />
      )}
      {beltinho ? (
        <div
          className={cn(
            "flex items-start justify-end pt-3 pr-3 [grid-area:art] sm:items-end",
            sz.art,
            (brief || mobileBeltinho === "hidden") && "max-sm:hidden",
          )}
        >
          <Beltinho
            pose={beltinho.pose}
            alt={beltinho.alt}
            decorative={beltinho.decorative}
            // O destaque estreito da chamada fica, no celular, depois da lista inteira de alunos: com
            // preload, a imagem dele disputaria a rede com a lista.
            priority={!brief && size !== "compact" && mobileBeltinho !== "hidden"}
            className={cn(
              "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:duration-500 motion-safe:ease-(--ease-brand)",
              sz.beltinho,
            )}
          />
        </div>
      ) : null}
    </section>
  );
}
