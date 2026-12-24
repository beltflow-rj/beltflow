"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { addNoteAction } from "@/features/students/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type Props = { slug: string; studentId: string };

/**
 * Nova observação privada. Depois do envio o React limpa o campo; em erro (também sem conexão), o
 * texto volta e o erro fica no formulário.
 */
export function NoteForm({ slug, studentId }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(addNoteAction.bind(null, slug, studentId), ["body"]),
    initialActionState,
  );

  return (
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <TextareaField
        id="note-body"
        name="body"
        label="Nova observação"
        // Sem maxLength: o navegador cortaria o texto colado sem avisar. Quem recusa é o servidor.
        hint="Até 2.000 caracteres. Fica na ficha e não pode ser editada nem apagada. Não registre dados de saúde."
        required
        rows={3}
        defaultValue={state.status === "error" ? (state.values?.body ?? "") : ""}
        errors={state.fieldErrors?.body}
      />
      <SubmitButton pendingLabel="Registrando…" className="justify-self-start">
        Registrar observação
      </SubmitButton>
    </form>
  );
}
