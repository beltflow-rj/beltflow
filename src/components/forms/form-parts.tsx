"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { type ComponentProps, type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * Botão de envio do formulário, em pílula como os botões do design v2. `variant="action"` é a ação
 * principal laranja da tela (uma por tela, no máximo: o envio principal de uma página de cadastro ou
 * da aprovação); os salvar de dentro das telas ficam no azul-marinho padrão.
 *
 * Na academia suspensa ou encerrada (Sprint 09a, UX-A2) o botão dá lugar ao aviso de somente
 * leitura, na hora e perto de onde a pessoa ia tocar; o banco recusa a gravação de qualquer jeito.
 * `allowWhenReadOnly`: as poucas gravações que o banco ainda aceita na suspensa (os pedidos de
 * titular da LGPD, BD-B7: tirar o acesso ao portal, desvincular o responsável, não receber
 * mensagens, apagar o interessado).
 */
export function SubmitButton({
  children,
  pendingLabel = "Aguarde…",
  className,
  variant,
  allowWhenReadOnly = false,
  ref,
  ...props
}: ComponentProps<typeof Button> & { pendingLabel?: string; allowWhenReadOnly?: boolean }) {
  const { pending } = useFormStatus();
  const readOnly = useAcademyReadOnly();
  // Quem abre um passo de confirmação leva o foco para este botão: o aviso no lugar dele recebe.
  if (readOnly && !allowWhenReadOnly)
    return <ReadOnlyNotice ref={ref as unknown as Ref<HTMLParagraphElement>} />;
  // As props de quem chama vêm antes: um `disabled={false}` explícito não pode destravar o botão
  // durante o envio, e o botão é sempre de envio.
  return (
    <Button
      ref={ref}
      {...props}
      variant={variant}
      type="submit"
      disabled={pending || props.disabled}
      aria-disabled={pending || props.disabled}
      // A variante laranja já traz a altura (48 px) e o respiro dela.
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

/**
 * Mensagem geral do formulário. Não usa só cor: tem ícone e texto.
 *
 * O erro sempre fica à vista. Em formulário longo a mensagem mora no topo e o botão, no fim: no
 * celular ela nascia fora da tela, e parecia que o toque não tinha feito nada. A cada erro novo a
 * tela rola até o primeiro campo com erro ou, sem campo, até a mensagem; o que já está à vista não
 * se mexe. O foco é de quem usa `useFormError`.
 */
export function FormMessage({ state }: { state: ActionState<unknown> }) {
  const ref = useRef<HTMLDivElement>(null);
  const { status, message, fieldErrors, values } = state;
  // Pelas partes, e não pelo objeto: há quem monte o estado a cada desenho (`{ ...state, message }`),
  // e a tela pularia para o erro a cada letra digitada. Uma resposta nova traz partes novas.
  useEffect(() => {
    if (status !== "error" || !ref.current) return;
    const field = ref.current.closest("form")?.querySelector('[aria-invalid="true"]');
    (field ?? ref.current).scrollIntoView({ block: "nearest" });
  }, [status, message, fieldErrors, values]);
  if (status === "idle" || !message) return null;
  const isError = status === "error";
  return (
    <div
      ref={ref}
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg border p-3 text-sm",
        isError ? "border-destructive/40 text-destructive" : "border-success/40 text-success",
      )}
    >
      {isError ? (
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      ) : (
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      )}
      {/* Um e-mail comprido na mensagem quebra de linha; sem isto ele passava da borda no celular. */}
      <p className="min-w-0 wrap-anywhere">{message}</p>
    </div>
  );
}

/**
 * O erro de um formulário que abre e fecha (passo de confirmação, "Trocar professor"), dentro
 * dele. "Voltar" (`dismiss`) dispensa o erro: ele não volta quando a pessoa abre o formulário de
 * novo, nem fica ao lado do resultado de outra ação; só um envio novo mostra outro erro. Cada erro
 * novo recebe o foco: o botão de envio fica parado durante o envio, e o foco iria para o começo da
 * página. Vai para o campo com erro (`focusField`), se houver, ou para a mensagem.
 */
export function useFormError<T>(state: ActionState<T>, focusField?: () => HTMLElement | null) {
  const [dismissed, setDismissed] = useState<ActionState<T> | null>(null);
  const error = state.status === "error" && state !== dismissed ? state : null;
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (state.status !== "error") return;
    (focusField?.() ?? ref.current)?.focus();
  }, [state, focusField]);
  return {
    error,
    dismiss: () => setDismissed(state),
    message: error ? (
      <div ref={ref} tabIndex={-1} className="rounded-lg">
        <FormMessage state={error} />
      </div>
    ) : null,
  };
}

type FieldProps = ComponentProps<typeof Input> & {
  name: string;
  label: string;
  hint?: ReactNode;
  errors?: string[];
};

/** Campo acessível: label associado, erros ligados por aria-describedby e aria-invalid. */
export function Field({ name, label, hint, errors, className, ...inputProps }: FieldProps) {
  const id = inputProps.id ?? `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errors?.length ? `${id}-error` : undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        className="h-11"
        {...inputProps}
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
