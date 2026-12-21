"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { type ReactNode, useId, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const noop = () => () => {};

/**
 * Os filtros da Plataforma → Mensagens (Sprint 10a, UX-B7): no celular ficam recolhidos em
 * "Filtrar mensagens" (abertos quando já há filtro), para a primeira mensagem aparecer logo; a
 * partir de 640 px ficam sempre à vista. Sem JavaScript, ficam à vista também no celular.
 */
export function FiltersDisclosure({
  defaultOpen,
  children,
}: {
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  // Só recolhe depois de o JavaScript chegar: sem ele, o botão não abriria nada.
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <div className="grid gap-3">
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn("bg-card h-11 w-fit rounded-full px-5 sm:hidden", !hydrated && "hidden")}
      >
        <SlidersHorizontal aria-hidden />
        Filtrar mensagens
        <ChevronDown
          className={cn("transition-transform duration-150", open && "rotate-180")}
          aria-hidden
        />
      </Button>
      <div id={id} className={cn(hydrated && !open ? "hidden sm:block" : "block")}>
        {children}
      </div>
    </div>
  );
}
