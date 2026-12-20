"use client";

import { useActionState, useId, useOptimistic } from "react";
import { useFormStatus } from "react-dom";

import { FormMessage } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * Caixa "Não contatar pelo app (mensagem ou ligação)" (Sprint 08a) do aluno ou do responsável: só
 * dono e admin veem. Marcada, os avisos não oferecem WhatsApp nem "Ligar" para essa pessoa e
 * sugerem falar pessoalmente. Marcar ou desmarcar já salva (a caixa mostra o novo estado na hora e
 * volta se o banco recusar); depois do envio a página é revalidada. Quem decide é a RPC
 * set_contact_opt_out.
 */
export function OptOutSwitch({
  optedOut,
  action,
  who,
}: {
  optedOut: boolean;
  /** setContactOptOutAction com o tipo e o id no bind. */
  action: FormAction;
  who: string;
}) {
  const [checked, setChecked] = useOptimistic(optedOut);
  // A caixa muda na hora (otimista); a ação vai pelo settledAction (sem conexão, a ficha fica de pé).
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) => {
      setChecked(formData.get("value") === "on");
      return action(prev, formData);
    }),
    initialActionState,
  );
  const id = useId();
  return (
    <form action={formAction} className="grid gap-2">
      <OptOutBox id={id} checked={checked} who={who} />
      <p id={`${id}-hint`} className="text-muted-foreground text-sm text-pretty">
        {checked
          ? "Os avisos não oferecem mensagem nem ligação para esta pessoa. Fale pessoalmente."
          : "Marque quando a pessoa pedir para não ser procurada pela academia por mensagem ou ligação."}
      </p>
      <FormMessage state={state} />
    </form>
  );
}

/** A caixa em si: marcar envia o formulário ("on" marca; sem o campo, desmarca). */
function OptOutBox({ id, checked, who }: { id: string; checked: boolean; who: string }) {
  const { pending } = useFormStatus();
  return (
    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-[0.9375rem] font-semibold">
      <input
        type="checkbox"
        name="value"
        value="on"
        checked={checked}
        disabled={pending}
        aria-describedby={`${id}-hint`}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="accent-primary size-5 shrink-0 cursor-pointer"
      />
      <span>
        Não contatar pelo app (mensagem ou ligação)
        <span className="sr-only">: {who}</span>
        {pending ? (
          <span className="text-muted-foreground ml-2 text-sm font-normal" role="status">
            Salvando…
          </span>
        ) : null}
      </span>
    </label>
  );
}
