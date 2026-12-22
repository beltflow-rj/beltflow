"use client";

import { Eraser } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { ConfirmAction } from "@/components/portal-access/confirm-action";
import {
  PLACEMENT_LABELS,
  PLACEMENTS,
  type Placement,
  RESULT_NOTES_MAX,
} from "@/lib/championships/domain";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { type FormAction, formKey } from "./types";

/**
 * O resultado de uma inscrição: ouro, prata, bronze, participou, desclassificado ou não
 * compareceu, com uma observação curta. Só a partir do primeiro dia do evento (a tela esconde
 * antes; o banco recusa de novo).
 */
export function ResultForm({
  action,
  idPrefix,
  placement,
  notes,
  athleteName,
}: {
  action: FormAction;
  idPrefix: string;
  placement: Placement | null;
  notes: string | null;
  athleteName: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["placement", "notes"]),
    initialActionState,
  );
  const values = state.status === "error" ? state.values : undefined;
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-3">
      <FormMessage state={state} />
      <SelectField
        name="placement"
        id={`${idPrefix}-placement`}
        label={`Resultado de ${athleteName}`}
        required
        defaultValue={values?.placement ?? placement ?? ""}
        errors={err("placement")}
      >
        <option value="" disabled>
          Escolha o resultado
        </option>
        {PLACEMENTS.map((p) => (
          <option key={p} value={p}>
            {PLACEMENT_LABELS[p]}
          </option>
        ))}
      </SelectField>
      <TextareaField
        name="notes"
        id={`${idPrefix}-result-notes`}
        label="Observação (opcional)"
        hint={`Até ${RESULT_NOTES_MAX} caracteres. Só a equipe vê.`}
        maxLength={RESULT_NOTES_MAX}
        rows={2}
        defaultValue={values?.notes ?? notes ?? ""}
        errors={err("notes")}
      />
      <div>
        <SubmitButton pendingLabel="Salvando…">Salvar resultado</SubmitButton>
      </div>
    </form>
  );
}

/** Apagar o resultado (volta a inscrição para "sem resultado"), em dois passos: a observação some junto. */
export function ClearResultForm({
  action,
  athleteName,
}: {
  action: FormAction;
  athleteName: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  return (
    <div className="grid gap-2">
      <FormMessage state={state} />
      <div>
        <ConfirmAction
          question={`Apagar o resultado de ${athleteName}? A observação some junto.`}
          confirmLabel="Confirmar e apagar"
          pendingLabel="Apagando…"
          action={formAction}
        >
          <Eraser aria-hidden />
          Apagar resultado<span className="sr-only"> de {athleteName}</span>
        </ConfirmAction>
      </div>
    </div>
  );
}
