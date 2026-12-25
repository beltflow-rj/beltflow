"use client";

import { type RefObject, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, focusReply } from "@/components/forms/form-parts";
import type { AttemptState } from "@/components/finance/student/use-attempt-action";

/**
 * Abre e fecha um formulário no próprio lugar (o mesmo padrão do pagamento da Sprint 05). Uma
 * resposta de sucesso depois de abrir fecha o formulário e deixa a confirmação, que recebe o foco
 * (o botão de envio sumiu). `opened` guarda o número da resposta quando abriu.
 */
export function useInlineForm<T>(
  state: AttemptState<T>,
  focusTarget: () => HTMLElement | null,
  triggerRef: RefObject<HTMLButtonElement | null>,
  resultRef: RefObject<HTMLDivElement | null>,
) {
  const [opened, setOpened] = useState<number | null>(null);
  const done = opened !== null && state.status === "success" && state.attempt > opened;
  const isOpen = opened !== null && !done;
  const result = done ? state : null;

  useEffect(() => {
    if (result) focusReply(resultRef.current);
  }, [result, resultRef]);

  return {
    isOpen,
    result,
    open() {
      flushSync(() => setOpened(state.attempt));
      focusTarget()?.focus();
    },
    close() {
      flushSync(() => setOpened(null));
      triggerRef.current?.focus();
    },
  };
}

/** A confirmação depois do envio, focável para o leitor de tela anunciar. */
export function InlineResult<T>({
  result,
  resultRef,
}: {
  result: AttemptState<T> | null;
  resultRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={resultRef} tabIndex={-1} className="rounded-2xl empty:hidden">
      {result ? <FormMessage state={result} /> : null}
    </div>
  );
}
