"use client";

import { WifiOff } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/** Texto quando o aparelho sabe que está sem rede: o pedido nem sairia, e a sessão ficaria. */
export const SIGN_OUT_OFFLINE =
  "Sem conexão: não foi possível sair. Conecte-se e toque em Sair de novo.";

/**
 * "Sair": POST nativo para o Route Handler (recarrega a página e descarta a memória da aba). Com o
 * aparelho sem rede (navigator.onLine false), o pedido não sairia do navegador, a tela de erro do
 * navegador apareceria e a sessão continuaria no aparelho, com a pessoa achando que saiu: aqui o
 * envio para e a mensagem diz o que fazer. Com rede (ou sem saber), segue o POST de sempre.
 */
export function SignOutForm({ action }: { action: string }) {
  const [offline, setOffline] = useState(false);
  return (
    <form
      method="post"
      action={action}
      className="relative"
      onSubmit={(event) => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          event.preventDefault();
          setOffline(true);
          return;
        }
        setOffline(false);
      }}
    >
      <Button type="submit" variant="outline" className="h-11">
        Sair
      </Button>
      {offline ? (
        <p
          role="alert"
          className="bg-card text-destructive border-destructive/40 absolute top-full right-0 z-20 mt-2 flex w-64 items-start gap-1.5 rounded-lg border p-3 text-sm shadow-md"
        >
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          {SIGN_OUT_OFFLINE}
        </p>
      ) : null}
    </form>
  );
}
