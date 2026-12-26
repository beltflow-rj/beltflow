"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/** O aceite: vai a versão e o código do texto que estão na tela, e o banco recusa se mudaram. */
export function AcceptContractForm({
  action,
  version,
  sha256,
  academyName,
  person,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  version: number;
  sha256: string;
  academyName: string;
  person: { name: string; email: string };
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const error = state.fieldErrors?.agree?.join(" ");
  return (
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="sha256" value={sha256} />
      <div className="flex items-start gap-3">
        <input
          id="contract-agree"
          type="checkbox"
          name="agree"
          value="on"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby="contract-record"
          className="accent-primary mt-0.5 size-6 shrink-0"
        />
        <label htmlFor="contract-agree" className="min-h-11 min-w-0 flex-1 text-base break-words">
          Li o contrato inteiro e aceito em nome da academia {academyName}.
        </label>
      </div>
      <p id="contract-record" className="text-muted-foreground text-sm break-words">
        Fica registrado: {person.name ? `${person.name} (${person.email})` : person.email}, a data,
        a hora e a versão {version}.
      </p>
      <div>
        <SubmitButton variant="action" pendingLabel="Registrando…" sending={pending}>
          Aceitar
        </SubmitButton>
      </div>
    </form>
  );
}
