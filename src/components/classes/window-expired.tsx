import { Clock } from "lucide-react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { WINDOW_EXPIRED_ASK, WINDOW_EXPIRED_TEXT } from "@/lib/classes/format";
import { cn } from "@/lib/utils";

/**
 * No lugar de "Abrir chamada", quando já passaram as 72 horas do professor: o aviso e a quem pedir. Na academia suspensa
 * ou encerrada, só o aviso: ninguém abre.
 */
export function WindowExpired({ className }: { className?: string }) {
  return (
    <p className={cn("text-muted-foreground flex items-start gap-1.5 text-sm", className)}>
      <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {WINDOW_EXPIRED_TEXT}
        <WritableOnly> {WINDOW_EXPIRED_ASK}</WritableOnly>
      </span>
    </p>
  );
}
