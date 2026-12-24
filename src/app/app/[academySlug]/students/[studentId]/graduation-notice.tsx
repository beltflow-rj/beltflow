"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";

/**
 * O aviso no alto da seção Graduação, logo depois de aprovar ou de confirmar a faixa. Recebe o foco,
 * para o leitor de tela anunciar, e tira o parâmetro da barra de endereço: recarregar a ficha, ou
 * anular o registro em seguida, não traz o aviso de volta.
 */
export function GraduationNotice({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete("graduacao");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className="bg-success-soft text-success mb-5 flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-semibold"
    >
      <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{text}</p>
    </div>
  );
}
