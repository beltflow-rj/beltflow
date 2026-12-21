"use client";

import { CircleCheck, MessageCircleHeart, ShieldAlert } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";

import { StatusPill } from "@/components/app/status-pill";
import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import {
  SUPPORT_BODY_MAX,
  SUPPORT_KIND_LABELS,
  SUPPORT_KINDS,
  SUPPORT_PRIVACY_NOTICE,
  SUPPORT_STATUS_LABELS,
  type SupportKind,
} from "@/features/support/schemas";
import type { SupportMessage } from "@/lib/data/support";

import { formatSupportDate, SUPPORT_STATUS_TONES } from "./labels";

type SendAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * "Fale com a BeltFlow" (Sprint 10a, plano seção 6): item do menu do app, para todos os papéis, que
 * abre uma folha com o tipo (pílulas), o texto com contador, o aviso de não escrever dados de alunos
 * e o envio. Embaixo, "Suas mensagens", com a situação de cada uma. A página de origem vai sozinha:
 * o servidor lê o caminho da requisição (nunca o formulário). Funciona na academia suspensa
 * (`allowWhenReadOnly`): o banco aceita a mensagem também lá.
 */
export function SupportSheet({
  action,
  messages,
  messagesFailed = false,
}: {
  action: SendAction;
  /** As mensagens da própria pessoa nesta academia (null: a lista não carregou). */
  messages: SupportMessage[] | null;
  messagesFailed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        data-support-trigger
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[0.9375rem] font-medium transition-colors duration-150 ease-(--ease-brand) outline-none focus-visible:ring-3 [&_svg]:size-5 [&_svg]:shrink-0"
      >
        <MessageCircleHeart aria-hidden />
        <span className="min-w-0 truncate">Fale com a BeltFlow</span>
      </SheetTrigger>
      <SheetContent
        side="right"
        closeLabel="Fechar"
        className="bg-card w-[min(30rem,100vw)] overflow-y-auto max-sm:rounded-none"
      >
        <div className="grid content-start gap-6 px-5 pt-6 pb-8 sm:px-6">
          <div className="grid gap-1.5 pr-12">
            <SheetTitle className="text-xl font-extrabold tracking-[-0.02em] text-balance">
              Fale com a BeltFlow
            </SheetTitle>
            <SheetDescription className="text-pretty">
              Mande uma sugestão, conte um problema ou tire uma dúvida. A equipe BeltFlow lê todas.
            </SheetDescription>
          </div>
          <SupportForm action={action} />
          <MyMessages messages={messages} failed={messagesFailed} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function SupportForm({ action }: { action: SendAction }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["kind", "body"]),
    initialActionState,
  );
  // Tipo e texto controlados: depois de um erro, o que foi escrito continua no campo.
  const [kind, setKind] = useState<SupportKind>("suggestion");
  const [body, setBody] = useState("");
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
                  {SUPPORT_STATUS_LABELS[m.status]}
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
