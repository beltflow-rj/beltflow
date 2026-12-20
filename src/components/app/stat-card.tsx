import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Indicador do design v2 (docs/design/DESIGN_V2.md): ícone num quadradinho colorido, rótulo,
// número grande e uma linha de apoio. Números só de verdade: sem histórico no banco, o cartão
// mostra o número sem tendência (nada de "+12 no mês" inventado). É um Card (data-slot="card"),
// com o rótulo como título (h3 por padrão).

export type StatTone = "navy" | "green" | "orange" | "amber" | "purple";

/** Fundo suave e cor do ícone de cada tom (ícone é gráfico: 3:1 basta; todos passam de 4:1). */
const TONES: Record<StatTone, string> = {
  navy: "bg-brand-soft text-brand",
  green: "bg-success-soft text-success",
  orange: "bg-action-soft text-action-ink",
  amber: "bg-warning-soft text-warning",
  purple: "bg-[#efe9f8] text-belt-purple dark:bg-[#2a2140] dark:text-[#c4a9f0]",
};

/** Quadradinho colorido com o ícone (decorativo: o rótulo diz o que é). */
export function StatIcon({ tone = "navy", children }: { tone?: StatTone; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-2xl [&_svg]:size-[1.375rem]",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

export function StatCard({
  title,
  icon,
  tone = "navy",
  value,
  valueLabel,
  unit,
  support,
  description,
  children,
  actions,
  headingLevel = 3,
  className,
}: {
  /** Rótulo do indicador; é o título do cartão. */
  title: string;
  /** Ícone Lucide (vai no quadradinho, decorativo). */
  icon: ReactNode;
  tone?: StatTone;
  /** O número grande. Sem número (ex.: sem dados no período), omita e use `support`. */
  value?: ReactNode;
  /** Nome do número quando ele não é o próprio rótulo ("Recebido" num cartão "Mensalidades"):
   *  vira uma lista de definição (dt/dd). */
  valueLabel?: string;
  /** Complemento na mesma linha do número ("alunos ativos hoje"). */
  unit?: ReactNode;
  /** Linha de apoio embaixo do número. */
  support?: ReactNode;
  /** Fonte e período, pequeno, embaixo do rótulo. */
  description?: ReactNode;
  /** Detalhes (linhas extras, listas). */
  children?: ReactNode;
  /** Links para a tela de origem. */
  actions?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const number =
    value === undefined || value === null ? null : (
      <>
        <span className="text-[2rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
          {value}
        </span>
        {unit ? (
          <>
            {" "}
            <span className="text-muted-foreground text-sm font-medium">{unit}</span>
          </>
        ) : null}
      </>
    );
  return (
    <Card className={cn("min-w-0 gap-4 px-5 sm:px-6", className)}>
      <div className="flex min-w-0 items-start gap-3">
        <StatIcon tone={tone}>{icon}</StatIcon>
        <div className="grid min-w-0 gap-0.5 pt-0.5">
          <Heading className="text-base leading-6 font-bold tracking-[-0.01em]">{title}</Heading>
          {description ? (
            <p className="text-muted-foreground text-[0.8125rem] leading-5">{description}</p>
          ) : null}
        </div>
      </div>
      {number ? (
        valueLabel ? (
          <dl className="grid gap-1">
            <div className="grid gap-1">
              <dt className="text-muted-foreground text-sm font-medium">{valueLabel}</dt>
              <dd className="break-words">{number}</dd>
            </div>
          </dl>
        ) : (
          <p className="break-words">{number}</p>
        )
      ) : null}
      {support ? <div className="text-muted-foreground -mt-1 text-sm">{support}</div> : null}
      {children}
      {actions ? <div className="mt-auto flex flex-wrap gap-2 pt-1">{actions}</div> : null}
    </Card>
  );
}
