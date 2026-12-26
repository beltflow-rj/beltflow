import Image, { getImageProps } from "next/image";

import { cn } from "@/lib/utils";

// Telas de verdade do app, com a Academia Demo (dados fictícios). Quem gera: docs/sprints/sprint-21/capture-site.mjs.

const SCREENS = {
  roll: {
    src: "/brand/telas/chamada.webp",
    width: 780,
    height: 1480,
    alt: "Tela da chamada de uma turma infantil no celular: quantos vieram e faltaram e a lista da turma, com os botões Presente, Falta e Justificada em cada aluno.",
  },
  overdue: {
    src: "/brand/telas/atrasados.webp",
    width: 780,
    height: 1480,
    alt: "Tela Quem atrasou no celular: cada aluno com o mês, o valor que falta, há quantos dias venceu e os botões do WhatsApp e Receber.",
  },
  portal: {
    src: "/brand/telas/portal.webp",
    width: 780,
    height: 1480,
    alt: "Portal do aluno no celular, na parte Graduação: a faixa azul e a roxa, cada uma com a data e quem aprovou.",
  },
} as const;

export type ScreenName = keyof typeof SCREENS;

/** Contorno fino, que separa a tela do fundo nas três versões visuais. */
const frame =
  "border-highlight-border shadow-raised h-auto w-full rounded-[1.25rem] border bg-white";

/**
 * A tela do alto: Graduações, a do celular em tela pequena e a do computador nas outras. Num <picture>, o aparelho
 * baixa só a dele, na hora.
 */
export function HeroScreen() {
  const common = {
    alt: "Tela Graduações: 12 alunos para avaliar e o botão Ver quem está pronto.",
    loading: "eager",
  } as const;
  const desktop = getImageProps({
    ...common,
    src: "/brand/telas/graduacoes.webp",
    width: 1600,
    height: 1000,
    sizes: "(min-width: 1024px) 580px, 92vw",
  }).props;
  const phone = getImageProps({
    ...common,
    src: "/brand/telas/graduacoes-celular.webp",
    width: 780,
    height: 1180,
    sizes: "320px",
  }).props;
  return (
    <picture className="mx-auto block w-full max-w-80 sm:max-w-none">
      <source
        media="(min-width: 640px)"
        srcSet={desktop.srcSet}
        sizes={desktop.sizes}
        width={desktop.width}
        height={desktop.height}
      />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- vem do getImageProps, com o alt */}
      <img {...phone} className={frame} />
    </picture>
  );
}

/** Uma tela do app. */
export function Screen({
  name,
  sizes,
  className,
}: {
  name: ScreenName;
  sizes: string;
  className?: string;
}) {
  const { src, width, height, alt } = SCREENS[name];
  return (
    <Image
      src={src}
      width={width}
      height={height}
      alt={alt}
      sizes={sizes}
      className={cn(frame, className)}
    />
  );
}
