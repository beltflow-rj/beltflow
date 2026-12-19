"use client";

import { useActionState, useState } from "react";

import { CopyField } from "@/components/copy-field";
import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  changeMemberRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInvitationAction,
} from "@/features/team/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { type AcademyRole, ROLE_LABELS } from "@/lib/permissions/roles";

function RoleSelect({
  id,
  roles,
  defaultValue,
  errors,
}: {
  id: string;
  roles: AcademyRole[];
  defaultValue?: string;
  errors?: string[];
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>Papel</Label>
      <Select
        name="role"
        defaultValue={defaultValue ?? (roles.includes("instructor") ? "instructor" : roles[0])}
      >
        <SelectTrigger
          id={id}
          className="h-11 w-full"
          aria-invalid={errors?.length ? true : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {roles.map((r) => (
            <SelectItem key={r} value={r}>
              {ROLE_LABELS[r]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {errors?.length ? <p className="text-destructive text-xs">{errors.join(" ")}</p> : null}
    </div>
  );
}

export function InviteForm({ slug, roles }: { slug: string; roles: AcademyRole[] }) {
  const [state, action] = useActionState<ActionState<{ inviteUrl: string }>, FormData>(
    settledAction(inviteMemberAction.bind(null, slug), ["email", "role"]),
    initialActionState,
  );
  // Remonta o formulário após sucesso para limpar os campos.
  const formKey = state.status === "success" ? state.data?.inviteUrl : "form";

  return (
    <div className="grid gap-4">
      <FormMessage state={state} />
      {state.status === "success" && state.data ? (
        <CopyField label="Link de convite" value={state.data.inviteUrl} />
      ) : null}
      <form key={formKey} action={action} className="grid gap-4" noValidate>
        <Field
          name="email"
          label="E-mail da pessoa"
          type="email"
          inputMode="email"
          autoComplete="off"
          required
          defaultValue={state.status === "error" ? state.values?.email : undefined}
          errors={state.fieldErrors?.email}
        />
        <RoleSelect
          id="invite-role"
          roles={roles}
          defaultValue={state.status === "error" ? state.values?.role : undefined}
          errors={state.fieldErrors?.role}
        />
        <SubmitButton pendingLabel="Gerando convite…">Gerar convite</SubmitButton>
      </form>
    </div>
  );
}

export function MemberActions({
  slug,
  membershipId,
  memberName,
  currentRole,
  roles,
}: {
  slug: string;
  membershipId: string;
  memberName: string;
  currentRole: AcademyRole;
  roles: AcademyRole[];
}) {
  const [roleState, roleAction] = useActionState<ActionState, FormData>(
    settledAction(changeMemberRoleAction.bind(null, slug)),
    initialActionState,
  );
  const [removeState, removeAction] = useActionState<ActionState, FormData>(
    settledAction(removeMemberAction.bind(null, slug)),
    initialActionState,
  );
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-col items-start gap-2 lg:items-end">
      <div className="flex flex-wrap items-end gap-2 lg:justify-end">
        <form action={roleAction} className="flex items-end gap-2">
          <input type="hidden" name="membershipId" value={membershipId} />
          <Select name="role" defaultValue={currentRole}>
            <SelectTrigger className="h-11 w-40" aria-label={`Papel de ${memberName}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SubmitButton variant="outline" className="h-11" pendingLabel="Salvando…">
            Salvar
          </SubmitButton>
        </form>
        {confirming ? (
          <form action={removeAction} className="flex items-center gap-2">
            <input type="hidden" name="membershipId" value={membershipId} />
            <SubmitButton variant="destructive" className="h-11" pendingLabel="Removendo…">
              Confirmar remoção
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </Button>
          </form>
        ) : (
          <Button
            type="button"
            variant="destructive"
            className="h-11"
            onClick={() => setConfirming(true)}
            aria-label={`Remover ${memberName}`}
          >
            Remover
          </Button>
        )}
      </div>
      <FormMessage state={roleState} />
      <FormMessage state={removeState} />
    </div>
  );
}

export function RevokeInvitationButton({
  slug,
  invitationId,
  email,
}: {
  slug: string;
  invitationId: string;
  email: string;
}) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(revokeInvitationAction.bind(null, slug)),
    initialActionState,
  );
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="invitationId" value={invitationId} />
      <SubmitButton
        variant="outline"
        className="h-11"
        pendingLabel="Revogando…"
        aria-label={`Revogar convite de ${email}`}
      >
        Revogar
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
