import { Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Cabeçalho de página do design v2: título grande em Manrope (40 px, 800; 32 px no celular), uma
 * descrição opcional e, à direita, a ação principal da tela (laranja, ver ActionLink). Uma ação
 * principal por tela, no máximo. O título é o h1 da página.
 */
export function PageHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** A ação principal (normalmente um ActionLink). */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="page-header"
      className={cn("flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}
    >
      <div className="grid min-w-0 gap-2">
        <h1 className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.5rem]">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground max-w-[65ch] text-base text-pretty">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex min-w-0 flex-wrap gap-3">{action}</div> : null}
    </div>
  );
}

/**
 * Link com cara de ação principal (laranja, pílula, texto grande em negrito: o contraste do branco
 * sobre #E45735 só passa como texto grande, ver globals.css). O ícone vem à direita; o padrão é
 * o "+", de criar algo novo. Some na academia somente leitura (suspensa ou encerrada).
 */
export function ActionLink({
  href,
  children,
  icon = <Plus aria-hidden />,
  className,
}: {
  href: string;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  // "#...": o <a> do navegador, que leva o teclado junto; o Link do Next só rola a tela.
  const Tag = href.startsWith("#") ? "a" : Link;
  // Academia suspensa ou encerrada (09a, UX-A2): a ação de criar some da tela.
  return (
    <WritableOnly>
      <Button asChild variant="action" className={className}>
        <Tag href={href}>
          {children}
          {icon}
        </Tag>
      </Button>
    </WritableOnly>
  );
}
