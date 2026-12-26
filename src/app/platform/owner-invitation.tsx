"use client";

import { MailPlus } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useReportRow } from "@/components/app/row-results";
import { CopyField } from "@/components/copy-field";
import {
  Field,
  FormMessage,
  focusReply,
  SubmitButton,
  useFormError,
} from "@/components/forms/form-parts";
import { CancelButton } from "@/components/portal-access/confirm-action";
import { Button } from "@/components/ui/button";
import { type OwnerInviteState, reissueOwnerInvitationAction } from "@/features/platform/actions";
import { initialActionState, settledAction } from "@/lib/forms";
import { TEAM_INVITATION_DAYS } from "@/lib/invitations";

import { useReplacedInvites } from "./replaced-invites";

/** Resposta perdida: aqui repetir não estraga nada, porque só o último link vale. */
const UNANSWERED =
  "Não recebemos a resposta do servidor. Confira a conexão e gere outro convite: só o último link vale.";

/**
 * "Gerar novo convite" do dono que ainda não entrou. O e-mail vem preenchido e dá para corrigir: às
 * vezes o convite nunca chegou porque ele estava errado. O convite gerado fecha o passo e mostra o
 * link, uma vez só; o erro deixa o passo aberto, com o que foi digitado.
 */
export function ReissueOwnerInvitation({
  academyId,
  academyName,
  email,
}: {
  academyId: string;
  academyName: string;
  /** O e-mail do convite atual; null quando não há nenhum. */
  email: string | null;
}) {
  const report = useReportRow();
  const { replace } = useReplacedInvites();
  const [state, action] = useActionState<OwnerInviteState, FormData>(async (prev, formData) => {
    const reissue = settledAction(reissueOwnerInvitationAction.bind(null, academyId), [
      "ownerEmail",
    ]);
    const next = await reissue(prev, formData);
    // Sem resposta, o convite pode ter sido trocado: na dúvida, o link anterior sai da tela.
    if (next.status === "success" || next.unanswered) replace(academyId);
    report(academyId, { ...next, message: `${academyName}: ${next.message}` });
    return next.unanswered ? { ...next, message: UNANSWERED } : next;
  }, initialActionState);
  // A resposta em que o passo foi aberto: uma nova o fecha, menos a de erro.
  const [openedAt, setOpenedAt] = useState<OwnerInviteState | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const descriptionId = useId();
  const fieldId = `owner-email-${academyId}`;
  const { error, dismiss, message } = useFormError(state, () =>
    state.fieldErrors?.ownerEmail ? document.getElementById(fieldId) : null,
  );
  const open = openedAt !== null && (openedAt === state || error !== null);

  // O botão de envio some com o passo: o foco vai para o link novo.
  useEffect(() => {
    if (state.status === "success") focusReply(resultRef.current);
  }, [state]);

  function show() {
    flushSync(() => setOpenedAt(state));
    document.getElementById(fieldId)?.focus();
  }

  function cancel() {
    dismiss();
    flushSync(() => setOpenedAt(null));
    triggerRef.current?.focus();
  }

  return (
    <div className="grid min-w-0 gap-3">
      {state.status === "success" && state.data ? (
        <div ref={resultRef} tabIndex={-1} className="grid gap-3 rounded-lg">
          <FormMessage state={state} />
          <CopyField
            label={`Link do convite para ${state.data.ownerEmail}`}
            value={state.data.inviteUrl}
          />
        </div>
      ) : null}
      {open ? (
        <form action={action} noValidate className="bg-muted/40 grid gap-3 rounded-2xl p-4">
          {message}
          <Field
            id={fieldId}
            name="ownerEmail"
            label="E-mail do dono"
            type="email"
            inputMode="email"
            autoComplete="off"
            required
            defaultValue={error?.values?.ownerEmail ?? email ?? ""}
            errors={error?.fieldErrors?.ownerEmail}
          />
          <p id={descriptionId} className="text-sm text-pretty">
            O convite vale por {TEAM_INVITATION_DAYS} dias, só para este e-mail. Se outro link já
            foi enviado, ele deixa de funcionar na hora.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Gerando convite…" aria-describedby={descriptionId}>
              Gerar novo convite
            </SubmitButton>
            <CancelButton onClick={cancel} />
          </div>
        </form>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 w-fit rounded-full px-4"
          aria-label={`Gerar novo convite para o dono de ${academyName}`}
          onClick={show}
        >
          <MailPlus aria-hidden />
          Gerar novo convite
        </Button>
      )}
    </div>
  );
}
