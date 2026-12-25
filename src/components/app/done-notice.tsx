"use client";

import { CircleCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { focusReply } from "@/components/forms/form-parts";
import { cn } from "@/lib/utils";

/**
 * O aviso do que acabou de ser gravado, na página aberta logo depois. Vem de um parâmetro do endereço. Recebe o
 * foco, para o leitor de tela anunciar, e tira o parâmetro da barra: recarregar não traz o aviso de volta. O Voltar do
 * navegador também não: ele devolve a página guardada, com o aviso dentro, mas o endereço já está sem o parâmetro.
 */
export function DoneNotice({
  param,
  text,
  className,
}: {
  param: string;
  text: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const flagged = useSearchParams()?.has(param) ?? false;
  const [shown] = useState(flagged);

  useEffect(() => {
    if (!shown) return;
    focusReply(ref.current);
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    // Com null, e não com window.history.state: assim o Next atualiza o endereço que o roteador guarda. Com o estado
    // dele, só a barra mudava, e a próxima ação na tela trazia o parâmetro e o aviso de volta.
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [param, shown]);

  if (!shown) return null;
  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className={cn(
        "bg-success-soft text-success flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-semibold",
        className,
      )}
    >
      <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{text}</p>
    </div>
  );
}
