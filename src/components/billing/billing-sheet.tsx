"use client";

import { CircleCheck, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
import type { ActionState } from "@/lib/forms";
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

type SheetApi = {
  /**
   * O formulário conta à folha a resposta de cada envio. Sucesso: ela fecha e a mensagem aparece no
   * topo. Erro: fica aberta, e a página se atualiza quando ela fechar (o envio pode ter sido gravado).
   */
  settled: (result: ActionState<unknown>, successMessage: string) => void;
  /**
   * Id do envio de um pagamento. Mora aqui porque o formulário desmonta quando a folha fecha: abrir de
   * novo depois de uma resposta perdida leva o mesmo id. Só troca depois de requestSpent.
   */
  requestId: string;
};
const SheetContext = createContext<SheetApi>({ settled: () => {}, requestId: "" });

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
  // O que as respostas deixaram para a próxima abertura (id novo) e para o fechamento (atualizar, e onde fica o foco).
  const pending = useRef({ open: false, spent: true, stale: false, answered: false });

  function change(next: boolean) {
    const p = pending.current;
    p.open = next;
    if (next) p.answered = false;
    if (next && p.spent) {
      p.spent = false;
      setRequestId(crypto.randomUUID());
    }
    if (!next && p.stale) {
      p.stale = false;
      refresh();
    }
    setOpen(next);
  }

  function settled(result: ActionState<unknown>, successMessage: string) {
    const p = pending.current;
    if (requestSpent(result)) p.spent = true;
    if (result.status === "success") {
      // A ação já atualizou a página.
      p.stale = false;
      p.answered = p.open;
      change(false);
      notify(result.message || successMessage);
    } else if (p.open) p.stale = true;
    else refresh(); // a folha fechou antes de a resposta chegar
  }

  return (
    <Sheet open={open} onOpenChange={change}>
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
          <SheetContext.Provider value={{ settled, requestId }}>{children}</SheetContext.Provider>
        </div>
      </SheetContent>
    </Sheet>
  );
}
