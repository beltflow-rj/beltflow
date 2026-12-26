"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useActionState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { RollCall } from "@/components/classes/roll-call";
import { closeRoll } from "@/components/classes/roll-send";
import { whenOnline } from "@/components/classes/when-online";
import { cancelSessionAction, reopenSessionAction } from "@/features/attendance/actions";
import type { SessionStatus } from "@/lib/classes/domain";
import { rollPath } from "@/lib/classes/paths";
import type { RollStudent } from "@/lib/classes/roll";
import { type ActionState, formValues, initialActionState, settleFormAction } from "@/lib/forms";

type Props = {
  slug: string;
  sessionId: string;
  /** Turma e dia ("Treino livre, 18/12"), para o aviso fora da chamada. */
  title: string;
  /** Início da aula no fuso da academia ("19:00"), para o aviso fora da chamada. */
  startTime: string;
  /** Fim da aula (instante ISO) e a hora dele no fuso da academia: aviso no fechamento. */
  endsAt: string;
  endTime: string;
  /** Instante do servidor (ms) em que o retrato da chamada foi lido (ver RollCall). */
  renderedAt: number;
  /** Última mudança da aula no banco, como o retrato a trouxe (ver RollCall). */
  changedAt: string;
  status: SessionStatus;
  canEdit: boolean;
  canClose: boolean;
  canCancel: boolean;
  canReopen: boolean;
  main: RollStudent[];
  onLeave: RollStudent[];
  dropIns: RollStudent[];
  others: RollStudent[];
  /** Ausência combinada, por aluno: até quando (AAAA-MM-DD). */
  awayUntil?: Record<string, string>;
  enrollHref: string | null;
  registerHref: string | null;
  /** Aviso de prazo ou de chamada fechada, mostrado depois da lista. */
  notice?: ReactNode;
  /** Pergunta dentro da confirmação de fechar (RollCloseTeacher). */
  closeQuestion?: ReactNode;
  /** Dados da aula (cabeçalho da página): acima da lista no celular, à esquerda no computador. */
  aside?: ReactNode;
};

/**
 * Casca da chamada. "Fechar chamada", "Cancelar aula" e "Reabrir aula" guardam o estado AQUI, fora
 * da lista: o resultado ("Chamada fechada. 2 faltas registradas…") continua na tela quando a página
 * renderiza de novo com o status novo e a chamada se reconstrói com o retrato do banco. "Fechar chamada" vai
 * por um caminho próprio (closeRoll), que tem corte; as outras duas são Server Actions. Monte com
 * key={sessionId}, para uma aula nunca herdar o resultado (nem a fila de envio) de outra. O erro
 * de cada ação (sem conexão: settleFormAction) aparece no próprio formulário, e a chamada continua
 * na tela com o que não foi salvo; fora dele só aparece o resultado que deu certo.
 * A chamada é de quem abriu o app nesta aba (useOpenedBy), e não da sessão que trouxe a página: a memória dela na aba
 * é dessa pessoa (roll-store.ts), e o que sai leva o id dela (o servidor recusa se a sessão for de outra conta).
 */
export function RollWorkspace({ slug, sessionId, ...roll }: Props) {
  const userId = useOpenedBy();
  const router = useRouter();
  const [closeState, closeAction, closePending] = useActionState<
    ActionState<{ absences: number }>,
    FormData
  >(
    (prev) =>
      settleFormAction(
        async () => {
          const result = await closeRoll(slug, sessionId, userId);
          if (result === "signed_out") {
            // Como na Server Action: o login diz que nada foi salvo, e a pessoa volta para a chamada.
            router.push(
              `/login?next=${encodeURIComponent(rollPath(slug, sessionId))}&error=session`,
            );
            return prev;
          }
          // O caminho próprio não traz a página nova. Ela é pedida depois da ação, e não dentro dela: com a
          // internet caindo logo depois da resposta, a chamada não fica presa em "Fechando…". Vale também para
          // quem saiu no meio: a página em que a pessoa está é de antes de a chamada fechar.
          if (result.status === "success") setTimeout(() => whenOnline(() => router.refresh()));
          return result;
          // closeRoll já corta sozinho, e não passa pela fila de ações.
        },
        undefined,
        { limitMs: null },
      ),
    initialActionState,
  );
  const [cancelState, cancelAction, cancelPending] = useActionState<ActionState, FormData>(
    (prev, formData) =>
      settleFormAction(
        () => cancelSessionAction(slug, sessionId, userId, prev, formData),
        formValues(formData, ["reason"]),
      ),
    initialActionState,
  );
  const [reopenState, reopenAction, reopenPending] = useActionState<ActionState, FormData>(
    (prev) => settleFormAction(() => reopenSessionAction(slug, sessionId, userId, prev)),
    initialActionState,
  );

  return (
    <RollCall
      slug={slug}
      sessionId={sessionId}
      userId={userId}
      {...roll}
      close={{ state: closeState, action: closeAction, pending: closePending }}
      cancel={{ state: cancelState, action: cancelAction, pending: cancelPending }}
      reopen={{ state: reopenState, action: reopenAction, pending: reopenPending }}
    />
  );
}
