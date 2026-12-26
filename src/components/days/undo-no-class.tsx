"use client";

import { Undo2 } from "lucide-react";
import { useActionState } from "react";

import { useReportRow } from "@/components/app/row-results";
import { ConfirmStep } from "@/components/classes/class-confirm-step";
import { type UndoneReply, useReportUndone } from "@/components/days/no-class-desk";
import { FormMessage } from "@/components/forms/form-parts";
import { type NoClassPeriod, rangeText } from "@/lib/days/domain";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";

/** "Desfazer" de um registro de dias sem aula, em dois passos. Desfeito, a resposta fica no RowResults da lista. */
export function UndoNoClass({
  period,
  action,
}: {
  period: NoClassPeriod;
  action: (prev: ActionState) => Promise<ActionState>;
}) {
  const days = period.startsOn !== period.endsOn;
  const reportUndone = useReportUndone();
  const report = useReportRow();
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev) => {
    const next = await settleFormAction(() => action(prev));
    const back = days && next.status === "success";
    report(period.id, back ? { ...next, data: { severalDays: true } satisfies UndoneReply } : next);
    if (back) reportUndone(period);
    return next;
  }, initialActionState);
  return (
    <div className="grid gap-2">
      <ConfirmStep
        action={formAction}
        triggerAriaLabel={`Desfazer: sem aula ${rangeText(period.startsOn, period.endsOn)}`}
        confirmLabel="Desfazer"
        pendingLabel="Desfazendo…"
        description={
          days
            ? "Os dias voltam a contar como de aula, e podem aparecer em Aulas sem chamada. Para voltar só alguns, desfaça e registre de novo os que continuam sem aula: as datas voltam ao formulário."
            : "O dia volta a contar como de aula, e pode aparecer em Aulas sem chamada."
        }
      >
        <Undo2 aria-hidden />
        Desfazer
      </ConfirmStep>
      {state.status === "error" ? <FormMessage state={state} /> : null}
    </div>
  );
}
