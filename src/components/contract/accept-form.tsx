"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/** O aceite: vão a versão e os códigos do texto e das condições que estão na tela, e o banco recusa se mudaram. */
export function AcceptContractForm({
  action,
  version,
  sha256,
  termsSha256,
  academyName,
  person,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  version: number;
  sha256: string;
  termsSha256: string;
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
      <input type="hidden" name="termsSha256" value={termsSha256} />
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
          Li o contrato inteiro e as condições acima, e aceito em nome de {academyName}.
        </label>
      </div>
      <p id="contract-record" className="text-muted-foreground text-sm break-words">
        Fica registrado: {person.name ? `${person.name} (${person.email})` : person.email}, a data,
        a hora, a versão {version} e as condições.
      </p>
      <div>
        <SubmitButton variant="action" pendingLabel="Registrando…" sending={pending}>
          Aceitar
        </SubmitButton>
      </div>
    </form>
  );
}
