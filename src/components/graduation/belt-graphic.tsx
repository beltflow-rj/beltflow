import { BELTS, type BeltColor } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Faixa desenhada maior, como nas referências do design v2 (ref-v2-01): o corpo na cor da faixa,
// a ponteira preta (vermelha na faixa preta) e uma tarja branca por grau. Sempre com contorno na
// cor do texto (manual da marca: as cores de faixa somem sobre fundo escuro) e sempre com o nome
// da faixa e o grau escritos ao lado: a imagem é decorativa.

/** Cor da ponteira: preta nas faixas, vermelha na preta (como a faixa de verdade). */
function tipColor(belt: BeltColor): string {
  return belt === "black" ? "#C1121F" : "#111111";
}

/** Grau escrito: "2º grau"; sem grau, nada. */
export function degreeText(degree: number | null | undefined): string | null {
  return degree ? `${degree}º grau` : null;
}

export function BeltGraphic({
  belt,
  degree,
  className,
}: {
  belt: BeltColor;
  degree?: number | null;
  className?: string;
}) {
  const info = BELTS.find((b) => b.value === belt);
  const [main, stripe] = info?.colors ?? ["#ffffff"];
  // Faixa coral e vermelha não têm ponteira de graus no tatame; aqui também não.
  const hasTip = !belt.startsWith("red");
  const stripes = Math.min(Math.max(degree ?? 0, 0), 6);
  return (
    <span
      aria-hidden
      className={cn(
        "border-foreground relative inline-flex h-5 w-20 shrink-0 overflow-hidden rounded-[4px] border-[1.5px]",
        className,
      )}
      style={{ background: main }}
    >
      {stripe ? (
        <span
          className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2"
          style={{ background: stripe }}
        />
      ) : null}
      {hasTip ? (
        <span
          className="absolute inset-y-0 right-2 flex w-7 items-stretch justify-center gap-[3px] px-[3px] py-0"
          style={{ background: tipColor(belt) }}
        >
          {Array.from({ length: stripes }, (_, i) => (
            <span key={i} className="w-[3px] bg-white" />
          ))}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Faixa desenhada com o nome e o grau escritos ao lado ("Azul, 2º grau"), no mesmo texto do
 * BeltChip; `note` vai numa segunda linha, mais apagada (ex.: "declarada").
 */
export function BeltInfo({
  belt,
  degree,
  note,
  className,
}: {
  belt: BeltColor;
  degree?: number | null;
  note?: string;
  className?: string;
}) {
  const label = BELTS.find((b) => b.value === belt)?.label ?? belt;
  const grau = degreeText(degree);
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-3", className)}>
      <BeltGraphic belt={belt} degree={degree} />
      <span className="grid min-w-0 text-sm leading-snug">
        <span className="font-semibold break-words">
          {label}
          {grau ? `, ${grau}` : null}
        </span>
        {note ? <span className="text-muted-foreground"> {note}</span> : null}
      </span>
    </span>
  );
}
