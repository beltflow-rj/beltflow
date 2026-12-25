"use client";

import { Archive, ArchiveRestore } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { setArchivedAction } from "@/features/students/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ConfirmStep } from "./confirm-step";

type Props = { slug: string; studentId: string; archived: boolean };

/** Arquivar (com confirmação) ou desarquivar. Só é renderizado para dono e administrador. */
export function ArchiveControl({ slug, studentId, archived }: Props) {
  // Um só estado para as duas direções: a mensagem mostrada é sempre a da última ação.
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) =>
      setArchivedAction(slug, studentId, formData.get("intent") === "archive", prev),
    ),
    initialActionState,
  );
  // Depois de uma troca bem-sucedida, o controle novo recebe o foco (o anterior saiu da tela).
  const justChanged = state.status === "success";

  return (
    <div className="grid justify-items-start gap-2">
      {archived ? (
        <form action={formAction}>
          <input type="hidden" name="intent" value="unarchive" />
          <SubmitButton
            ref={justChanged ? focusReply : undefined}
            variant="outline"
            pendingLabel="Desarquivando…"
            className="h-11 rounded-full px-4"
          >
            <ArchiveRestore aria-hidden />
            Desarquivar aluno
          </SubmitButton>
        </form>
      ) : (
        <ConfirmStep
          confirmLabel="Confirmar arquivamento"
          pendingLabel="Arquivando…"
          description="O histórico fica guardado. Você pode desarquivar depois."
          action={formAction}
          fields={{ intent: "archive" }}
          triggerClassName="h-11 rounded-full px-4"
          focusTrigger={justChanged}
        >
          <Archive aria-hidden />
          Arquivar aluno
        </ConfirmStep>
      )}
      {/* O aviso de aluno arquivado no topo da ficha já confirma o arquivamento. */}
      {archived && justChanged ? null : <FormMessage state={state} />}
    </div>
  );
}
