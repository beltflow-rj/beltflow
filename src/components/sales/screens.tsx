import Image from "next/image";

import { cn } from "@/lib/utils";

// Telas de verdade do app, com a Academia Demo (dados fictícios). Quem gera: docs/sprints/sprint-21/capture-site.mjs.

const SCREENS = {
  graduation: {
    src: "/brand/telas/graduacoes.webp",
    width: 1600,
    height: 1000,
    alt: "Tela Graduações no computador: 12 alunos para avaliar, o botão Ver quem está pronto e a contagem de alunos por faixa.",
  },
  roll: {
    src: "/brand/telas/chamada.webp",
    width: 780,
    height: 1480,
    alt: "Tela da chamada no celular: quantos vieram e faltaram e a lista da turma, com os botões Presente, Falta e Justificada em cada aluno.",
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

/** A tela com contorno fino, que a separa do fundo nas três versões visuais. */
export function Screen({
  name,
  sizes,
  first = false,
  className,
}: {
  name: ScreenName;
  sizes: string;
  /** À vista ao abrir a página: carrega na hora. */
  first?: boolean;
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
      loading={first ? "eager" : "lazy"}
      className={cn(
        "border-highlight-border shadow-raised h-auto w-full rounded-[1.25rem] border bg-white",
        className,
      )}
    />
  );
}
