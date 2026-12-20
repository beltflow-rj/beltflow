"use client";

import { Globe, GlobeLock } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { ConfirmTwice } from "@/components/leads/confirm-twice";
import type { FormAction } from "@/components/leads/types";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * Publicar ou tirar do ar (só o dono). Publicar é um toque (a prévia está logo acima); tirar do ar
 * pede confirmação, porque a página sai na hora para quem estiver olhando. O valor novo vai no bind
 * da ação; o banco (set_site_published) confere o papel e grava quem e quando.
 */
export function PublishControl({
  published,
  publishAction,
  unpublishAction,
}: {
  published: boolean;
  publishAction: FormAction;
  unpublishAction: FormAction;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(publishAction),
    initialActionState,
  );

  if (published) {
    return (
      <ConfirmTwice
        action={unpublishAction}
        confirmLabel="Tirar do ar"
        pendingLabel="Tirando do ar…"
        description="A página da academia sai do ar agora: quem abrir o endereço vê “página não encontrada”, e o formulário de aula experimental para de receber pedidos. Dá para publicar de novo quando quiser."
        destructiveTrigger
      >
        <GlobeLock aria-hidden />
        Tirar o site do ar
      </ConfirmTwice>
    );
  }

  return (
    <form action={formAction} className="grid gap-2">
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Publicando…" className="w-fit">
        <Globe aria-hidden />
        Publicar o site
      </SubmitButton>
    </form>
  );
}
