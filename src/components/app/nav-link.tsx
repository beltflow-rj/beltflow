"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Item da barra lateral (design v2): 44 px de altura (área de toque), ícone e rótulo. O item da
 * seção atual vira uma pílula azul bem clara com contorno fino, texto e ícone em azul tatame e um
 * traço vertical curto à esquerda; é marcado também com aria-current e peso de fonte (não só cor). `exact` serve para a "Visão geral", que é o prefixo de todas as rotas; `except`,
 * para a sub-rota que tem item próprio (um item ativo por vez).
 */
export function NavLink({
  href,
  exact = false,
  except = [],
  icon,
  badge,
  children,
}: {
  href: string;
  exact?: boolean;
  /** Sub-rotas que têm item próprio no menu (Certificados dentro de Graduações). */
  except?: readonly string[];
  /** Ícone Lucide já renderizado (decorativo). */
  icon?: ReactNode;
  /** Contador à direita ("5", "99+"), com o texto completo para o leitor de tela. */
  badge?: { text: string; label: string } | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const within = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const active = exact ? pathname === href : within(href) && !except.some(within);
  // Com contador, o nome acessível vem inteiro do aria-label ("Ações, 3 avisos em aberto"): o
  // rótulo e o contador são itens do flex (viram blocos), e o navegador põe um espaço entre eles
  // no nome calculado pelo conteúdo ("Ações , 3 ..."). O contador visível fica fora da árvore.
  const accessibleName =
    badge && typeof children === "string" ? `${children}, ${badge.label}` : undefined;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={accessibleName}
      className={cn(
        "focus-visible:ring-ring/50 relative flex min-h-11 items-center gap-3 rounded-2xl px-3.5 text-[0.9375rem] transition-colors duration-150 ease-(--ease-brand) outline-none focus-visible:ring-3 [&_svg]:size-5 [&_svg]:shrink-0",
        active
          ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold ring-1 ring-inset before:absolute before:top-1/2 before:left-1.5 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-current before:content-['']"
          : "text-muted-foreground hover:bg-muted hover:text-foreground font-medium",
      )}
    >
      {icon}
      <span className="min-w-0 truncate">{children}</span>
      {badge ? (
        <span className="bg-muted text-foreground ring-border ml-auto grid min-w-6 place-items-center rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset">
          <span aria-hidden>{badge.text}</span>
          {accessibleName ? null : <span className="sr-only">, {badge.label}</span>}
        </span>
      ) : null}
    </Link>
  );
}
