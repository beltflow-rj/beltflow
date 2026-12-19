"use client";

import { useEffect, useSyncExternalStore } from "react";

import { rollStore } from "@/components/classes/roll-store";

const nothingUnsaved = () => false;

/**
 * Fechar a aba perde a memória das chamadas (roll-store.ts), e recarregar perde parte dela (as
 * recusas do banco; as marcações sem confirmação ficam guardadas na aba e saem de novo quando a
 * chamada abre): enquanto alguma chamada da aba tem marcação a caminho ou que falhou, o navegador
 * pergunta antes, em QUALQUER página
 * (layout raiz), e não só nas da academia: fora dela (conta, plataforma, início geral, login
 * depois de a sessão cair) o aviso não aparece, e a falha se perderia em silêncio. Sem nada a
 * perder, não registra nada (o beforeunload tira a página do cache de voltar/avançar de alguns
 * navegadores).
 */
export function UnsavedRollsGuard() {
  const unsaved = useSyncExternalStore(rollStore.subscribe, rollStore.hasUnsaved, nothingUnsaved);

  useEffect(() => {
    if (!unsaved) return;
    const warnUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Navegadores antigos só pedem confirmação com returnValue preenchido.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnUnload);
    return () => window.removeEventListener("beforeunload", warnUnload);
  }, [unsaved]);

  return null;
}
