import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Escolha única em pílulas (rádios de verdade, com o grupo nomeado pela legenda): um toque escolhe,
 * as setas do teclado andam entre as opções e o leitor de tela lê "1 de 5". A escolhida fica em
 * azul-marinho, como os filtros. Com `hint` nas opções, cada uma diz embaixo o que ela faz. `inputProps` vai para
 * cada rádio: é por ele que o React Hook Form registra o campo.
 */
export function ChoicePills<T extends string>({
  name,
  legend,
  options,
  defaultValue,
  value,
  onValueChange,
  errors,
  className,
  legendClassName,
  inputProps,
}: {
  name: string;
  legend: string;
  options: readonly { value: T; label: string; hint?: string }[];
  defaultValue?: T;
  /** Com `value`, quem chama guarda a escolha. */
  value?: T;
  onValueChange?: (value: T) => void;
  errors?: string[];
  className?: string;
  legendClassName?: string;
  inputProps?: ComponentProps<"input">;
}) {
  const errorId = errors?.length ? `${name}-choice-error` : undefined;
  return (
    <fieldset
      className={cn("grid min-w-0 gap-2", className)}
      aria-invalid={errorId ? true : undefined}
      aria-describedby={errorId}
    >
      <legend className={cn("mb-2 text-sm font-semibold", legendClassName)}>{legend}</legend>
      {/* Com frase embaixo, as opções empilham no celular: do mesmo tamanho, nenhuma parece valer mais. */}
      <div className={cn("flex flex-wrap gap-2", options.some((o) => o.hint) && "max-sm:grid")}>
        {options.map((o) => (
          <label key={o.value} className="relative inline-flex">
            <input
              type="radio"
              name={name}
              value={o.value}
              {...(value === undefined
                ? { defaultChecked: o.value === defaultValue }
                : { checked: o.value === value, onChange: () => onValueChange?.(o.value) })}
              {...inputProps}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span
              className={cn(
                "bg-card ring-border text-foreground inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150",
                // A última classe: sem ela, o fundo do mouse em cima cobria o azul e o texto sumia.
                "peer-hover:bg-muted peer-checked:bg-brand peer-checked:ring-brand peer-checked:text-primary-foreground peer-checked:peer-hover:bg-brand",
                "peer-focus-visible:ring-ring/50 peer-focus-visible:ring-3",
                o.hint && "w-full flex-col items-start justify-center rounded-2xl py-2",
              )}
            >
              {o.label}
              {o.hint ? <span className="text-xs font-normal"> {o.hint}</span> : null}
            </span>
          </label>
        ))}
      </div>
      {errors?.length ? (
        <p id={errorId} className="text-destructive text-xs">
          {errors.join(" ")}
        </p>
      ) : null}
    </fieldset>
  );
}
