"use client";

import { CircleCheck, X } from "lucide-react";
import {
  createContext,
  Fragment,
  type ReactNode,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from "react";

import { useRefresh } from "@/components/finance/use-request-id";
import { focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { requestSpent } from "@/lib/finance/form-data";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

// Folhas da assinatura (Sprint 09a). Cada mudança abre uma folha lateral (Radix Dialog: foco
// preso, Esc fecha, o foco volta ao botão). Quando a ação dá certo, a folha fecha e a confirmação
// aparece no topo da página (região de status), porque o botão que abriu a folha pode sumir com a
// mudança (ex.: "Reativar" depois de reativar).

type Feedback = {
  notify: (message: string) => void;
  /** Leva o foco para a confirmação que está no topo (focusReply). */
  focus: () => void;
};
const FeedbackContext = createContext<Feedback>({ notify: () => {}, focus: () => {} });

/**
 * Mostra no topo da página a confirmação da última ação das folhas ("Pagamento registrado."). A
 * mensagem fica até a pessoa fechar ou até a próxima ação.
 */
export function BillingFeedbackProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const notify = useCallback((text: string) => setMessage({ text, id: Date.now() }), []);
  const focus = useCallback(() => focusReply(ref.current), []);
  const value = useMemo(() => ({ notify, focus }), [notify, focus]);
  useEffect(() => {
    if (message) focus();
  }, [message, focus]);
  return (
    <FeedbackContext.Provider value={value}>
      <div role="status" aria-live="polite" className="empty:hidden">
        {message ? (
          <div
            ref={ref}
            tabIndex={-1}
            data-billing-feedback
            className="border-success/40 text-success bg-card flex items-start gap-2 rounded-2xl border p-3 pl-4 text-sm font-semibold outline-none"
          >
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 py-0.5">{message.text}</p>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 -my-2 -mr-1 grid size-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-3"
              aria-label="Fechar aviso"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      {children}
    </FeedbackContext.Provider>
  );
}

type Sending = {
  /** A ação do formulário, já com o que foi preenchido. */
  run: (prev: ActionState<unknown>) => Promise<ActionState<unknown>>;
  values: Record<string, string>;
  successMessage: string;
};

type SheetApi = {
  /**
   * O envio mora na folha, porque o formulário desmonta quando ela fecha: aberta de novo no meio dele,
   * ela mostra o que está no ar, e a resposta aparece nela.
   *
   * Sucesso: a folha fecha e a mensagem aparece no topo; aberta de novo depois do envio, ela continua
   * aberta. Erro: fica aberta, e a página se atualiza quando ela fechar (o envio pode ter sido gravado).
   */
  send: (sending: Sending) => void;
  /** A resposta que chegou desde que a folha abriu. */
  state: ActionState<unknown>;
  /** Há um envio no ar, desta abertura ou de uma anterior. */
  pending: boolean;
  /** O que está no ar. */
  sent: Record<string, string> | null;
  /**
   * Id do envio de um pagamento. Mora aqui porque o formulário desmonta quando a folha fecha: abrir de
   * novo depois de uma resposta perdida leva o mesmo id. Só troca depois de requestSpent.
   */
  requestId: string;
};
const SheetContext = createContext<SheetApi>({
  send: () => {},
  state: initialActionState,
  pending: false,
  sent: null,
  requestId: "",
});

/** Para o formulário de dentro da folha. */
export function useSheet(): SheetApi {
  return useContext(SheetContext);
}

/**
 * Botão que abre uma folha com um formulário. O botão é uma pílula de 44 px: contorno (padrão),
 * azul-marinho (`primary`), vermelho suave (`destructive`) ou o laranja da ação principal
 * (`action`, uma por tela, no máximo).
 */
export function BillingSheet({
  triggerLabel,
  triggerIcon,
  triggerAccessibleLabel,
  variant = "outline",
  title,
  description,
  children,
  className,
}: {
  triggerLabel: string;
  triggerIcon?: ReactNode;
  /** Nome acessível mais completo do botão ("Registrar pagamento da fatura de março de 2027"). */
  triggerAccessibleLabel?: string;
  variant?: "outline" | "primary" | "destructive" | "action";
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { notify, focus } = useContext(FeedbackContext);
  const refresh = useRefresh();
  const [requestId, setRequestId] = useState("");
  // Qual é a abertura de agora, e o que as respostas deixaram para a próxima (id novo) e para o fechamento (atualizar,
  // e onde fica o foco).
  const pending = useRef({ open: false, opening: 0, spent: true, stale: false, answered: false });

  function renewRequest() {
    if (!pending.current.spent) return;
    pending.current.spent = false;
    setRequestId(crypto.randomUUID());
  }

  function close() {
    const p = pending.current;
    p.open = false;
    p.answered = false;
    if (p.stale) {
      p.stale = false;
      refresh();
    }
    setOpen(false);
  }

  function settled(result: ActionState<unknown>, successMessage: string, opening: number) {
    const p = pending.current;
    if (requestSpent(result)) p.spent = true;
    if (result.status !== "success") {
      if (p.open) p.stale = true;
      else refresh(); // a folha fechou antes de a resposta chegar
      return;
    }
    const wasOpen = p.open;
    // A ação já atualizou a página.
    p.stale = false;
    if (wasOpen && p.opening !== opening) renewRequest();
    else close();
    // Aberta de novo, ela ainda pode sair com a página nova (a fatura foi paga): o foco também é da confirmação.
    p.answered = wasOpen;
    notify(result.message || successMessage);
  }

  const [sent, setSent] = useOptimistic<Record<string, string> | null>(null);
  const [answer, dispatch, sending] = useActionState<
    ActionState<unknown> & { count: number },
    Sending & { opening: number }
  >(
    async (prev, { run, values, successMessage, opening }) => {
      setSent(values);
      const result = await settleFormAction(() => run(prev), values);
      settled(result, successMessage, opening);
      return { ...result, count: prev.count + 1 };
    },
    { status: "idle", count: 0 },
  );
  // Quantas respostas já tinham chegado quando a folha abriu: as de antes não aparecem de novo.
  const [seen, setSeen] = useState(0);
  const state = answer.count > seen ? answer : initialActionState;

  function show() {
    const p = pending.current;
    p.open = true;
    p.opening += 1;
    p.answered = false;
    setSeen(answer.count);
    renewRequest();
    setOpen(true);
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? show() : close())}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant={variant === "primary" ? "default" : variant}
          aria-label={triggerAccessibleLabel}
          className={cn(
            variant !== "action" && "h-11 rounded-full px-4",
            variant === "outline" && "bg-card",
            className,
          )}
        >
          {triggerIcon}
          {triggerLabel}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        closeLabel="Fechar"
        className="bg-card w-[min(30rem,100vw)] overflow-y-auto max-sm:rounded-none"
        // Ao acabar de fechar, a folha devolve o foco ao botão que a abriu, e a tela vai junto. Depois de uma resposta,
        // o foco é da confirmação, que está no topo.
        onCloseAutoFocus={(event) => {
          if (!pending.current.answered) return;
          event.preventDefault();
          focus();
        }}
      >
        <div className="grid content-start gap-5 px-5 pt-6 pb-8 sm:px-6">
          <div className="grid gap-1.5 pr-12">
            <SheetTitle className="text-xl font-extrabold tracking-[-0.02em] text-balance">
              {title}
            </SheetTitle>
            {description ? (
              <SheetDescription className="text-pretty">{description}</SheetDescription>
            ) : (
              <SheetDescription className="sr-only">{title}</SheetDescription>
            )}
          </div>
          <SheetContext.Provider
            value={{
              send: (next) => dispatch({ ...next, opening: pending.current.opening }),
              state,
              pending: sending,
              sent,
              requestId,
            }}
          >
            {/* Deu certo com a folha aberta de novo: o formulário recomeça com o que a página mostra agora. */}
            <Fragment key={state.status === "success" ? answer.count : 0}>{children}</Fragment>
          </SheetContext.Provider>
        </div>
      </SheetContent>
    </Sheet>
  );
}
