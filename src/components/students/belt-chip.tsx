import { BELTS, type BeltColor } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

/**
 * Faixa desenhada como informação (sistema de graduação da marca).
 * Sempre com contorno na cor do texto: as cores de faixa somem sobre fundo escuro.
 * Nunca depende só da cor: o nome da faixa e o grau vêm escritos ao lado.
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
  const info = BELTS.find((b) => b.value === belt);
  const [main, stripe] = info?.colors ?? ["#ffffff"];
  const label = `${info?.label ?? belt}${degree ? `, ${degree}º grau` : ""}`;
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", className)}>
      <span
        aria-hidden
        className="border-foreground relative inline-block h-3.5 w-9 shrink-0 overflow-hidden rounded-[3px] border-[1.5px]"
        style={{ background: main }}
      >
        {stripe ? (
          <span
            className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2"
            style={{ background: stripe }}
          />
        ) : null}
      </span>
      {compact ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </span>
  );
}
