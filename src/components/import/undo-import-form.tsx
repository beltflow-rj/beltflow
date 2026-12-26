"use client";

import { Undo2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";

import { ConfirmStep } from "@/app/app/[academySlug]/students/[studentId]/confirm-step";
import { FormMessage, focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { BATCH_LIMIT_MS } from "@/lib/answer-limit";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { UNDO_CONFIRMED_FIELD } from "@/lib/import/undo";

/** O botão de desfazer, em dois passos. O resultado fica na tela, e a lista em volta já vem atualizada. */
export function UndoImportForm({
  action,
  studentIds,
  importHref,
}: {
  /** undoStudentImportAction com (slug, importId) no bind. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** Os alunos que a tela mostra que vão sair. */
  studentIds: string[];
  importHref: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, [], { limitMs: BATCH_LIMIT_MS }),
    initialActionState,
  );
  const resultRef = useRef<HTMLDivElement>(null);
  // O botão de confirmar some junto com os alunos: o foco vai para o resultado.
  useEffect(() => {
    if (state.status !== "idle") focusReply(resultRef.current);
  }, [state]);
  const count = studentIds.length;
  const students = count === 1 ? "1 aluno" : `${count} alunos`;
  return (
    <div className="grid justify-items-start gap-3">
      <div ref={resultRef} tabIndex={-1} className="outline-none">
        <FormMessage state={state} />
      </div>
      {count > 0 ? (
        <ConfirmStep
          confirmLabel={`Apagar ${students}`}
          pendingLabel="Apagando…"
          description={`${students} e o que a planilha trouxe com ${count === 1 ? "ele" : "eles"} serão apagados. Não dá para voltar atrás.`}
          action={formAction}
          fields={{ [UNDO_CONFIRMED_FIELD]: JSON.stringify(studentIds) }}
          triggerClassName="h-11 px-4"
        >
          <Undo2 aria-hidden />
          Desfazer esta importação
        </ConfirmStep>
      ) : state.status === "success" ? (
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
          <Link href={importHref}>Importar a planilha corrigida</Link>
        </Button>
      ) : (
        <p className="text-sm">Nenhum aluno desta importação pode sair.</p>
      )}
    </div>
  );
}
