"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  /** Fechou por "Fechar", Esc ou o botão Voltar do formulário: quem abriu devolve o foco. */
  onClose: () => void;
  title: ReactNode;
  /** Contexto curto (aluno, mês, valores), lido junto com o título. */
  description?: ReactNode;
  children: ReactNode;
  /** Não deixa fechar (ex.: durante o envio). */
  locked?: boolean;
};

/**
 * Folha de baixo no celular e caixa centralizada da tela média em diante, sobre o <dialog> nativo
 * em modo modal (showModal): o navegador prende o foco dentro, fecha com Esc e deixa o resto da
 * página inerte para teclado e leitor de tela. O foco inicial vai para o elemento com
 * data-autofocus (ou o primeiro focável). O título e a descrição dão o nome acessível.
 */
export function FinanceSheet({ open, onClose, title, description, children, locked }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // O autoFocus do React foca ao montar, antes do showModal (com a caixa ainda fechada): o
      // campo inicial é marcado com data-autofocus e recebe o foco aqui.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={onClose}
      onCancel={(event) => {
        if (locked) event.preventDefault();
      }}
      className="bg-card text-card-foreground m-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto rounded-t-2xl border p-0 shadow-xl backdrop:bg-black/50 sm:m-auto sm:max-w-md sm:rounded-2xl"
    >
      {open ? (
        <div className="grid gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold">
                {title}
              </h2>
              {description ? (
                <div id={descriptionId} className="text-muted-foreground mt-1 text-sm">
                  {description}
                </div>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              className="-mt-1 -mr-2 size-11 shrink-0"
              aria-label="Fechar"
              disabled={locked}
              onClick={() => ref.current?.close()}
            >
              <X aria-hidden />
            </Button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
