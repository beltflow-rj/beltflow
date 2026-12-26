"use client";

import { useEffect } from "react";

/** A página está aberta pelo ícone, e não numa aba do navegador? */
export function isInstalledApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Liga a tela "Sem internet" (public/sw.js) quando a página está aberta pelo ícone. Quem nunca instalou não a tem. No
 * Android e no computador, ela passa a valer também nas abas do mesmo navegador (A14). Não guarda página nem dado no
 * aparelho. Falhou, o aplicativo funciona do mesmo jeito, sem essa tela.
 */
export function InstalledApp() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !isInstalledApp()) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {});
  }, []);
  return null;
}
