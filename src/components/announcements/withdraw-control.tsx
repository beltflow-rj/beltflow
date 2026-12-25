"use client";

import { PinOff } from "lucide-react";
import { useActionState } from "react";

import { useReportRow } from "@/components/app/row-results";
import { useFormError } from "@/components/forms/form-parts";
import { ConfirmAction } from "@/components/portal-access/confirm-action";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/** "Tirar do mural", em dois passos. O recado sai da lista: a resposta fica no RowResults dela. */
export function WithdrawControl({
  announcementId,
  title,
  action,
}: {
  announcementId: string;
  title: string;
  action: (prev: ActionState) => Promise<ActionState>;
}) {
  const report = useReportRow();
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev, formData) => {
    const next = await settledAction(action)(prev, formData);
    report(announcementId, next);
    return next;
  }, initialActionState);
  const { message } = useFormError(state);
  return (
    <>
      <ConfirmAction
        triggerAriaLabel={`Tirar do mural: ${title}`}
        question="Quem abrir o portal a partir de agora não vê mais o recado. Para publicar de novo, só escrevendo outro."
        confirmLabel="Tirar do mural"
        pendingLabel="Tirando…"
        action={formAction}
      >
        <PinOff aria-hidden />
        Tirar do mural
      </ConfirmAction>
      <div className="w-full empty:hidden">{message}</div>
    </>
  );
}
