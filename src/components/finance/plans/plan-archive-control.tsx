"use client";

import { Archive, ArchiveRestore } from "lucide-react";
import { useActionState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { ConfirmStep } from "@/components/classes/class-confirm-step";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { setPlanArchivedAction } from "@/features/finance/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ARCHIVE_PLAN_TEXT } from "./plan-view";

type Props = { slug: string; planId: string; planName: string; archived: boolean };

/**
 * Arquivar um plano (com confirmação) ou desarquivar. Só é renderizado para dono e financeiro, e
 * "Arquivar" só para plano sem alunos ligados (a lista explica o caminho quando há). Se alguém
 * ligou um aluno nesse meio-tempo, o banco recusa com plan_in_use e a mensagem diz o que fazer.
 * Desarquivar com o nome já usado por outro plano ativo também volta com a instrução.
 */
export function PlanArchiveControl({ slug, planId, planName, archived }: Props) {
  const userId = useOpenedBy();
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) =>
      setPlanArchivedAction(slug, planId, formData.get("intent") === "archive", userId, prev),
    ),
    initialActionState,
  );

  return (
    <div className="grid justify-items-start gap-2">
      {archived ? (
        <form action={formAction}>
          <input type="hidden" name="intent" value="unarchive" />
          <SubmitButton
            variant="outline"
            pendingLabel="Desarquivando…"
            aria-label={`Desarquivar o plano ${planName}`}
          >
            <ArchiveRestore aria-hidden />
            Desarquivar
          </SubmitButton>
        </form>
      ) : (
        <ConfirmStep
          triggerAriaLabel={`Arquivar o plano ${planName}`}
          confirmLabel="Confirmar arquivamento"
          pendingLabel="Arquivando…"
          description={ARCHIVE_PLAN_TEXT}
          action={formAction}
          fields={{ intent: "archive" }}
        >
          <Archive aria-hidden />
          Arquivar
        </ConfirmStep>
      )}
      {/* No sucesso o plano muda de lista (o controle sai da tela); aqui fica só o erro. */}
      {state.status === "error" ? <FormMessage state={state} /> : null}
    </div>
  );
}
