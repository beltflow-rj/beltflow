import type { ComponentProps, ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

type SelectFieldProps = ComponentProps<typeof NativeSelect> & {
  name: string;
  label: string;
  hint?: ReactNode;
  errors?: string[];
};

/** Seletor acessível no mesmo padrão do Field: label, dica e erro ligados por aria. */
export function SelectField({
  name,
  label,
  hint,
  errors,
  className,
  children,
  ...props
}: SelectFieldProps) {
  const id = props.id ?? `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errors?.length ? `${id}-error` : undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        {...props}
      >
        {children}
      </NativeSelect>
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

type CheckboxFieldProps = Omit<ComponentProps<"input">, "type"> & {
  name: string;
  label: ReactNode;
  errors?: string[];
};

/** Caixa de marcação nativa com rótulo clicável e área de toque confortável. */
export function CheckboxField({ name, label, errors, className, ...props }: CheckboxFieldProps) {
  const id = props.id ?? `field-${name}`;
  const errorId = errors?.length ? `${id}-error` : undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      {/* min-h-11 e py-2: a linha inteira é área de toque de pelo menos 44 px. */}
      <label
        htmlFor={id}
        className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm leading-relaxed"
      >
        <input
          id={id}
          name={name}
          type="checkbox"
          value="on"
          aria-invalid={errors?.length ? true : undefined}
          aria-describedby={errorId}
          className="accent-primary mt-0.5 size-5 shrink-0"
          {...props}
        />
        <span>{label}</span>
      </label>
      {errors?.length ? (
        <p id={errorId} className="text-destructive text-xs">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
