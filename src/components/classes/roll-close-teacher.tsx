"use client";

import { UserRoundCheck } from "lucide-react";
import { use, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

import { useOpenedBy } from "@/components/app/opened-by";
import { TeacherSwapContext, useTeacherSwap } from "@/components/classes/roll-close-swap";
import { FormMessage, focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { setSessionInstructorAction } from "@/features/attendance/actions";
import { initialActionState, settleFormAction } from "@/lib/forms";

/**
 * Na confirmação de "Fechar chamada", quando quem fecha tem ficha de professor e a aula está no nome de outro: quem deu a
 * aula? O substituto põe no nome dele com um toque; quem só está fechando para o colega segue sem tocar em nada. Nunca
 * troca sozinho. É um botão, e não um formulário: já está dentro do de fechar. Fica montado depois da troca, para a
 * resposta continuar à vista. "Confirmar e fechar" espera a troca (roll-close-swap): fechar antes escondia a falha dela.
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
  const own = useTeacherSwap();
  const { state, pending, run } = use(TeacherSwapContext) ?? own;
  const closing = useFormStatus().pending;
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
      {state.status === "error" && !pending ? (
        <>
          <FormMessage state={state} />
          <p className="text-pretty">
            Tente de novo ou feche assim mesmo. Fechando, a aula{" "}
            {state.unanswered ? "pode ficar" : "fica"} no nome de {instructor.fullName}.
          </p>
        </>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="bg-card h-auto min-h-11 w-fit max-w-full px-4 py-2 text-left whitespace-normal"
        disabled={pending || closing}
        onClick={() => {
          const formData = new FormData();
          formData.set("instructorId", self.id);
          run(() =>
            settleFormAction(() =>
              setSessionInstructorAction(slug, sessionId, userId, initialActionState, formData),
            ),
          );
        }}
      >
        <UserRoundCheck aria-hidden />
        {pending ? "Trocando…" : `Fui eu, ${self.fullName}`}
      </Button>
    </div>
  );
}
