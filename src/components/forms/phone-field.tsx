"use client";

import type { ChangeEvent, ComponentProps } from "react";

import { Field } from "@/components/forms/form-parts";
import { maskPhoneBR } from "@/lib/students/domain";

/**
 * Campo de telefone brasileiro com máscara enquanto a pessoa digita.
 * Aceita as mesmas props do Field, inclusive o `register` do React Hook Form: a máscara
 * é aplicada antes do onChange recebido, então o formulário sempre lê o valor formatado.
 * O servidor guarda só os dígitos (Zod), seja qual for o formato digitado.
 */
export function PhoneField({ onChange, ...props }: ComponentProps<typeof Field>) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const masked = maskPhoneBR(event.currentTarget.value);
    if (masked !== event.currentTarget.value) event.currentTarget.value = masked;
    onChange?.(event);
  }

  return (
    <Field
      type="tel"
      inputMode="tel"
      autoComplete="off"
      maxLength={20}
      hint="Com DDD. Ex.: (21) 99999-0000"
      {...props}
      onChange={handleChange}
    />
  );
}
