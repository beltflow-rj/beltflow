"use client";

import { Archive, ArchiveRestore } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { setClassArchivedAction } from "@/features/classes/actions";
import { ARCHIVE_CONFIRM_TEXT } from "@/lib/classes/format";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ConfirmStep } from "./class-confirm-step";

type Props = { slug: string; classId: string; archived: boolean };

/** Arquivar a turma (com confirmação) ou desarquivar. Só é renderizado para dono e administrador. */
export function ClassArchiveControl({ slug, classId, archived }: Props) {
  // Um só estado para as duas direções: a mensagem mostrada é sempre a da última ação.
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) =>
      setClassArchivedAction(slug, classId, formData.get("intent") === "archive", prev),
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
          >
            <ArchiveRestore aria-hidden />
            Desarquivar turma
          </SubmitButton>
        </form>
      ) : (
        <ConfirmStep
          confirmLabel="Confirmar arquivamento"
          pendingLabel="Arquivando…"
          description={ARCHIVE_CONFIRM_TEXT}
          action={formAction}
          fields={{ intent: "archive" }}
          focusTrigger={justChanged}
        >
          <Archive aria-hidden />
          Arquivar turma
        </ConfirmStep>
      )}
      {/* O aviso de turma arquivada no topo da página já confirma o arquivamento. */}
      {archived && justChanged ? null : <FormMessage state={state} />}
    </div>
  );
}
