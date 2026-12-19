"use client";

import { CircleCheck } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { WELCOME_PARAM } from "./view";

/**
 * O aviso logo depois do aceite do convite ("Pronto, acesso liberado."). Vem do `?bem-vindo=1` que
 * o aceite põe na URL (sem nenhum dado pessoal) e aparece uma vez: assim que a tela mostra, o
 * parâmetro sai da barra de endereço, e recarregar não repete o aviso.
 */
export function WelcomeNotice({ text }: { text: string }) {
  const pathname = usePathname();
  const flagged = useSearchParams().get(WELCOME_PARAM) === "1";
  // Guardado na montagem: depois que o parâmetro sai da URL, o aviso continua nesta tela, e some
  // ao trocar de aba (o portal mantém a moldura montada entre as abas).
  const [shownAt] = useState(flagged ? pathname : null);

  useEffect(() => {
    if (!flagged) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(WELCOME_PARAM);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [flagged]);

  if (shownAt === null || shownAt !== pathname) return null;
  return (
    <p
      role="status"
      className="bg-success-soft text-foreground mb-5 flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[0.9375rem] font-semibold text-pretty lg:mb-6"
    >
      <CircleCheck className="text-success mt-0.5 size-5 shrink-0" aria-hidden />
      {text}
    </p>
  );
}
