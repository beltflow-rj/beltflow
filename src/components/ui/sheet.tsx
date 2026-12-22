"use client";

import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

// Folha lateral (Sheet do shadcn/ui sobre o Dialog do Radix): foco preso dentro dela, Esc fecha,
// o resto da página fica inerte para leitor de tela, e o foco volta ao botão que abriu. A entrada
// desliza 220 ms com a curva da marca; prefers-reduced-motion zera a duração (globals.css).

/** O CloseWatcher do navegador (Chrome e Edge), que os tipos do TypeScript instalado não trazem. */
type CloseWatcherLike = EventTarget & { destroy: () => void };
type CloseWatcherWindow = Window & { CloseWatcher?: new () => CloseWatcherLike };

/**
 * No Android, o gesto (ou o botão) de voltar fecha a folha aberta em vez de trocar a página por
 * baixo dela. O Esc continua com o Radix, que trata a tecla antes. O iPhone não tem CloseWatcher:
 * lá, quem mora no layout fecha a folha quando o endereço muda.
 */
function useCloseOnBack(close: React.RefObject<HTMLButtonElement | null>) {
  React.useEffect(() => {
    const Watcher = (window as CloseWatcherWindow).CloseWatcher;
    if (!Watcher) return;
    const watcher = new Watcher();
    watcher.addEventListener("close", () => close.current?.click());
    return () => watcher.destroy();
  }, [close]);
}

function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger(props: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-[rgb(14_23_38/0.45)] duration-200",
        className,
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "left",
  closeLabel = "Fechar",
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "left" | "right";
  /** Nome acessível do botão de fechar (o X do canto). */
  closeLabel?: string;
}) {
  const closeRef = React.useRef<HTMLButtonElement>(null);
  return (
    <SheetPrimitive.Portal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "bg-sidebar text-sidebar-foreground shadow-raised data-[state=open]:animate-in data-[state=closed]:animate-out fixed inset-y-0 z-50 flex w-[min(20rem,calc(100vw-3rem))] flex-col ease-(--ease-brand) data-[state=closed]:duration-150 data-[state=open]:duration-220",
          side === "left"
            ? "data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left left-0 rounded-r-[1.75rem]"
            : "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right right-0 rounded-l-[1.75rem]",
          className,
        )}
        {...props}
      >
        {children}
        <CloseOnBack target={closeRef} />
        <SheetPrimitive.Close
          ref={closeRef}
          className="text-muted-foreground hover:bg-muted hover:text-foreground absolute top-3 right-3 grid size-11 place-items-center rounded-full transition-colors duration-150"
          aria-label={closeLabel}
        >
          <XIcon className="size-5" aria-hidden />
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

/** Vive dentro do conteúdo, que só existe com a folha aberta: o vigia nasce e morre com ela. */
function CloseOnBack({ target }: { target: React.RefObject<HTMLButtonElement | null> }) {
  useCloseOnBack(target);
  return null;
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-heading text-foreground font-bold", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger };
