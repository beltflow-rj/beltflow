"use client";

import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";

import { useRefresh, useRefreshWhenClosed } from "../use-request-id";
import type { AttemptState } from "./use-attempt-action";

/**
 * Abre e fecha um formulário no próprio lugar e guarda o resultado. Uma resposta de sucesso
 * depois de abrir fecha o formulário e deixa a confirmação, que recebe o foco (o botão de envio
 * sumiu). `opened` guarda o número da resposta quando abriu.
 *
 * Fechado depois de um erro, a ficha se atualiza: o envio pode ter sido gravado, ou ela pode ter mudado.
 */
export function useInlineForm<T>(
  state: AttemptState<T>,
  fieldId: string,
  triggerRef: RefObject<HTMLButtonElement | null>,
  resultRef: RefObject<HTMLDivElement | null>,
) {
  const [opened, setOpened] = useState<number | null>(null);
  const done = opened !== null && state.status === "success" && state.attempt > opened;
  const isOpen = opened !== null && !done;
  const result = done ? state : null;

  const refused = opened !== null && state.status === "error" && state.attempt > opened;
  const refresh = useRefresh();
  useRefreshWhenClosed(state, isOpen);

  useEffect(() => {
    if (result) focusReply(resultRef.current);
  }, [result, resultRef]);

  return {
    isOpen,
    result,
    open() {
      flushSync(() => setOpened(state.attempt));
      document.getElementById(fieldId)?.focus();
    },
    close() {
      flushSync(() => setOpened(null));
      triggerRef.current?.focus();
      if (refused) refresh();
    },
  };
}

/** "Voltar" ou "Cancelar": para durante o envio, que fechar o formulário não desfaz. */
export function CloseButton({
  pending,
  onClick,
  children,
}: {
  pending: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={onClick}>
      {children}
    </Button>
  );
}

/** A confirmação, no lugar do formulário que fechou. */
export function InlineResult<T>({
  result,
  resultRef,
}: {
  result: AttemptState<T> | null;
  resultRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
      {result ? <FormMessage state={result} /> : null}
    </div>
  );
}
