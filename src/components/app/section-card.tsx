import type { ReactNode } from "react";

import { StatIcon, type StatTone } from "@/components/app/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Seção em cartão do design v2: no cabeçalho, o quadradinho do ícone (StatIcon), o título e a
 * descrição; embaixo, o conteúdo. É o padrão das seções da ficha do aluno e dos formulários em
 * página própria. `id` vira âncora (o scroll-mt deixa o título à vista ao pular); `roomy` dá o
 * respiro maior dos formulários de página inteira.
 */
export function SectionCard({
  id,
  title,
  icon,
  tone = "navy",
  description,
  action,
  headingLevel = 2,
  roomy = false,
  className,
  contentClassName,
  children,
}: {
  id?: string;
  title: ReactNode;
  /** Ícone Lucide (vai no quadradinho, decorativo). */
  icon: ReactNode;
  tone?: StatTone;
  description?: ReactNode;
  /** Algo à direita do título (um link, um número). */
  action?: ReactNode;
  headingLevel?: 2 | 3;
  roomy?: boolean;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <Card
      id={id}
      data-slot="section-card"
      className={cn(
        "min-w-0 scroll-mt-6",
        roomy ? "sm:[--card-spacing:--spacing(8)]" : "sm:[--card-spacing:--spacing(6)]",
        className,
      )}
    >
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <StatIcon tone={tone}>{icon}</StatIcon>
          <div className="grid min-w-0 flex-1 basis-48 gap-0.5">
            <CardTitle>
              <Heading className="text-xl leading-tight font-extrabold tracking-[-0.02em] break-words">
                {title}
              </Heading>
            </CardTitle>
            {description ? <CardDescription>{description}</CardDescription> : null}
          </div>
          {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
        </div>
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}
