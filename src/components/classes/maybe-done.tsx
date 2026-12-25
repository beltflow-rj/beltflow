import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { cn } from "@/lib/utils";

/**
 * A aula sem chamada que pode ser a mesma de uma chamada já feita no dia (maybeDoneAt): o aviso e, em `children`, o que
 * fazer, só para quem ainda pode gravar.
 */
export function MaybeDone({
  at,
  children,
  className,
}: {
  /** "HH:MM" da chamada que a turma já tem. */
  at: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("flex items-start gap-1.5 text-sm text-pretty", className)}>
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0">
        A turma já tem a chamada das {at} deste dia.
        {children ? <WritableOnly> {children}</WritableOnly> : null}
      </span>
    </p>
  );
}
