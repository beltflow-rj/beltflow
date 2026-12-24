"use client";

import { Check } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * Botão de copiar com retorno falado ("Link copiado."). Nada é enviado: quem cola é a pessoa. Se o navegador
 * recusar, a frase aparece na tela para todos: senão pareceria que o toque não fez nada.
 */
export function CopyButton({
  value,
  label,
  done,
  icon,
}: {
  value: string;
  label: ReactNode;
  done: string;
  icon: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
      setFailed(true);
    }
  }

  return (
    <div className="grid gap-1">
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full justify-center rounded-full px-4 sm:w-auto"
        onClick={copy}
      >
        {copied ? <Check aria-hidden /> : icon}
        {copied ? "Copiado" : label}
      </Button>
      <span className={failed ? "text-destructive text-xs" : "sr-only"} aria-live="polite">
        {copied ? done : failed ? "Não foi possível copiar. Selecione o texto e copie à mão." : ""}
      </span>
    </div>
  );
}
