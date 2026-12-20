import { BELTS, type BeltColor } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// A faixa desenhada do BeltFlow, uma só em todas as telas (design v2, ref-v2-01): o corpo na cor da
// faixa, a tarja do meio nas faixas infantis de duas cores (cinza e branca, amarela e preta…), a
// ponteira preta (vermelha na faixa preta) com uma tarja branca por grau, e os blocos alternados da
// coral. Sempre com contorno na cor do texto (manual da marca: as cores de faixa somem sobre fundo
// escuro) e sempre com o nome da faixa e o grau escritos ao lado: o desenho é decorativo.

/** Grau escrito: "2º grau"; sem grau, nada. */
export function degreeText(degree: number | null | undefined): string | null {
  return degree ? `${degree}º grau` : null;
}

/** "Azul, 2º grau": o texto da faixa em todas as telas (os E2E procuram por ele). */
export function beltLabel(belt: BeltColor, degree?: number | null): string {
  const name = BELTS.find((b) => b.value === belt)?.label ?? belt;
  const grau = degreeText(degree);
  return grau ? `${name}, ${grau}` : name;
}

// Geometria em unidades do viewBox (72 × 20). O contorno não escala (vector-effect), então fica com
// 1,5 px em qualquer tamanho.
const W = 72;
const H = 20;
const TIP_X = 44;
const TIP_W = 20;

const SIZES = {
  /** Nas listas e fichas, ao lado do texto de 14 px. */
  sm: "h-3.5 w-[3.15rem]",
  /** Onde a faixa é o assunto (graduações, regras, certificados). */
  md: "h-5 w-[4.5rem]",
} as const;

/** Até 6 tarjas de grau, centradas na ponteira. */
function degreeStripes(count: number) {
  const n = Math.min(Math.max(count, 0), 6);
  if (!n) return null;
  const width = 1.8;
  const gap = 1;
  const total = n * width + (n - 1) * gap;
  const start = TIP_X + (TIP_W - total) / 2;
  return Array.from({ length: n }, (_, i) => (
    <rect key={i} x={start + i * (width + gap)} y={1.5} width={width} height={H - 3} fill="#fff" />
  ));
}

export function BeltGraphic({
  belt,
  degree,
  size = "md",
  className,
}: {
  belt: BeltColor;
  degree?: number | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const info = BELTS.find((b) => b.value === belt);
  const [main, second] = info?.colors ?? ["#ffffff"];
  // Coral e vermelha: sem ponteira de graus (no tatame também não). A coral alterna blocos.
  const redFamily = belt === "red" || belt.startsWith("red_");
  const coral = redFamily && second;
  return (
    <svg
      aria-hidden
      focusable="false"
      data-slot="belt-graphic"
      viewBox={`0 0 ${W} ${H}`}
      className={cn(
        "text-foreground inline-block shrink-0 overflow-visible",
        SIZES[size],
        className,
      )}
    >
      <rect x={0.75} y={0.75} width={W - 1.5} height={H - 1.5} rx={3.5} fill={main} />
      {coral ? (
        [8, 24, 40, 56].map((x) => (
          <rect key={x} x={x} y={0.75} width={8} height={H - 1.5} fill={second} />
        ))
      ) : second ? (
        // Faixa infantil de duas cores: a tarja corre no meio, de ponta a ponta.
        <rect x={1.5} y={H / 2 - 2.5} width={W - 3} height={5} fill={second} />
      ) : null}
      {redFamily ? null : (
        <>
          <rect
            x={TIP_X}
            y={0.75}
            width={TIP_W}
            height={H - 1.5}
            fill={belt === "black" ? "#C1121F" : "#111111"}
          />
          {degreeStripes(degree ?? 0)}
        </>
      )}
      <rect
        x={0.75}
        y={0.75}
        width={W - 1.5}
        height={H - 1.5}
        rx={3.5}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Faixa como informação nas listas e fichas: o desenho pequeno e o texto ("Azul, 2º grau").
 * `compact` deixa só o desenho à vista (o texto fica para o leitor de tela).
 */
export function BeltChip({
  belt,
  degree,
  className,
  compact = false,
}: {
  belt: BeltColor | null;
  degree?: number | null;
  className?: string;
  compact?: boolean;
}) {
  if (!belt)
    return (
      <span className={cn("text-muted-foreground text-sm", className)}>Faixa não informada</span>
    );
  const label = beltLabel(belt, degree);
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", className)}>
      <BeltGraphic belt={belt} degree={degree} size="sm" />
      {compact ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </span>
  );
}

/**
 * Faixa em destaque: o desenho maior com o nome e o grau em negrito ao lado, no mesmo texto do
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
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-3", className)}>
      <BeltGraphic belt={belt} degree={degree} />
      <span className="grid min-w-0 text-sm leading-snug">
        <span className="font-semibold break-words">{beltLabel(belt, degree)}</span>
        {note ? <span className="text-muted-foreground"> {note}</span> : null}
      </span>
    </span>
  );
}
