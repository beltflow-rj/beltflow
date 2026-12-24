"use client";

import { useActionState, useState } from "react";

import { CopyField } from "@/components/copy-field";
import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { createAcademyAction, type CreateAcademyState } from "@/features/platform/actions";
import { initialActionState, settledAction } from "@/lib/forms";
import { suggestSlug } from "@/lib/validations/schemas";

import { useReplacedInvites } from "./replaced-invites";

export function CreateAcademyForm() {
  const [state, action] = useActionState<CreateAcademyState, FormData>(
    settledAction(createAcademyAction, ["name", "slug", "ownerEmail"]),
    initialActionState,
  );
  const { replaced } = useReplacedInvites();
  const created = state.status === "success" ? state.data : undefined;
  const linkReplaced = created !== undefined && replaced.includes(created.academyId);
  const formKey = state.status === "success" ? state.data?.inviteUrl : "form";

  return (
    <div className="grid gap-4">
      {linkReplaced ? (
        <p role="status" className="text-muted-foreground text-sm text-pretty">
          Você pediu outro convite para a academia que acabou de criar. O link que estava aqui pode
          não valer mais: use o mais novo, em “Donos que ainda não entraram”.
        </p>
      ) : (
        <>
          <FormMessage state={state} />
          {created ? (
            <CopyField
              label={`Convite de dono para ${created.ownerEmail}`}
              value={created.inviteUrl}
            />
          ) : null}
        </>
      )}
      <form key={formKey} action={action} className="grid gap-4" noValidate>
        <AcademyFields state={state} />
        <SubmitButton pendingLabel="Criando…">Criar academia</SubmitButton>
      </form>
    </div>
  );
}

/**
 * Os campos, com o identificador sugerido pelo nome até alguém mexer nele. Ficam dentro do form, que
 * troca de chave a cada academia criada: o próximo cadastro começa vazio, com a sugestão ligada.
 */
function AcademyFields({ state }: { state: CreateAcademyState }) {
  const typed = state.status === "error" ? state.values : undefined;
  const [slug, setSlug] = useState(typed?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(slug !== suggestSlug(typed?.name ?? ""));
  return (
    <>
      <Field
        name="name"
        label="Nome da academia"
        required
        defaultValue={typed?.name}
        onChange={(e) => {
          if (!slugTouched) setSlug(suggestSlug(e.currentTarget.value));
        }}
        errors={state.fieldErrors?.name}
      />
      <Field
        name="slug"
        label="Identificador na URL"
        required
        value={slug}
        onChange={(e) => {
          setSlugTouched(true);
          setSlug(e.currentTarget.value);
        }}
        hint="Ex.: academia-sao-jorge. Não pode ser alterado depois."
        errors={state.fieldErrors?.slug}
      />
      <Field
        name="ownerEmail"
        label="E-mail do dono (mestre)"
        type="email"
        inputMode="email"
        required
        defaultValue={typed?.ownerEmail}
        errors={state.fieldErrors?.ownerEmail}
      />
    </>
  );
}
