"use client";

import { ChevronRight, ShieldCheck, ShieldQuestion } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { StatusPill } from "@/components/app/status-pill";
import { FormMessage } from "@/components/forms/form-parts";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ConfirmAction } from "./confirm-action";
import {
  guardianLinkNote,
  guardianLinkVerificationText,
  type PortalFormAction,
  verifyGuardianQuestion,
} from "./view";

/** Um vínculo do responsável com um aluno, como o DAL da equipe entrega. */
export type GuardianLinkView = {
  studentId: string;
  studentName: string;
  /** Rótulo do parentesco já pronto ("Mãe", "Avó ou avô"…). */
  relationshipLabel: string;
  isLegal: boolean;
  minor: boolean;
  /** Aluno cancelado: ninguém o vê no portal, mesmo com o vínculo conferido. */
  inactive?: boolean;
  verifiedAt: string | null;
  verifiedByName: string | null;
};

/**
 * Os alunos ligados ao responsável, cada um com a situação da conferência do vínculo e, para quem
 * pode (can.verifyGuardianLink), "Confirmar vínculo" com a pergunta da seção 3.2 do plano. Só o
 * vínculo de responsável legal, conferido, com aluno menor que não foi cancelado, abre o portal: a
 * tela diz isso em cada caso, sem esconder o botão de quem pode conferir.
 */
export function GuardianLinks({
  slug,
  links,
  guardianEmail,
  guardianAccess = null,
  timeZone,
  verify,
}: {
  slug: string;
  links: GuardianLinkView[];
  guardianEmail: string | null;
  /** A situação do acesso do responsável ao portal (a frase de cada vínculo segue ela). */
  guardianAccess?: "none" | "pending" | "active" | null;
  timeZone: string;
  /** Sem a ação (professor): só a situação. */
  verify: PortalFormAction | null;
}) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(verify ?? (async () => initialActionState)),
    initialActionState,
  );
  const [touched, setTouched] = useState(false);
  const question = verifyGuardianQuestion(guardianEmail);

  if (links.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Este responsável ainda não está ligado a nenhum aluno.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      {touched ? <FormMessage state={state} /> : null}
      <ul className="grid gap-3">
        {links.map((link) => {
          const verified = link.verifiedAt !== null;
          const note = guardianLinkNote({ ...link, verified }, guardianAccess);
          return (
            <li key={link.studentId} className="border-border/80 grid gap-3 rounded-2xl border p-4">
              <div className="flex min-w-0 items-start gap-3">
                <InitialsAvatar name={link.studentName} className="size-11" />
                <div className="grid min-w-0 flex-1 gap-1.5 pt-0.5">
                  <Link
                    href={`/app/${slug}/students/${link.studentId}`}
                    className="focus-visible:ring-ring/50 group/link -my-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-full text-[0.9375rem] font-bold wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                  >
                    {link.studentName}
                    <ChevronRight
                      className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-hover/link:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </Link>
                  <p className="text-muted-foreground text-sm">
                    {link.relationshipLabel}
                    {link.isLegal && link.relationshipLabel !== "Responsável legal"
                      ? ", responsável legal"
                      : null}
                  </p>
                  <StatusPill
                    tone={verified ? "active" : "paused"}
                    icon={verified ? ShieldCheck : ShieldQuestion}
                    className="whitespace-normal"
                  >
                    {guardianLinkVerificationText(link.verifiedAt, link.verifiedByName, timeZone)}
                  </StatusPill>
                  <p className="text-muted-foreground text-xs text-pretty">{note}</p>
                </div>
              </div>
              {verify && !verified ? (
                <div onSubmitCapture={() => setTouched(true)}>
                  <ConfirmAction
                    tone="brand"
                    triggerAriaLabel={`Confirmar vínculo com ${link.studentName}`}
                    question={question}
                    confirmLabel="Sim, conferi"
                    pendingLabel="Registrando…"
                    action={action}
                    fields={{ studentId: link.studentId, email: guardianEmail ?? "" }}
                  >
                    <ShieldCheck aria-hidden />
                    Confirmar vínculo
                  </ConfirmAction>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
