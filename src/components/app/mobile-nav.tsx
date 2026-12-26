"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";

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
  // O gesto de voltar do iPhone troca a página por baixo da folha: ela fecha quando o caminho muda e,
  // se só muda o filtro ou o mês (?status=, ?month=), pelo popstate, no efeito abaixo.
  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState(pathname);
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }
  const panel = useRef<HTMLDivElement>(null);
  // Fecha a folha ao tocar num link dela, siga a navegação ou não. Escuta na captura da janela,
  // como a pergunta de "marcação não salva" (unsaved-rolls-notice), que para a propagação quando a
  // pessoa decide ficar: assim a folha fecha também nesse caso, e a chamada volta à vista.
  // Formulários, como o "Sair", seguem o fluxo deles.
  useEffect(() => {
    if (!open) return;
    const closeOnLink = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("a[href]") && panel.current?.contains(target)) setOpen(false);
    };
    const close = () => setOpen(false);
    window.addEventListener("click", closeOnLink, true);
    window.addEventListener("popstate", close);
    return () => {
      window.removeEventListener("click", closeOnLink, true);
      window.removeEventListener("popstate", close);
    };
  }, [open]);
  return (
    <header className="bg-sidebar/95 border-border/70 sticky top-0 z-30 flex h-16 items-center gap-2 border-b px-2 backdrop-blur-md sm:px-4 lg:hidden print:hidden">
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
          <div ref={panel} className="min-h-full">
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
