"use client";

import { CircleAlert, Info, LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Peças das etapas da importação (Sprint 10a e 10d).

/** Botão de envio que mostra a espera (os envios desta página vão por transição, sem `action`). */
export function PendingButton({
  pending,
  pendingLabel,
  children,
  className,
  variant,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean; pendingLabel: string }) {
  return (
    <Button
      {...props}
      type="submit"
      variant={variant}
      disabled={pending}
      aria-disabled={pending}
      className={cn(variant === "action" ? null : "h-11 rounded-full px-5", className)}
    >
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/** Um aviso no meio da etapa: informação (azul) ou o que pede atenção (amarelo). */
export function ImportNote({
  tone = "info",
  children,
  ...props
}: Omit<ComponentProps<"p">, "className"> & { tone?: "info" | "warning" }) {
  const Icon = tone === "warning" ? CircleAlert : Info;
  return (
    <p
      role="note"
      className={cn(
        "flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm",
        tone === "warning" ? "bg-warning-soft" : "bg-info-soft",
      )}
      {...props}
    >
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "warning" ? "text-warning" : "text-info")}
        aria-hidden
      />
      <span className="min-w-0 text-pretty break-words">{children}</span>
    </p>
  );
}
