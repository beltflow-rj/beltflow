"use client";

import { Eraser } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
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

/** Apagar o resultado (volta a inscrição para "sem resultado"). */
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
    <form action={formAction} className="grid gap-2">
      <FormMessage state={state} />
      <div>
        <SubmitButton
          variant="ghost"
          pendingLabel="Apagando…"
          className="text-muted-foreground h-11 rounded-full px-4"
        >
          <Eraser aria-hidden />
          Apagar resultado<span className="sr-only"> de {athleteName}</span>
        </SubmitButton>
      </div>
    </form>
  );
}
