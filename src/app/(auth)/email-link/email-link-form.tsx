"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * O botão que confirma o link do e-mail: POST nativo para /auth/confirm, que funciona sem
 * JavaScript. Com ele, o segundo toque não reenvia: o token vale uma vez, e a resposta do segundo
 * envio diria que o link já foi usado a quem acabou de confirmar.
 */
export function EmailLinkForm({
  tokenHash,
  type,
  next,
  label,
}: {
  tokenHash: string;
  type: string;
  next: string;
  label: string;
}) {
  const [sending, setSending] = useState(false);

  // O "Voltar" do navegador pode trazer a página como estava (bfcache): o botão volta a valer.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setSending(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return (
    <form
      method="post"
      action="/auth/confirm"
      onSubmit={(event) => {
        if (sending) event.preventDefault();
        else setSending(true);
      }}
    >
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="next" value={next} />
      <Button type="submit" variant="action" className="w-full" disabled={sending}>
        {sending ? (
          <>
            <LoaderCircle className="animate-spin" aria-hidden />
            Aguarde…
          </>
        ) : (
          label
        )}
      </Button>
    </form>
  );
}
