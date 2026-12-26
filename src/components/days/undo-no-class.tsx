"use client";

import { Undo2 } from "lucide-react";
import { useActionState } from "react";

import { useReportRow } from "@/components/app/row-results";
import { ConfirmStep } from "@/components/classes/class-confirm-step";
import { FormMessage } from "@/components/forms/form-parts";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";

/** "Desfazer" de um registro de dias sem aula, em dois passos. Desfeito, a resposta fica no RowResults da lista. */
export function UndoNoClass({
  rowId,
  action,
  when,
}: {
  rowId: string;
  action: (prev: ActionState) => Promise<ActionState>;
  /** "de 24/12 a 01/01". */
  when: string;
}) {
  const report = useReportRow();
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev) => {
    const next = await settleFormAction(() => action(prev));
    report(rowId, next);
    return next;
  }, initialActionState);
  return (
    <div className="grid gap-2">
      <ConfirmStep
        action={formAction}
        triggerAriaLabel={`Desfazer: sem aula ${when}`}
        confirmLabel="Desfazer"
        pendingLabel="Desfazendo…"
        description="Os dias voltam a contar como de aula, e podem aparecer em Aulas sem chamada."
      >
        <Undo2 aria-hidden />
        Desfazer
      </ConfirmStep>
      {state.status === "error" ? <FormMessage state={state} /> : null}
    </div>
  );
}
