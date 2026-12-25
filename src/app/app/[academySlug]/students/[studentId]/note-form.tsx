"use client";

import { useActionState } from "react";

import { FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { addNoteAction } from "@/features/students/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type Props = { slug: string; studentId: string };

/**
 * Nova observação privada. Depois do envio o React limpa o campo, que para até a resposta: o que se
 * escrevesse nele sairia junto, e a observação gravada não se corrige. Em erro (também sem conexão), o
 * texto volta e o erro fica no formulário.
 */
export function NoteForm({ slug, studentId }: Props) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(addNoteAction.bind(null, slug, studentId), ["body"]),
    initialActionState,
  );

  return (
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <FormFields locked={pending} legend="Observação">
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
      </FormFields>
      <SubmitButton pendingLabel="Registrando…" sending={pending} className="justify-self-start">
        Registrar observação
      </SubmitButton>
    </form>
  );
}
