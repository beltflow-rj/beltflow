import Image from "next/image";
import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

// Beltinho, o mascote da BeltFlow (kit 1.0 em brand/mascot/beltinho/). As poses são os arquivos
// que existem de fato em public/brand/beltinho/ (beltinho-<pose>-320.webp e -640.webp, quadrados,
// com fundo transparente). Uso no app (docs/design/DESIGN_V2.md): uma vez por tela, no cartão de
// destaque, numa pose que conversa com a mensagem: faixa para graduação e início, oss ou piscada
// para dinheiro em dia e chamada concluída, guarda para chamar à ação, vitória para conquista,
// dúvida para estado vazio, tristeza para erro.

export const BELTINHO_POSES = [
  "beltinho",
  "costas",
  "duvida",
  "faixa",
  "foco",
  "frente",
  "guarda",
  "oss",
  "perfil-direita",
  "perfil-esquerda",
  "piscada",
  "surpresa",
  "tristeza",
  "vitoria",
] as const;

export type BeltinhoPose = (typeof BELTINHO_POSES)[number];

/** Texto alternativo padrão de cada pose (quando a imagem diz algo além do texto ao lado). */
export const BELTINHO_ALT: Record<BeltinhoPose, string> = {
  beltinho: "Beltinho, o mascote laranja da BeltFlow, de quimono e faixa preta",
  costas: "Beltinho de costas, mostrando a faixa preta amarrada",
  duvida: "Beltinho coçando a cabeça, em dúvida",
  faixa: "Beltinho segurando a faixa preta com as duas mãos, confiante",
  foco: "Beltinho concentrado, pronto para o treino",
  frente: "Beltinho de frente, de quimono e faixa preta",
  guarda: "Beltinho em posição de guarda, chamando para o treino",
  oss: "Beltinho fazendo sinal de positivo",
  "perfil-direita": "Beltinho de perfil, olhando para a direita",
  "perfil-esquerda": "Beltinho de perfil, olhando para a esquerda",
  piscada: "Beltinho piscando e fazendo sinal de positivo",
  surpresa: "Beltinho surpreso",
  tristeza: "Beltinho triste",
  vitoria: "Beltinho comemorando de braços erguidos",
};

/** Margem livre em volta do mascote: 8% da altura (manual do Beltinho, p. 8). */
export const BELTINHO_CLEAR_SPACE = 0.08;

/**
 * O Beltinho numa pose. `size` é o lado da caixa INTEIRA em px, já com a margem de 8% em volta: o
 * desenho ocupa 84% dela. Para um tamanho que muda com a tela, omita `size` e defina a variável
 * `--beltinho-size` por classe (ex.: "[--beltinho-size:7.5rem] sm:[--beltinho-size:15rem]").
 * Decorativo (`decorative`) quando o texto ao lado já diz tudo: alt vazio, e o leitor de tela
 * pula. Senão, o alt da pose (ou o `alt` passado).
 */
export function Beltinho({
  pose,
  size,
  decorative = false,
  alt,
  priority = false,
  small = false,
  className,
}: {
  pose: BeltinhoPose;
  size?: number;
  /** Sem `size`, quando a caixa nunca passa de 11rem: baixa o arquivo de 320 px, não o de 640. */
  small?: boolean;
  decorative?: boolean;
  alt?: string;
  priority?: boolean;
  className?: string;
}) {
  // Arquivo pela densidade: até 160 px de desenho, o de 320 px cobre telas 2x; sem tamanho fixo,
  // o de 640 px.
  const box = size ?? (small ? 160 : undefined);
  const art = box === undefined ? 512 : Math.round(box * (1 - 2 * BELTINHO_CLEAR_SPACE));
  const file = art <= 160 ? 320 : 640;
  return (
    <span
      data-slot="beltinho"
      className={cn(
        "inline-grid size-(--beltinho-size) shrink-0 place-items-center p-[calc(var(--beltinho-size)*0.08)] [--beltinho-size:10rem]",
        className,
      )}
      style={size === undefined ? undefined : ({ "--beltinho-size": `${size}px` } as CSSProperties)}
    >
      <Image
        src={`/brand/beltinho/beltinho-${pose}-${file}.webp`}
        width={art}
        height={art}
        alt={decorative ? "" : (alt ?? BELTINHO_ALT[pose])}
        // Os WebP já saem do kit no tamanho certo: sem reprocessar no servidor.
        unoptimized
        priority={priority}
        draggable={false}
        className="size-full object-contain select-none"
      />
    </span>
  );
}
