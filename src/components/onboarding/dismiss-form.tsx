"use client";

import { EyeOff } from "lucide-react";
import { useActionState } from "react";

import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * "Não mostrar mais" dos primeiros passos: grava a dispensa da própria pessoa (o banco usa
 * auth.uid(); o formulário não manda nada). Funciona na academia suspensa, porque é preferência
 * pessoal (`allowWhenReadOnly`). Em sucesso, o início é revalidado e o cartão some.
 */
export function DismissOnboardingForm({
  action,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const { message } = useFormError(state);
  return (
    <form action={formAction} className="grid justify-items-end gap-2">
      {message}
      <SubmitButton
        allowWhenReadOnly
        variant="ghost"
        pendingLabel="Escondendo…"
        className="text-muted-foreground hover:text-foreground"
      >
        <EyeOff aria-hidden />
        Não mostrar mais
      </SubmitButton>
    </form>
  );
}
