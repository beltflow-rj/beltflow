"use client";

import { CircleCheck, MessageCircleHeart, ShieldAlert } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useActionState,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { StatusPill } from "@/components/app/status-pill";
import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import {
  SUPPORT_BODY_MAX,
  SUPPORT_KIND_LABELS,
  SUPPORT_KINDS,
  SUPPORT_PRIVACY_NOTICE,
  SUPPORT_REPLY_NOTICE,
  SUPPORT_SENDER_STATUS_LABELS,
  type SupportKind,
} from "@/features/support/schemas";
import type { SupportMessage } from "@/lib/data/support";

import { formatSupportDate, SUPPORT_STATUS_TONES } from "./labels";

type SendAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/** O que um atalho pode deixar escrito ao abrir a folha (ex.: o código do erro). */
export type SupportPrefill = { kind?: SupportKind; body?: string };

type SupportSheetContextValue = { open: (prefill?: SupportPrefill) => void };

const SupportSheetContext = createContext<SupportSheetContextValue | null>(null);

/**
 * Abre a folha "Fale com a BeltFlow" de qualquer lugar da academia (o aviso da academia suspensa, a
 * tela de erro com o código). null fora da academia: quem usa não mostra o atalho.
 */
export function useSupportSheet(): SupportSheetContextValue | null {
  return useContext(SupportSheetContext);
}

/**
 * "Fale com a BeltFlow" (Sprint 10a, plano seção 6): a folha com o tipo (pílulas), o texto com
 * contador, o aviso de não escrever dados de alunos e o envio. Embaixo, "Suas mensagens", com a
 * situação de cada uma. A página de origem vai sozinha: o servidor lê o caminho da requisição (nunca
 * o formulário). Funciona na academia suspensa (`allowWhenReadOnly`): o banco aceita a mensagem
 * também lá.
 *
 * A folha existe uma vez só, no layout da academia (este provider), e é aberta pelo item do menu
 * (SupportSheetTrigger, que aparece na barra lateral e no menu do celular) e pelos atalhos
 * (SupportOpenButton, UX-B5). Ao fechar, o foco volta para quem abriu.
 */
export function SupportSheetProvider({
  action,
  messages,
  messagesFailed = false,
  children,
}: {
  action: SendAction;
  /** As mensagens da própria pessoa nesta academia (null: a lista não carregou). */
  messages: SupportMessage[] | null;
  messagesFailed?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  // Um atalho com texto pronto recria o formulário com ele; abrir pelo menu mantém o rascunho.
  const [prefill, setPrefill] = useState<{ round: number; value: SupportPrefill }>({
    round: 0,
    value: {},
  });
  const opener = useRef<HTMLElement | null>(null);
  const value = useMemo<SupportSheetContextValue>(
    () => ({
      open: (next) => {
        opener.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (next) setPrefill((p) => ({ round: p.round + 1, value: next }));
        setOpen(true);
      },
    }),
    [],
  );
  return (
    <SupportSheetContext.Provider value={value}>
      {children}
      <Sheet open={isOpen} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          closeLabel="Fechar"
          className="bg-card w-[min(30rem,100vw)] overflow-y-auto max-sm:rounded-none"
          onCloseAutoFocus={(event) => {
            const target = opener.current;
            if (target && target.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <div className="grid content-start gap-6 px-5 pt-6 pb-8 sm:px-6">
            <div className="grid gap-1.5 pr-12">
              <SheetTitle className="text-xl font-extrabold tracking-[-0.02em] text-balance">
                Fale com a BeltFlow
              </SheetTitle>
              <SheetDescription className="text-pretty">
                Mande uma sugestão, conte um problema ou tire uma dúvida. {SUPPORT_REPLY_NOTICE}
              </SheetDescription>
            </div>
            <SupportForm key={prefill.round} action={action} prefill={prefill.value} />
            <MyMessages messages={messages} failed={messagesFailed} />
          </div>
        </SheetContent>
      </Sheet>
    </SupportSheetContext.Provider>
  );
}

/** O item "Fale com a BeltFlow" do menu (todos os papéis). */
export function SupportSheetTrigger() {
  const sheet = useSupportSheet();
  if (!sheet) return null;
  return (
    <button
      type="button"
      data-support-trigger
      aria-haspopup="dialog"
      onClick={() => sheet.open()}
      className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[0.9375rem] font-medium transition-colors duration-150 ease-(--ease-brand) outline-none focus-visible:ring-3 [&_svg]:size-5 [&_svg]:shrink-0"
    >
      <MessageCircleHeart aria-hidden />
      <span className="min-w-0 truncate">Fale com a BeltFlow</span>
    </button>
  );
}

/**
 * Atalho para a folha onde a pessoa precisa de ajuda (UX-B5): o aviso da academia suspensa, a
 * importação recusada e a tela de erro (com o código já escrito). Fora da academia, nada.
 */
export function SupportOpenButton({
  children = "Falar com a BeltFlow",
  prefill,
  className,
}: {
  children?: ReactNode;
  prefill?: SupportPrefill;
  className?: string;
}) {
  const sheet = useSupportSheet();
  if (!sheet) return null;
  return (
    <Button
      type="button"
      variant="outline"
      aria-haspopup="dialog"
      data-support-open
      onClick={() => sheet.open(prefill)}
      className={cn("bg-card h-11 rounded-full px-5", className)}
    >
      <MessageCircleHeart aria-hidden />
      {children}
    </Button>
  );
}

function SupportForm({ action, prefill }: { action: SendAction; prefill: SupportPrefill }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["kind", "body"]),
    initialActionState,
  );
  // Tipo e texto controlados: depois de um erro, o que foi escrito continua no campo.
  // Nenhum tipo vem marcado (UX-B6): quem não escolhe recebe o aviso "Escolha o tipo".
  const [kind, setKind] = useState<SupportKind | null>(prefill.kind ?? null);
  const [body, setBody] = useState(prefill.body ?? "");
  const sentRef = useRef<HTMLParagraphElement>(null);
  const { message } = useFormError(state);
  const id = useId();

  // Em sucesso, limpa o texto (durante a renderização, sem efeito). A ação revalida o layout da
  // academia, e "Suas mensagens" chega atualizada.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === "success") setBody("");
  }

  // A confirmação recebe o foco (o botão fica parado durante o envio).
  useEffect(() => {
    if (state.status === "success") sentRef.current?.focus();
  }, [state]);

  const kindErrors = state.status === "error" ? state.fieldErrors?.kind : undefined;
  const bodyErrors = state.status === "error" ? state.fieldErrors?.body : undefined;
  const remaining = SUPPORT_BODY_MAX - body.length;

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-bold">Tipo</legend>
        <div className="flex flex-wrap gap-2">
          {SUPPORT_KINDS.map((k) => (
            <label
              key={k}
              className={cn(
                "has-focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 has-focus-visible:ring-3",
                kind === k
                  ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold"
                  : "bg-card ring-border hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="sr-only"
              />
              {SUPPORT_KIND_LABELS[k]}
            </label>
          ))}
        </div>
        {kindErrors?.length ? (
          <p className="text-destructive text-xs">{kindErrors.join(" ")}</p>
        ) : null}
      </fieldset>

      <div className="grid gap-1.5">
        <label htmlFor={`${id}-body`} className="text-sm font-bold">
          Mensagem
        </label>
        <p
          id={`${id}-warning`}
          role="note"
          className="bg-warning-soft flex items-start gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold"
        >
          <ShieldAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="text-pretty">
            {SUPPORT_PRIVACY_NOTICE} Nada de nome completo, telefone, documento ou saúde.
          </span>
        </p>
        <textarea
          id={`${id}-body`}
          name="body"
          rows={6}
          maxLength={SUPPORT_BODY_MAX}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-invalid={bodyErrors?.length ? true : undefined}
          aria-describedby={`${id}-warning ${id}-count${bodyErrors?.length ? ` ${id}-error` : ""}`}
          className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive min-h-32 w-full rounded-2xl border px-4 py-3 text-base outline-none focus-visible:ring-3 md:text-sm"
        />
        <p
          id={`${id}-count`}
          aria-live="polite"
          className={cn(
            "text-xs tabular-nums",
            remaining < 100 ? "text-warning font-semibold" : "text-muted-foreground",
          )}
        >
          {body.length.toLocaleString("pt-BR")} de {SUPPORT_BODY_MAX.toLocaleString("pt-BR")}{" "}
          caracteres
        </p>
        {bodyErrors?.length ? (
          <p id={`${id}-error`} className="text-destructive text-xs">
            {bodyErrors.join(" ")}
          </p>
        ) : null}
      </div>

      <p className="text-muted-foreground text-xs text-pretty">
        A página em que você está vai junto, para a equipe entender o contexto.
      </p>

      {message}
      {state.status === "success" ? (
        <p
          ref={sentRef}
          tabIndex={-1}
          role="status"
          data-support-sent
          className="border-success/40 text-success flex items-start gap-2 rounded-2xl border p-3 text-sm font-semibold outline-none"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          {state.message || "Mensagem enviada."}
        </p>
      ) : null}

      <SubmitButton allowWhenReadOnly pendingLabel="Enviando…" className="w-full sm:w-fit">
        Enviar mensagem
      </SubmitButton>
    </form>
  );
}

function MyMessages({ messages, failed }: { messages: SupportMessage[] | null; failed: boolean }) {
  return (
    <section aria-labelledby="suas-mensagens" className="border-border/80 grid gap-3 border-t pt-5">
      <h3 id="suas-mensagens" className="text-base font-extrabold">
        Suas mensagens
      </h3>
      {failed || messages === null ? (
        <p className="text-muted-foreground text-sm">
          Não foi possível carregar as suas mensagens agora. Tente de novo mais tarde.
        </p>
      ) : messages.length === 0 ? (
        <p className="text-muted-foreground text-sm">Você ainda não mandou nenhuma mensagem.</p>
      ) : (
        <ul className="grid gap-2.5" data-my-support-messages>
          {messages.map((m) => (
            <li
              key={m.id}
              data-support-message
              className="ring-border grid min-w-0 gap-2 rounded-2xl p-3.5 ring-1"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">{SUPPORT_KIND_LABELS[m.kind]}</span>
                <StatusPill tone={SUPPORT_STATUS_TONES[m.status]}>
                  {SUPPORT_SENDER_STATUS_LABELS[m.status]}
                </StatusPill>
                <span className="text-muted-foreground ml-auto text-xs">
                  {formatSupportDate(m.createdAt)}
                </span>
              </div>
              <p className="line-clamp-4 text-sm break-words whitespace-pre-line">{m.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
