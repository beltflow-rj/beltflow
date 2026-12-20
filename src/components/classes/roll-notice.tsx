import { Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Aviso da chamada (ícone + texto), no mesmo formato dos avisos da ficha do aluno. */
export function RollNotice({
  tone,
  children,
  className,
}: {
  tone: "info" | "warning";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div className={cn("bg-muted flex items-start gap-2 rounded-2xl p-3.5 text-sm", className)}>
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-info" : "text-warning")}
        aria-hidden
      />
      <p className="min-w-0">{children}</p>
    </div>
  );
}
