"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type GuardianValues = { fullName: string; phone: string; email: string };

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  defaults: GuardianValues;
  cancelHref: string;
};

export function GuardianForm({ action, defaults, cancelHref }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["fullName", "phone", "email"]),
    initialActionState,
  );

  // No sucesso a ação redireciona. No erro, o React limpa o formulário: os campos
  // voltam com o que foi enviado, para a pessoa só corrigir o que falta.
  const value = (key: keyof GuardianValues): string =>
    state.status === "error" ? (state.values?.[key] ?? defaults[key]) : defaults[key];

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />

      <Field
        name="fullName"
        label="Nome completo"
        autoComplete="off"
        required
        defaultValue={value("fullName")}
        errors={state.fieldErrors?.fullName}
      />

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <PhoneField
          name="phone"
          label="Telefone"
          defaultValue={value("phone")}
          errors={state.fieldErrors?.phone}
        />
        <Field
          name="email"
          label="E-mail"
          type="email"
          inputMode="email"
          autoComplete="off"
          defaultValue={value("email")}
          errors={state.fieldErrors?.email}
        />
      </div>

      <p className="text-muted-foreground text-sm">Informe pelo menos telefone ou e-mail.</p>

      <div className="border-border/70 flex flex-wrap gap-3 border-t pt-6">
        <SubmitButton variant="action" pendingLabel="Salvando…" className="h-12 px-6">
          Salvar responsável
        </SubmitButton>
        <Link
          href={cancelHref}
          className="hover:bg-muted focus-visible:ring-ring/50 inline-flex h-12 items-center rounded-full px-5 text-base font-bold outline-none focus-visible:ring-3"
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}
