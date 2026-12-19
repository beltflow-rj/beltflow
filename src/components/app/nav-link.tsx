"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Link do menu da academia (44 px de altura: área de toque). Marca a seção atual com
 * aria-current e com fundo e peso de fonte (não só cor). `exact` serve para o "Início", que é o
 * prefixo de todas as rotas.
 */
export function NavLink({
  href,
  exact = false,
  children,
}: {
  href: string;
  exact?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Button
      asChild
      variant="ghost"
      className={cn("h-11", active && "bg-muted text-foreground font-semibold")}
    >
      <Link href={href} aria-current={active ? "page" : undefined}>
        {children}
      </Link>
    </Button>
  );
}
