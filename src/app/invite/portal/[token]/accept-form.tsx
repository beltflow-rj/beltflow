"use client";

import { type ReactNode, useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { CheckboxField } from "@/components/forms/select-field";
import { PORTAL_TERMS_VERSION } from "@/components/portal/terms";
import { acceptPortalInvitationAction, type PortalAcceptRefusal } from "@/features/portal/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * Aceite do convite do portal: a pessoa marca que leu os termos e a política (à vista logo acima) e
 * aceita. A versão dos textos vai junto e fica registrada no aceite. Recusado porque o convite é de outro
 * e-mail, a recusa traz a saída: sair e entrar com a conta certa, de volta a este convite.
 */
export function AcceptPortalInvitationForm({
  token,
  signOut,
  needsName,
}: {
  token: string;
  /** "Sair e entrar com outra conta", que volta a este convite. */
  signOut: ReactNode;
  /** A conta ainda não tem nome: o aceite pede. */
  needsName: boolean;
}) {
  const [state, action] = useActionState<ActionState<PortalAcceptRefusal>, FormData>(
    settledAction(acceptPortalInvitationAction.bind(null, token), ["fullName"]),
    initialActionState,
  );
  const otherAccount = state.data?.otherAccount;
  return (
    <div className="grid min-w-0 gap-3">
      {/* Fora do formulário do aceite: o "Sair" é outro formulário. */}
      {otherAccount ? (
        <>
          <FormMessage state={state} />
          {signOut}
        </>
      ) : null}
      <form action={action} className="grid gap-3">
        {otherAccount ? null : <FormMessage state={state} />}
        <input type="hidden" name="terms_version" value={PORTAL_TERMS_VERSION} />
        {needsName || state.fieldErrors?.fullName ? (
          <Field
            name="fullName"
            label="Seu nome"
            autoComplete="name"
            required
            minLength={2}
            maxLength={120}
            hint="O nome de quem vai usar esta conta."
            defaultValue={state.values?.fullName}
            errors={state.fieldErrors?.fullName}
          />
        ) : null}
        <CheckboxField
          name="accept_terms"
          required
          label="Li e aceito os termos de uso e a política de privacidade da BeltFlow."
        />
        <SubmitButton variant="action" className="h-12 w-full" pendingLabel="Aceitando…">
          Aceitar convite
        </SubmitButton>
      </form>
    </div>
  );
}
