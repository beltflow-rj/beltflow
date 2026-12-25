"use client";

import { CircleCheck } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";

import { focusReply } from "@/components/forms/form-parts";

/**
 * A confirmação das emissões em /graduation/certificates. "Emitir certificado" e "Emitir todos
 * desta data" tiram a linha de "Sem certificado" (ela vai para "Emitidos"), e o componente que
 * enviou desmonta junto: a confirmação não pode morar nele. O provider fica em volta das seções
 * e guarda a mensagem; a região (CertificatesFlash), abaixo do filtro de período, mostra a
 * mensagem e recebe o foco, para o leitor de tela anunciar.
 */
type Flash = { message: string; id: number };

const FlashContext = createContext<{
  flash: Flash | null;
  show: (message: string) => void;
} | null>(null);

export function CertificatesFlashProvider({ children }: { children: ReactNode }) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const [value] = useState(() => ({
    show: (message: string) => setFlash((prev) => ({ message, id: (prev?.id ?? 0) + 1 })),
  }));
  return (
    <FlashContext.Provider value={{ flash, show: value.show }}>{children}</FlashContext.Provider>
  );
}

/**
 * Mostra a confirmação no provider da página, se houver (a lista de certificados). Fora dele
 * (a ficha do aluno), devolve null: o componente mostra a confirmação no próprio lugar.
 */
export function useCertificatesFlash(): ((message: string) => void) | null {
  return useContext(FlashContext)?.show ?? null;
}

/** A região da confirmação: abaixo do filtro de período, focável. */
export function CertificatesFlash() {
  const context = useContext(FlashContext);
  const ref = useRef<HTMLDivElement>(null);
  const flash = context?.flash ?? null;

  useEffect(() => {
    if (flash) focusReply(ref.current);
  }, [flash]);

  return (
    <div ref={ref} role="status" tabIndex={-1} className="rounded-2xl empty:hidden">
      {flash ? (
        <div className="bg-success-soft text-success flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-semibold">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{flash.message}</p>
        </div>
      ) : null}
    </div>
  );
}
