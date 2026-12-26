"use client";

import { useActionState, useId, useState } from "react";

import { useReportRow } from "@/components/app/row-results";
import { CopyField } from "@/components/copy-field";
import { Field, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { ConfirmAction } from "@/components/portal-access/confirm-action";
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
import { type ActionState, formKey, initialActionState, settledAction } from "@/lib/forms";
import { type AcademyRole, ROLE_LABELS } from "@/lib/permissions/roles";

import { removeMemberNote, roleChangeNote } from "./view";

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
  const [state, action, pending] = useActionState<ActionState<{ inviteUrl: string }>, FormData>(
    settledAction(inviteMemberAction.bind(null, slug), ["email", "role"]),
    initialActionState,
  );
  // Remonta depois do sucesso, para limpar os campos, e depois do erro, para o papel escolhido não
  // voltar sozinho para "Professor".
  const key = state.status === "success" ? state.data?.inviteUrl : formKey(state);

  return (
    <div className="grid gap-4">
      <FormMessage state={state} />
      {state.status === "success" && state.data ? (
        <CopyField label="Link de convite" value={state.data.inviteUrl} />
      ) : null}
      <form key={key} action={action} className="grid gap-4" noValidate>
        <FormFields locked={pending} legend="Dados do convite">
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
        </FormFields>
        <SubmitButton pendingLabel="Gerando convite…" sending={pending}>
          Gerar convite
        </SubmitButton>
      </form>
    </div>
  );
}

/** O papel de quem já está na equipe, com o que se perde na troca dito antes de salvar. */
function RoleForm({
  membershipId,
  memberName,
  currentRole,
  startRole,
  approves,
  recordsPayments,
  roles,
  action,
}: {
  membershipId: string;
  memberName: string;
  currentRole: AcademyRole;
  /** O papel que o seletor mostra ao abrir: o atual ou, depois de um erro, o que foi escolhido. */
  startRole: AcademyRole;
  approves: boolean;
  recordsPayments: boolean;
  roles: AcademyRole[];
  action: (formData: FormData) => void;
}) {
  const [role, setRole] = useState(startRole);
  const noteId = useId();
  const note = roleChangeNote({ from: currentRole, to: role, approves, recordsPayments });
  return (
    <form action={action}>
      <input type="hidden" name="membershipId" value={membershipId} />
      {/* Em 320 px não cabem lado a lado: "Salvar" desce, em vez de passar da borda do cartão. */}
      <div className="flex flex-wrap items-end gap-2">
        <Select name="role" value={role} onValueChange={(next) => setRole(next as AcademyRole)}>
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
        <SubmitButton
          variant="outline"
          className="h-11"
          pendingLabel="Salvando…"
          aria-describedby={note ? noteId : undefined}
        >
          Salvar
        </SubmitButton>
      </div>
      <div aria-live="polite">
        {note ? (
          <p id={noteId} className="bg-warning-soft mt-2 rounded-2xl px-4 py-3 text-sm text-pretty">
            {note}
          </p>
        ) : null}
      </div>
    </form>
  );
}

type RowAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/** A linha pode sair da lista com a resposta: ela também vai para o RowResults do cartão. */
function reporting(action: RowAction, report: (next: ActionState) => void): RowAction {
  return async (prev, formData) => {
    const next = await action(prev, formData);
    report(next);
    return next;
  };
}

export function MemberActions({
  slug,
  membershipId,
  memberName,
  currentRole,
  approves,
  recordsPayments,
  roles,
}: {
  slug: string;
  membershipId: string;
  memberName: string;
  currentRole: AcademyRole;
  /** Tem a marca "Aprova graduações". */
  approves: boolean;
  /** Tem a marca "Registra pagamentos". */
  recordsPayments: boolean;
  roles: AcademyRole[];
}) {
  const report = useReportRow();
  const [roleState, roleAction] = useActionState<ActionState, FormData>(
    reporting(settledAction(changeMemberRoleAction.bind(null, slug), ["role"]), (next) =>
      report(membershipId, next),
    ),
    initialActionState,
  );
  const [removeState, removeAction] = useActionState<ActionState, FormData>(
    reporting(settledAction(removeMemberAction.bind(null, slug)), (next) =>
      report(membershipId, next),
    ),
    initialActionState,
  );
  const chosen = roles.find((r) => r === roleState.values?.role);

  return (
    <div className="flex flex-col items-start gap-2 lg:items-end">
      <div className="flex flex-wrap items-start gap-2 lg:justify-end">
        <RoleForm
          // O seletor volta ao valor de quando montou a cada envio: remontado, ele mostra o papel que
          // vale agora ou, no erro, o que a pessoa tinha escolhido.
          key={`${currentRole}:${formKey(roleState)}`}
          membershipId={membershipId}
          memberName={memberName}
          currentRole={currentRole}
          startRole={roleState.status === "error" && chosen ? chosen : currentRole}
          approves={approves}
          recordsPayments={recordsPayments}
          roles={roles}
          action={roleAction}
        />
        <ConfirmAction
          triggerAriaLabel={`Remover ${memberName}`}
          question={removeMemberNote(memberName, currentRole)}
          confirmLabel="Confirmar remoção"
          pendingLabel="Removendo…"
          action={removeAction}
          fields={{ membershipId }}
        >
          Remover
        </ConfirmAction>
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
  const report = useReportRow();
  const [state, action] = useActionState<ActionState, FormData>(
    reporting(settledAction(revokeInvitationAction.bind(null, slug)), (next) =>
      report(invitationId, next),
    ),
    initialActionState,
  );
  return (
    <div className="grid min-w-0 gap-2">
      <ConfirmAction
        triggerAriaLabel={`Revogar convite de ${email}`}
        question="Revogar o convite? O link deixa de funcionar na hora."
        confirmLabel="Confirmar revogação"
        pendingLabel="Revogando…"
        action={action}
        fields={{ invitationId }}
      >
        Revogar
      </ConfirmAction>
      <FormMessage state={state} />
    </div>
  );
}
