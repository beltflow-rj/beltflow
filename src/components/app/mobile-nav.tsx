"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { type MouseEvent, type ReactNode, useState } from "react";

import { Logo } from "@/components/brand/logo";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

/**
 * Cabeçalho compacto do celular e do tablet (abaixo de 1024 px): botão de menu, logotipo e o avatar
 * da conta. O menu abre a barra lateral numa folha (Radix Dialog: foco preso, Esc fecha, o foco
 * volta ao botão). Tocar num link da folha fecha a folha.
 */
export function MobileNav({
  accountName,
  accountInitials,
  children,
}: {
  accountName: string;
  accountInitials: string;
  /** O conteúdo da barra lateral. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Fecha a folha ao seguir um link dela (a navegação acontece por baixo). Formulários, como o
  // "Sair", seguem o fluxo deles.
  const closeOnLink = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("a[href]")) setOpen(false);
  };
  return (
    <header className="bg-sidebar/95 border-border/70 sticky top-0 z-30 flex h-16 items-center gap-2 border-b px-2 backdrop-blur-md sm:px-4 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          aria-label="Abrir menu"
          className="hover:bg-muted focus-visible:ring-ring/50 grid size-11 place-items-center rounded-full outline-none focus-visible:ring-3"
        >
          <Menu className="size-6" aria-hidden />
        </SheetTrigger>
        <SheetContent side="left" closeLabel="Fechar menu" className="overflow-y-auto">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Seções do app e a sua conta.</SheetDescription>
          {/* Clique de link dentro da folha (delegação: o conteúdo vem do servidor). */}
          <div onClickCapture={closeOnLink} className="min-h-full">
            {children}
          </div>
        </SheetContent>
      </Sheet>
      <Logo href="/app" height={24} className="min-h-11 px-1" />
      <Link
        href="/account"
        className="focus-visible:ring-ring/50 ml-auto grid size-11 place-items-center rounded-full outline-none focus-visible:ring-3"
      >
        <span
          aria-hidden
          className="bg-brand-soft text-brand grid size-9 place-items-center rounded-full text-[0.8125rem] font-bold"
        >
          {accountInitials}
        </span>
        <span className="sr-only">Minha conta: {accountName}</span>
      </Link>
    </header>
  );
}
