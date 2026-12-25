"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type GuardianValues = { fullName: string; phone: string; email: string };

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  defaults: GuardianValues;
  /** A ficha de onde saíram os `defaults` (guardianVersion): a ação recusa se ela já mudou. */
  version: string;
  cancelHref: string;
  /** O que a troca do e-mail desfaz no portal (emailChangeNote). */
  emailHint?: string;
};

export function GuardianForm({ action, defaults, version, cancelHref, emailHint }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["fullName", "phone", "email"]),
    initialActionState,
  );

  // A ficha de quando o formulário abriu. "Não quer mensagens" e o portal, aqui ao lado, refazem a
  // página e podem trazer a ficha já mudada por outra pessoa. Os campos e a versão ficam juntos na da
  // abertura: a versão nova com os campos velhos passaria na conferência e desfaria a mudança.
  const [opened] = useState({ defaults, version });

  // No sucesso a ação redireciona. No erro, o React limpa o formulário: os campos
  // voltam com o que foi enviado, para a pessoa só corrigir o que falta.
  const value = (key: keyof GuardianValues): string =>
    (state.status === "error" ? state.values?.[key] : undefined) ?? opened.defaults[key];

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />
      <input type="hidden" name="seenVersion" value={opened.version} />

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
          hint={emailHint}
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
