"use client";

import { useLinkStatus } from "next/link";
import { createPortal, useFormStatus } from "react-dom";

/**
 * Retorno do toque enquanto a página nova não chega (celular com sinal fraco). Dentro da mesma seção
 * (lista e ficha, abas do portal, filtros, meses) não há `loading.tsx` que apareça, e a tela antiga
 * ficava parada até o servidor responder: parecia que o toque não pegou, e insistir recomeça o
 * pedido. Vai dentro do `<Link>`: enquanto a navegação dele não termina, o link esmaece (globals.css)
 * e um fio aparece no topo da tela. Não ocupa lugar no link, então nada muda de posição.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <PendingLine /> : null;
}

/** O mesmo para o `<Form>` de busca ou filtro (next/form): vai dentro do formulário. */
export function FormPending() {
  const { pending } = useFormStatus();
  return pending ? <PendingLine /> : null;
}

/** Só o fio, para quem já sabe que está esperando (o filtro que mora numa folha que fecha). */
export function PendingLine() {
  return (
    <>
      <span data-link-pending hidden />
      {createPortal(
        <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-60">
          <span className="sr-only">Carregando…</span>
          <span aria-hidden className="link-pending-line bg-action block h-[3px]" />
        </div>,
        document.body,
      )}
    </>
  );
}
