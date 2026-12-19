import { cn } from "@/lib/utils";

// Anel do "recebido sobre previsto" do resumo do mês (design v2, referência ref-v2-02). Só números
// do banco (RPC finance_summary): o anel tem três trechos que somam o previsto: recebido (verde),
// a receber ainda no prazo (azul) e vencido (vermelho). O texto do meio é o percentual recebido.
// É uma imagem com nome: quem não vê o anel lê o mesmo número na lista ao lado.

const SIZE = 160;
const STROKE = 16;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export type RingSegment = { key: string; cents: number; className: string };

/**
 * Divide o anel pelos valores (em centavos) na ordem dada. Valores negativos contam como zero; a
 * soma vale o total (o previsto), e o que faltar fica com o fundo do anel.
 */
export function ringArcs(segments: RingSegment[], totalCents: number) {
  const total = Math.max(0, totalCents);
  let offset = 0;
  return segments.map((segment) => {
    const share = total > 0 ? Math.min(Math.max(0, segment.cents) / total, 1 - offset) : 0;
    const arc = { ...segment, length: share * CIRCUMFERENCE, start: offset * CIRCUMFERENCE };
    offset += share;
    return arc;
  });
}

export function ReceivedRing({
  label,
  percent,
  segments,
  totalCents,
  className,
}: {
  /** Nome da imagem ("25,9% do previsto de dezembro de 2026 já recebido"). */
  label: string;
  /** Texto grande do meio ("25,9%"). */
  percent: string;
  segments: RingSegment[];
  totalCents: number;
  className?: string;
}) {
  const arcs = ringArcs(segments, totalCents);
  return (
    <div className={cn("relative grid size-40 shrink-0 place-items-center", className)}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="absolute inset-0 size-full -rotate-90"
      >
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-muted"
        />
        {arcs.map((arc) =>
          arc.length > 0 ? (
            <circle
              key={arc.key}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeDasharray={`${arc.length} ${CIRCUMFERENCE - arc.length}`}
              strokeDashoffset={-arc.start}
              className={arc.className}
            />
          ) : null,
        )}
      </svg>
      <div aria-hidden className="grid place-items-center text-center">
        <span className="text-[1.75rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
          {percent}
        </span>
        <span className="text-muted-foreground mt-1 text-sm">recebido</span>
      </div>
    </div>
  );
}
