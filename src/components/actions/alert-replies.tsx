"use client";

import { CalendarClock, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";

import { SnoozeForm } from "./alert-actions";
import { type AlertReport, AlertReportContext } from "./alert-report";

/** A margem do painel até o pé da tela, e um respiro acima dele. */
const ROOM_AROUND = 24;

/** A última resposta, só quando o cartão dela já saiu da tela. */
export function goneAlertReply(
  last: AlertReport | null,
  present: readonly string[],
): AlertReport | null {
  return last && !present.includes(last.id) ? last : null;
}

/**
 * Lista de avisos em que a resposta tira o próprio cartão: registrado o contato, o aviso vai para "Lembrar depois".
 * Enquanto o cartão existe, a resposta aparece nele; sem ele, aqui, presa ao pé da tela. Quem responde doze seguidos não
 * perde o lugar na lista, como perderia com a resposta no alto. Dali dá para escolher outro prazo, de amanhã em diante: o
 * banco não devolve o aviso à lista no mesmo dia.
 */
export function AlertReplies({
  present,
  children,
}: {
  /** Os ids dos cartões na tela agora, vindos do servidor. */
  present: readonly string[];
  children: ReactNode;
}) {
  const [last, setLast] = useState<AlertReport | null>(null);
  const [choosing, setChoosing] = useState(false);
  const shownIds = useRef(present);
  /** Os cartões que vinham depois do respondido: ao fechar, o foco vai para o primeiro que ainda está na tela. */
  const after = useRef<readonly string[]>([]);
  useEffect(() => {
    shownIds.current = present;
  }, [present]);
  const report = useCallback((next: AlertReport) => {
    const at = shownIds.current.indexOf(next.id);
    if (at >= 0) after.current = shownIds.current.slice(at + 1);
    setLast(next);
    setChoosing(false);
  }, []);
  const shown = goneAlertReply(last, present);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (shown) focusReply(ref.current);
  }, [shown]);
  // Preso ao pé, o painel cobriria os botões do último aviso: com ele aberto, a página ganha folga do tamanho dele.
  const open = shown !== null;
  useEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    const page = document.body.style;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      const room = `${Math.ceil(panel.getBoundingClientRect().height) + ROOM_AROUND}px`;
      page.paddingBottom = room;
      // O que recebe o foco pelo teclado também para acima dele.
      root.scrollPaddingBottom = room;
    });
    observer.observe(panel);
    return () => {
      observer.disconnect();
      page.paddingBottom = "";
      root.scrollPaddingBottom = "";
    };
  }, [open]);
  const close = () => {
    const next = after.current.find((id) => present.includes(id));
    flushSync(() => setLast(null));
    const target =
      (next && document.querySelector<HTMLElement>(`[data-alert-id="${next}"]`)) ||
      document.querySelector<HTMLElement>("main h1");
    if (!target) return;
    target.tabIndex = -1;
    target.focus();
  };

  return (
    <AlertReportContext value={report}>
      {children}
      {shown ? (
        <section
          ref={ref}
          tabIndex={-1}
          aria-label={`Resposta do aviso: ${shown.who}`}
          className="bg-card shadow-raised ring-foreground/10 focus-visible:ring-ring/50 fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid max-h-[calc(100dvh-5rem)] gap-3 overflow-y-auto rounded-2xl p-4 ring-1 outline-none focus-visible:ring-3 sm:left-auto sm:w-md"
        >
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-[0.9375rem] font-bold">{shown.who}</p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground -my-2 -mr-2 size-11 rounded-full"
              onClick={close}
            >
              <X aria-hidden />
              <span className="sr-only">Fechar</span>
            </Button>
          </div>
          {choosing && shown.snooze ? (
            <SnoozeForm
              who={shown.who}
              action={async (prev, formData) => {
                const next = await shown.snooze!(prev, formData);
                if (next.status === "success") report({ ...shown, state: next });
                return next;
              }}
              options={shown.snoozeOptions}
              range={shown.snoozeRange}
              onCancel={() => {
                flushSync(() => setChoosing(false));
                ref.current?.focus();
              }}
            />
          ) : (
            <>
              <FormMessage state={shown.state} />
              {shown.snooze && shown.state.data ? (
                <Button
                  type="button"
                  variant="outline"
                  className="bg-card h-11 w-fit rounded-full px-4"
                  onClick={() => setChoosing(true)}
                >
                  <CalendarClock aria-hidden />
                  Escolher outro prazo
                </Button>
              ) : null}
            </>
          )}
        </section>
      ) : null}
    </AlertReportContext>
  );
}
