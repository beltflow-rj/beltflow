"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { todayIn } from "@/lib/classes/domain";

/** De quanto em quanto tempo a tela à vista confere se o dia virou. */
const CHECK_MS = 30_000;

/**
 * A tela aberta de um dia para o outro pede a página de novo ao servidor, ao voltar para ela ou na virada, se já estava à
 * vista. `today` é o dia da academia com que a página veio. Uma vez por virada, também com o relógio do aparelho errado: quem
 * diz o dia é sempre o servidor. `paused`: há um envio no ar, e a página não muda embaixo dele. Sem internet, espera.
 */
export function useDayChange(today: string, timezone: string, paused = false) {
  const router = useRouter();
  const seen = useRef(today);
  useEffect(() => {
    if (paused) return;
    const check = () => {
      if (document.visibilityState === "hidden" || navigator.onLine === false) return;
      const day = todayIn(timezone);
      if (day === seen.current) return;
      seen.current = day;
      router.refresh();
    };
    check();
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [paused, router, timezone]);
}

/** O mesmo, para a página que só mostra o dia (Caixa, Recebi hoje). */
export function DayChange({ today, timezone }: { today: string; timezone: string }) {
  useDayChange(today, timezone);
  return null;
}
