"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { acceptInvitationAction } from "@/features/invitations/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function AcceptInvitationForm({ token }: { token: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(acceptInvitationAction.bind(null, token)),
    initialActionState,
  );
  return (
    <form action={action} className="grid gap-3">
      <FormMessage state={state} />
      <SubmitButton variant="action" className="h-12 w-full" pendingLabel="Aceitando…">
        Aceitar convite
      </SubmitButton>
    </form>
  );
}
