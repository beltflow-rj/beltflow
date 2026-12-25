"use client";

import { UserRoundPen } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, focusReply, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import { updateGuardianLinkAction } from "@/features/students/actions";
import type { StudentDetail } from "@/lib/data/students";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { type GuardianRelationship, RELATIONSHIP_LABELS } from "@/lib/students/domain";

import { CancelButton } from "./confirm-step";

const RELATIONSHIPS = Object.keys(RELATIONSHIP_LABELS) as GuardianRelationship[];

/**
 * Responsável legal é quem decide pelo menor (inclusive sobre a foto e o uso dos dados). No vínculo
 * novo a caixa começa desmarcada: é uma afirmação que a equipe faz de propósito, não um padrão.
 */
export const LEGAL_GUARDIAN_LABEL =
  "É responsável legal pelo aluno (pai, mãe ou quem tem a guarda)";

export function RelationshipOptions() {
  return (
    <>
      <option value="">Escolha o parentesco</option>
      {RELATIONSHIPS.map((r) => (
        <option key={r} value={r}>
          {RELATIONSHIP_LABELS[r]}
        </option>
      ))}
    </>
  );
}

type Props = {
  slug: string;
  studentId: string;
  guardian: StudentDetail["guardians"][number];
  /** Único responsável legal de menor ativo: o banco recusa tirar a marca, e a caixa não aparece. */
  keepLegal: boolean;
};

/** Corrige o parentesco e a marca de responsável legal de quem já está vinculado, no próprio lugar. */
export function RelationshipStep({ slug, studentId, guardian, keepLegal }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(updateGuardianLinkAction.bind(null, slug, studentId), [
      "relationship",
      "isLegal",
    ]),
    initialActionState,
  );
  // A resposta em que o passo foi aberto: uma nova o fecha, menos a de erro.
  const [openedAt, setOpenedAt] = useState<ActionState | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Salvou: o botão de envio sumiu com o formulário, e o foco volta para o que o abriu.
  useEffect(() => {
    if (state.status === "success") focusReply(triggerRef.current);
  }, [state]);
  const descriptionId = useId();
  const selectId = `relationship-${guardian.id}`;
  const { error, dismiss, message } = useFormError(state, () =>
    state.fieldErrors?.relationship ? document.getElementById(selectId) : null,
  );
  const open = openedAt !== null && (openedAt === state || error !== null);
  const relationship = error?.values?.relationship ?? guardian.relationship;
  const isLegal = error?.values ? error.values.isLegal === "on" : guardian.isLegal;

  function show() {
    flushSync(() => setOpenedAt(state));
    document.getElementById(selectId)?.focus();
  }

  function cancel() {
    flushSync(() => {
      dismiss();
      setOpenedAt(null);
    });
    triggerRef.current?.focus();
  }

  if (!open)
    return (
      <div className="grid gap-3">
        {state.status === "success" ? <FormMessage state={state} /> : null}
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 w-fit rounded-full px-4"
          aria-label={`Mudar parentesco de ${guardian.fullName}`}
          onClick={show}
        >
          <UserRoundPen aria-hidden />
          Mudar parentesco
        </Button>
      </div>
    );

  return (
    <form action={formAction} noValidate className="bg-muted/40 grid gap-3 rounded-2xl p-4">
      {message}
      <input type="hidden" name="guardianId" value={guardian.id} />
      {/* <select> nativo só lê o padrão ao montar: a key remonta com o valor enviado. */}
      <SelectField
        key={`relationship:${relationship}`}
        id={selectId}
        name="relationship"
        label="Parentesco"
        defaultValue={relationship}
        errors={error?.fieldErrors?.relationship}
      >
        <RelationshipOptions />
      </SelectField>
      {keepLegal ? (
        <input type="hidden" name="isLegal" value="on" />
      ) : (
        <CheckboxField
          id={`is-legal-${guardian.id}`}
          name="isLegal"
          label={LEGAL_GUARDIAN_LABEL}
          defaultChecked={isLegal}
        />
      )}
      <p id={descriptionId} className="text-sm">
        Se algo mudar, um convite do portal ainda pendente deixa de valer, e este vínculo precisa
        ser conferido de novo, em Editar, para o responsável ver o aluno no portal.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Salvando…" aria-describedby={descriptionId}>
          Salvar parentesco
        </SubmitButton>
        <CancelButton onClick={cancel} />
      </div>
    </form>
  );
}
