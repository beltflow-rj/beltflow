"use client";

import { type RefObject, useEffect } from "react";

import { leavingTo } from "@/components/classes/leave-guard";

/**
 * Sair perde o que não foi salvo: com `active`, a tela pergunta antes, na aba e nos links do app. `done`: o servidor já
 * mandou a tela para outro lugar, e não há mais o que perguntar.
 */
export function useLeaveQuestion(active: boolean, question: string, done?: RefObject<boolean>) {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!done?.current) event.preventDefault();
    };
    // Os links do app não passam pelo beforeunload. Captura na janela: roda antes do <Link> do Next.
    const guardLinks = (event: MouseEvent) => {
      if (done?.current || !leavingTo(event) || window.confirm(question)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", guardLinks, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", guardLinks, true);
    };
  }, [active, question, done]);
}
