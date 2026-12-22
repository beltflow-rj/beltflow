"use client";

import type { ChangeEvent, ComponentProps } from "react";

import { Field } from "@/components/forms/form-parts";
import { maskPhoneEdit } from "@/lib/students/domain";

/**
 * Campo de telefone brasileiro com máscara enquanto a pessoa digita.
 * Aceita as mesmas props do Field, inclusive o `register` do React Hook Form: a máscara
 * é aplicada antes do onChange recebido, então o formulário sempre lê o valor formatado. Trocar o
 * valor leva o cursor para o fim: quem corrige um número do meio tem o cursor devolvido.
 * O servidor guarda só os dígitos (Zod), seja qual for o formato digitado.
 */
export function PhoneField({ onChange, ...props }: ComponentProps<typeof Field>) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const next = maskPhoneEdit(input.value, input.selectionStart ?? input.value.length);
    if (next.value !== input.value) {
      input.value = next.value;
      if (next.caret < next.value.length) input.setSelectionRange(next.caret, next.caret);
    }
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
