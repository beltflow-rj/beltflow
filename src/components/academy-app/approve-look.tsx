"use client";

import { Check } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/** O dono aprova o que está vendo: a versão e a hora dela vão junto, e o banco recusa se mudou. */
export function ApproveLook({
  action,
  lookId,
  seenAt,
}: {
  action: FormAction;
  lookId: string;
  seenAt: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  return (
    <form action={formAction} className="grid gap-3">
      <FormMessage state={state} />
      <input type="hidden" name="lookId" value={lookId} />
      <input type="hidden" name="seenAt" value={seenAt} />
      <SubmitButton variant="action" pendingLabel="Aprovando…" className="w-full sm:w-fit">
        <Check aria-hidden />
        Aprovar
      </SubmitButton>
    </form>
  );
}
