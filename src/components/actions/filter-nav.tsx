"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * A faixa de pílulas do filtro das Ações. No celular ela rola para o lado e, ao abrir, traz a
 * pílula selecionada para a vista (sem mexer na rolagem da página); a partir de `lg`, as pílulas
 * quebram linha. O respiro em cima e embaixo é do contorno das pílulas: a faixa que rola corta o que passa dela.
 */
export function FilterNav({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    const left = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
    nav.scrollLeft = Math.max(0, left);
  });
  return (
    <nav
      ref={ref}
      aria-label={label}
      className="relative -mx-1 -mt-1 flex gap-2 overflow-x-auto p-1 lg:flex-wrap lg:overflow-visible"
    >
      {children}
    </nav>
  );
}
