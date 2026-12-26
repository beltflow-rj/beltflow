"use client";

import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { FormMessage, focusReply } from "@/components/forms/form-parts";
import type { ActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";

type RowResult = { id: string; state: ActionState<unknown>; index: number };

const ReportContext = createContext<(id: string, state: ActionState<unknown>) => void>(() => {});

/** Guarda a resposta da ação de uma linha da lista, para ela não sumir junto com a linha. */
export const useReportRow = () => use(ReportContext);

/** A última resposta, só quando a linha dela já saiu da lista. */
export function goneRowResult(
  last: Pick<RowResult, "id" | "state"> | null,
  present: readonly string[],
): ActionState<unknown> | null {
  return last && !present.includes(last.id) ? last.state : null;
}

/** A última resposta de uma linha que saiu, em que lugar ela estava, e o elemento que recebe o foco com ela. */
export function useRowResult(present: readonly string[]) {
  const [last, setLast] = useState<RowResult | null>(null);
  const order = useRef(present);
  useEffect(() => {
    order.current = present;
  });
  const report = useCallback(
    (id: string, state: ActionState<unknown>) =>
      setLast({ id, state, index: Math.max(order.current.indexOf(id), 0) }),
    [],
  );
  const shown = goneRowResult(last, present);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shown) focusReply(ref.current);
  }, [shown]);
  return { report, shown, index: last?.index ?? 0, ref };
}

/** Dá às linhas o useReportRow. */
export const ReportRowProvider = ReportContext;

/**
 * Lista em que a ação pode tirar a própria linha da tela (revogar um convite, remover alguém, ou
 * descobrir que isso já tinha acontecido). Enquanto a linha existe, a resposta aparece nela; quando a
 * lista atualizada vem sem a linha, a resposta passa para cá, com o foco que estava no botão. Quem já
 * mexe em outra linha fica nela (focusReply).
 */
export function RowResults({
  present,
  after,
  className = "mb-4",
  children,
}: {
  /** Os ids das linhas na tela agora, vindos do servidor. */
  present: readonly string[];
  /** O próximo passo, embaixo da resposta. */
  after?: (state: ActionState<unknown>) => ReactNode;
  /** O espaço em volta da resposta que saiu da linha. */
  className?: string;
  children: ReactNode;
}) {
  const { report, shown, ref } = useRowResult(present);
  return (
    <ReportContext value={report}>
      {shown ? (
        <div ref={ref} tabIndex={-1} className={cn("rounded-lg", className)}>
          <FormMessage state={shown} />
          {after?.(shown)}
        </div>
      ) : null}
      {children}
    </ReportContext>
  );
}
