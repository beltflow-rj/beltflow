"use client";

import { type ReactNode, useActionState } from "react";

import { RollCall } from "@/components/classes/roll-call";
import { cancelSessionAction, closeSessionAction } from "@/features/attendance/actions";
import type { SessionStatus } from "@/lib/classes/domain";
import type { RollStudent } from "@/lib/classes/roll";
import { type ActionState, initialActionState } from "@/lib/forms";

type Props = {
  slug: string;
  sessionId: string;
  status: SessionStatus;
  canEdit: boolean;
  canClose: boolean;
  canCancel: boolean;
  main: RollStudent[];
  onLeave: RollStudent[];
  dropIns: RollStudent[];
  others: RollStudent[];
  enrollHref: string | null;
  /** Aviso de prazo ou de chamada fechada, mostrado depois da lista. */
  notice?: ReactNode;
};

/**
 * Casca da chamada. "Fechar chamada" e "Cancelar aula" guardam o estado AQUI, fora da lista: o
 * resultado ("Chamada fechada. 2 faltas registradas…") continua na tela quando a página renderiza
 * de novo com o status novo e a chamada se reconstrói com o retrato do banco. Monte com
 * key={sessionId}, para uma aula nunca herdar o resultado (nem a fila de envio) de outra.
 */
export function RollWorkspace({ slug, sessionId, ...roll }: Props) {
  const [closeState, closeAction, closePending] = useActionState<
    ActionState<{ absences: number }>,
    FormData
  >(closeSessionAction.bind(null, slug, sessionId), initialActionState);
  const [cancelState, cancelAction, cancelPending] = useActionState<ActionState, FormData>(
    cancelSessionAction.bind(null, slug, sessionId),
    initialActionState,
  );

  return (
    <RollCall
      slug={slug}
      sessionId={sessionId}
      {...roll}
      close={{ state: closeState, action: closeAction, pending: closePending }}
      cancel={{ state: cancelState, action: cancelAction, pending: cancelPending }}
    />
  );
}
