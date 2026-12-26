"use client";

import { UserRoundCheck } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { FormMessage, focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { setSessionInstructorAction } from "@/features/attendance/actions";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";

/**
 * Na confirmação de "Fechar chamada", quando quem fecha tem ficha de professor e a aula está no nome de outro: quem deu a
 * aula? O substituto põe no nome dele com um toque; quem só está fechando para o colega segue sem tocar em nada. Nunca
 * troca sozinho. É um botão, e não um formulário: já está dentro do de fechar. Fica montado depois da troca, para a
 * resposta continuar à vista.
 */
export function RollCloseTeacher({
  slug,
  sessionId,
  instructor,
  self,
}: {
  slug: string;
  sessionId: string;
  /** De quem é a aula. */
  instructor: { id: string; fullName: string } | null;
  /** A ficha de professor de quem fecha. */
  self: { id: string; fullName: string };
}) {
  const userId = useOpenedBy();
  const [state, swap, pending] = useActionState<ActionState, FormData>(
    (prev, formData) =>
      settleFormAction(() => setSessionInstructorAction(slug, sessionId, userId, prev, formData)),
    initialActionState,
  );
  const replyRef = useRef<HTMLParagraphElement>(null);
  const swapped = state.status === "success";
  // O botão tocado sai da tela: o foco vai para a resposta.
  useEffect(() => {
    if (swapped) focusReply(replyRef.current);
  }, [swapped]);

  if (swapped)
    return (
      <p ref={replyRef} tabIndex={-1} role="status" className="text-sm font-semibold">
        A aula ficou no nome de {self.fullName}.
      </p>
    );
  if (!instructor || instructor.id === self.id) return null;
  return (
    <div className="bg-muted/60 grid gap-2 rounded-xl p-3 text-sm">
      <p className="text-pretty">
        <strong className="font-bold">Quem deu esta aula?</strong> Ela está no nome de{" "}
        {instructor.fullName}. Se está certo, é só fechar.
      </p>
      {state.status === "error" ? <FormMessage state={state} /> : null}
      <Button
        type="button"
        variant="outline"
        className="bg-card h-auto min-h-11 w-fit max-w-full px-4 py-2 text-left whitespace-normal"
        disabled={pending}
        onClick={() => {
          const formData = new FormData();
          formData.set("instructorId", self.id);
          startTransition(() => swap(formData));
        }}
      >
        <UserRoundCheck aria-hidden />
        {pending ? "Trocando…" : `Fui eu, ${self.fullName}`}
      </Button>
    </div>
  );
}
