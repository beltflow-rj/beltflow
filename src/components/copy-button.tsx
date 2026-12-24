"use client";

import { Check } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * Botão de copiar com retorno falado ("Link copiado."). Nada é enviado: quem cola é a pessoa. Se o navegador
 * recusar, a frase aparece na tela para todos: senão pareceria que o toque não fez nada. O botão guarda a largura
 * enquanto diz "Copiado": se encolhesse, os vizinhos mudariam de lugar debaixo do dedo.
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
  const button = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState<number>();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFailed(false);
      setWidth((before) => before ?? button.current?.offsetWidth);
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
        ref={button}
        type="button"
        variant="outline"
        style={copied ? { minWidth: width } : undefined}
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
