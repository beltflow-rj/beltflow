"use client";

import { Check, KeyRound, Link2, MailPlus, MessageSquareText, UserX, XCircle } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useState } from "react";

import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ConfirmAction } from "./confirm-action";
import {
  isExpired,
  type PortalAccessState,
  portalAccessDetail,
  portalAccessLabel,
  type PortalFormAction,
  type PortalInviteBlock,
  type PortalInviteData,
  portalInviteMessage,
  type PortalKind,
  portalSuspension,
  PORTAL_MINOR_TEXT,
} from "./view";

export type PortalAccessActions = {
  invite: PortalFormAction<PortalInviteData>;
  revokeInvitation: PortalFormAction;
  revokeAccess: PortalFormAction;
};

type Props = {
  academyName: string;
  kind: PortalKind;
  access: PortalAccessState;
  timeZone: string;
  /** Agora (ISO), vindo do servidor: a tela e o servidor concordam sobre o que venceu. */
  now: string;
  /** Sem as ações (professor): só a situação. */
  actions: PortalAccessActions | null;
  block: PortalInviteBlock;
  /** Onde preencher o e-mail quando falta (a edição do cadastro). */
  editHref?: string;
  /** O e-mail do cadastro, o único que aceita o convite (só a equipe vê; na mensagem vai mascarado). */
  email?: string | null;
  /**
   * Aluno menor acompanhado no portal por um responsável legal conferido e com acesso ativo: a
   * situação diz isso, em vez de "Sem acesso".
   */
  followedByGuardian?: boolean;
};

function toneOf(access: PortalAccessState, now: Date, followed: boolean): StatusTone {
  if (access.state === "active" || (access.state === "none" && followed)) return "active";
  if (access.state === "pending") return isExpired(access.expiresAt, now) ? "paused" : "info";
  return "inactive";
}

const FOLLOWED_LABEL = "Acompanhado pelo responsável";
const FOLLOWED_DETAIL =
  "Um responsável legal, com o vínculo conferido pela academia, acompanha este aluno pelo portal.";

const SUSPENDED_LABEL = "Acesso suspenso";
const SUSPENDED_TEXTS = {
  inactive: {
    detail:
      "O portal fica fechado enquanto o aluno estiver cancelado ou arquivado. A conta continua ligada: se ele voltar, o acesso volta sozinho.",
    revoke:
      "Revogar o acesso? A conta deixa de estar ligada ao aluno. Se ele voltar, só com um convite novo.",
  },
  // Só acontece com a data de nascimento corrigida depois do aceite.
  minor: {
    detail:
      "Pela data de nascimento, o aluno é menor, e quem acompanha é o responsável. A conta continua ligada, mas não abre o portal. Se a data estiver errada, corrija o cadastro.",
    revoke:
      "Revogar o acesso? A conta deixa de estar ligada ao aluno. Quando ele fizer 18 anos, só com um convite novo.",
  },
} as const;

/** Botão de copiar com retorno falado ("Link copiado."). */
function CopyButton({
  value,
  label,
  done,
  icon,
}: {
  value: string;
  label: string;
  done: string;
  icon: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
      setFailed(true);
    }
  }

  return (
    <div className="grid gap-1">
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full justify-center rounded-full px-4 sm:w-auto"
        onClick={copy}
      >
        {copied ? <Check aria-hidden /> : icon}
        {copied ? "Copiado" : label}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? done : failed ? "Não foi possível copiar. Selecione o texto e copie à mão." : ""}
      </span>
    </div>
  );
}

/**
 * O "Acesso ao portal" de uma ficha (aluno adulto ou responsável): a situação, "Convidar", o link e
 * a mensagem prontos para copiar (aparecem uma vez só, logo depois de criar) e as revogações, com
 * confirmação. O banco confere tudo de novo (papel, idade, e-mail, academia).
 */
export function PortalAccessPanel({
  academyName,
  kind,
  access,
  timeZone,
  now,
  actions,
  block,
  editHref,
  email,
  followedByGuardian = false,
}: Props) {
  const nowDate = new Date(now);
  const [inviteState, inviteAction] = useActionState<ActionState<PortalInviteData>, FormData>(
    settledAction(actions?.invite ?? (async () => initialActionState)),
    initialActionState,
  );
  const [revokeInviteState, revokeInviteAction] = useActionState<ActionState, FormData>(
    settledAction(actions?.revokeInvitation ?? (async () => initialActionState)),
    initialActionState,
  );
  const [revokeAccessState, revokeAccessAction] = useActionState<ActionState, FormData>(
    settledAction(actions?.revokeAccess ?? (async () => initialActionState)),
    initialActionState,
  );
  const [last, setLast] = useState<"invite" | "revokeInvite" | "revokeAccess" | null>(null);

  const created =
    last === "invite" && inviteState.status === "success" ? inviteState.data?.inviteUrl : null;
  const message = created
    ? portalInviteMessage(academyName, kind, created, {
        email,
        expiresAt: inviteState.data?.expiresAt ?? null,
        timeZone,
      })
    : null;
  const expired = access.state === "pending" && isExpired(access.expiresAt, nowDate);
  // Só o menor (sem conta própria) aparece como acompanhado pelo responsável.
  const followed = followedByGuardian && block === "minor" && access.state === "none";
  // Cancelar, arquivar ou virar menor fecha o portal na hora, sem desligar a conta.
  const suspension = portalSuspension(access, block);
  const suspended = suspension ? SUSPENDED_TEXTS[suspension] : null;
  const inviteEmail = email?.trim();
  const canInvite = actions !== null && block === null && (access.state === "none" || expired);
  const lastState =
    last === "invite"
      ? inviteState
      : last === "revokeInvite"
        ? revokeInviteState
        : last === "revokeAccess"
          ? revokeAccessState
          : null;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <StatusPill tone={suspended ? "paused" : toneOf(access, nowDate, followed)}>
          {followed
            ? FOLLOWED_LABEL
            : suspended
              ? SUSPENDED_LABEL
              : portalAccessLabel(access, nowDate)}
        </StatusPill>
        <p className="text-muted-foreground text-sm text-pretty">
          {followed
            ? FOLLOWED_DETAIL
            : suspended
              ? suspended.detail
              : portalAccessDetail(access, kind, timeZone, nowDate)}
        </p>
      </div>

      {block === "minor" && !suspended ? (
        <p className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm">
          <KeyRound className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{PORTAL_MINOR_TEXT}</span>
        </p>
      ) : null}

      {block === "inactive" && access.state !== "active" ? (
        <p className="text-muted-foreground text-sm">
          {access.state === "pending" && !expired
            ? "O convite não funciona enquanto o aluno estiver cancelado ou arquivado."
            : "Aluno cancelado ou arquivado não recebe convite para o portal."}
        </p>
      ) : null}

      {block === "no_email" && actions !== null && access.state !== "active" ? (
        <div className="bg-warning-soft grid gap-2 rounded-2xl px-4 py-3 text-sm">
          <p>
            O convite só vale para o e-mail do cadastro, e{" "}
            {kind === "student" ? "este aluno" : "este responsável"} ainda não tem e-mail. Preencha
            o cadastro primeiro.
          </p>
          {editHref ? (
            <Link
              href={editHref}
              className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            >
              Preencher o e-mail
            </Link>
          ) : null}
        </div>
      ) : null}

      {lastState && !(last === "invite" && created) ? <FormMessage state={lastState} /> : null}

      {created && message ? (
        <div
          role="status"
          className="border-highlight-border bg-highlight-tint/60 grid gap-3 rounded-2xl border p-4"
        >
          <p className="text-sm font-bold">
            Convite criado. Copie e mande pelo canal que preferir.
          </p>
          <p className="bg-card rounded-xl px-3 py-2.5 text-sm wrap-anywhere">{message}</p>
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <CopyButton
              value={created}
              label="Copiar link"
              done="Link copiado."
              icon={<Link2 aria-hidden />}
            />
            <CopyButton
              value={message}
              label="Copiar mensagem"
              done="Mensagem copiada."
              icon={<MessageSquareText aria-hidden />}
            />
          </div>
          <p className="text-muted-foreground text-xs text-pretty">
            O link aparece só agora e vale por 7 dias, uma vez. Se ele se perder, revogue o convite
            e crie outro.
          </p>
        </div>
      ) : null}

      {canInvite && inviteEmail ? (
        <p className="text-sm text-pretty">
          O convite só vale para o e-mail do cadastro:{" "}
          <strong className="font-semibold wrap-anywhere">{inviteEmail}</strong>. O BeltFlow não
          manda e-mail: depois de criar, copie o link e envie você mesmo.
        </p>
      ) : null}

      {actions ? (
        <div className="flex flex-wrap items-start gap-2">
          {canInvite ? (
            <form action={inviteAction} onSubmit={() => setLast("invite")}>
              <SubmitButton
                pendingLabel="Criando convite…"
                className="bg-brand text-primary-foreground dark:hover:bg-brand/85 hover:bg-(--navy-deep)"
              >
                <MailPlus aria-hidden />
                Convidar
              </SubmitButton>
            </form>
          ) : null}
          {/* Convite vencido já não funciona: a ação é "Convidar" de novo, não revogar. */}
          {access.state === "pending" && !expired ? (
            <div onSubmitCapture={() => setLast("revokeInvite")} className="contents">
              <ConfirmAction
                question="Revogar o convite? O link deixa de funcionar na hora."
                confirmLabel="Confirmar revogação"
                pendingLabel="Revogando…"
                allowWhenReadOnly
                action={revokeInviteAction}
                fields={{ invitationId: access.invitationId }}
              >
                <XCircle aria-hidden />
                Revogar convite
              </ConfirmAction>
            </div>
          ) : null}
          {access.state === "active" ? (
            <div onSubmitCapture={() => setLast("revokeAccess")} className="contents">
              <ConfirmAction
                question={
                  suspended
                    ? suspended.revoke
                    : "Revogar o acesso? A pessoa deixa de ver o portal na hora. Para voltar, só com um convite novo."
                }
                confirmLabel="Confirmar revogação"
                pendingLabel="Revogando…"
                allowWhenReadOnly
                action={revokeAccessAction}
              >
                <UserX aria-hidden />
                Revogar acesso
              </ConfirmAction>
            </div>
          ) : null}
        </div>
      ) : null}

      {actions === null && access.state === "none" && block === null ? (
        <p className="text-muted-foreground text-sm">
          Para convidar, fale com o dono ou um administrador.
        </p>
      ) : null}
    </div>
  );
}
