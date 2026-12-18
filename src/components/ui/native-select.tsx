import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * <select> nativo com o visual dos campos do sistema. No celular abre o seletor do
 * próprio aparelho (menos toques) e funciona direto com FormData e React Hook Form.
 */
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "border-input bg-background h-11 w-full rounded-md border px-3 text-base shadow-xs outline-none sm:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/40 focus-visible:ring-3",
        "aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
