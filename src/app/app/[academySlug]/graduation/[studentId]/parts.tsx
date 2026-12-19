import { ArrowLeft, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { APPROVER_WARNING_TEXT, type ApproverWarning } from "@/lib/graduation/domain";
import { cn } from "@/lib/utils";

// Peças das telas "Aprovar graduação" e "Confirmar faixa atual" (Sprint 04), no visual atual do
// app (os mesmos avisos e links da ficha do aluno). Sem estado: servem ao servidor e ao cliente.

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-primary inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

/** Aviso com ícone + texto (nunca só cor). */
export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warning";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div
      role="status"
      className={cn("bg-muted flex items-start gap-2 rounded-lg p-3 text-sm", className)}
    >
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-info" : "text-warning")}
        aria-hidden
      />
      <div className="grid min-w-0 gap-1">{children}</div>
    </div>
  );
}

/** Avisos do aprovador (regra 15): não bloqueiam. */
export function ApproverWarnings({ warnings }: { warnings: readonly ApproverWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <Notice tone="warning">
      {warnings.map((w) => (
        <p key={w}>{APPROVER_WARNING_TEXT[w]}</p>
      ))}
    </Notice>
  );
}
