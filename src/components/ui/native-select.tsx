import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * <select> nativo com o mesmo visual do Input e do Textarea (borda, raio, foco e erro).
 * No celular abre o seletor do próprio aparelho (menos toques) e funciona direto com
 * FormData e React Hook Form.
 */
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "border-input dark:bg-input/30 h-11 w-full min-w-0 rounded-lg border bg-transparent px-2.5 text-base transition-colors outline-none md:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 aria-invalid:ring-3",
        "disabled:bg-input/50 dark:disabled:bg-input/80 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
