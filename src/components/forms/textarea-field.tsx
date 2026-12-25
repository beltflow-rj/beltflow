import type { ComponentProps, ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type TextareaFieldProps = ComponentProps<typeof Textarea> & {
  name: string;
  label: string;
  hint?: ReactNode;
  errors?: string[];
};

/** Área de texto acessível no mesmo padrão do Field: label, dica e erro ligados por aria. */
export function TextareaField({
  name,
  label,
  hint,
  errors,
  className,
  ...textareaProps
}: TextareaFieldProps) {
  const id = textareaProps.id ?? `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errors?.length ? `${id}-error` : undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        {...textareaProps}
      />
      {hint ? (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {errors?.length ? (
        <p id={errorId} className="text-destructive text-xs">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
