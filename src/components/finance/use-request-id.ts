"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { whenOnline } from "@/components/classes/when-online";
import { requestSpent } from "@/lib/finance/form-data";
import type { ActionState } from "@/lib/forms";

/**
 * Id do envio de um pagamento: o reenvio com o mesmo id não grava outro. Chame `renew` ao abrir o
 * formulário. O id só troca se o anterior já cumpriu o papel dele (requestSpent): fechar e abrir de novo
 * depois de uma resposta perdida, ou com o envio ainda no ar, mantém o mesmo. `adopt`: a tela recarregou, e o
 * envio sem resposta que ela guardou volta com o número dele.
 */
export function useRequestId(state: ActionState<unknown>) {
  const [request, setRequest] = useState<{ id: string; since: ActionState<unknown> } | null>(null);
  return {
    requestId: request?.id ?? "",
    renew() {
      // `since`: a resposta que já estava na tela quando o id nasceu não fala dele.
      if (request && (request.since === state || !requestSpent(state))) return;
      setRequest({ id: crypto.randomUUID(), since: state });
    },
    adopt(id: string) {
      setRequest({ id, since: state });
    },
  };
}

/** Atualiza a tela agora ou, sem conexão, quando ela voltar. */
export function useRefresh(): () => void {
  const router = useRouter();
  return () => whenOnline(() => router.refresh());
}

/** O erro que chega com o formulário já fechado: o envio pode ter sido gravado, e a tela se atualiza. */
export function useRefreshWhenClosed(state: ActionState<unknown>, isOpen: boolean) {
  const refresh = useRefresh();
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (state.status === "error" && !isOpen) refresh();
  }, [state, isOpen, refresh]);
}
