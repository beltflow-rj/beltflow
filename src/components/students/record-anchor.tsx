"use client";

import { useEffect } from "react";

/** Só a primeira ficha que a aba abriu: dali em diante, quem leva à seção é o Next. */
let opened = false;

/**
 * Abre a ficha na seção do endereço ("#mensalidades"). O navegador só procura a seção até a página terminar de
 * carregar, e a ficha do dono, que tem mais a buscar, aparece pouco depois disso: ele desistia, e a ficha ficava no
 * topo. Este componente vem junto com a ficha, então, quando ele monta, a seção já existe. Quem já rolou, recarregou ou
 * voltou fica onde está.
 */
export function RecordAnchor() {
  useEffect(() => {
    if (opened) return;
    opened = true;
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (entry?.type !== "navigate" || window.scrollY > 0) return;
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);
  return null;
}
